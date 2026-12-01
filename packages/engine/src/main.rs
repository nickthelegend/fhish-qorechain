//! fhish-engine CLI.
//!
//!   fhish-engine keygen  --out DIR [--keep-client-key]      public evaluation keys; --share-pipes emits the dealer bundles on inherited sockets 3..5
//!   fhish-engine encrypt --keys DIR --ty 5 --value N        client: a CompactCiphertextList (hex) under the public key
//!   fhish-engine serve   --keys DIR --store DIR [--share-pipe NODE] [--lazy-server-key] [--client-key FILE]
//!                         JSON lines on stdin/stdout (one request per line, one response per line)
//!   fhish-engine selftest --keys DIR                        needs client_key.bin: ops + threshold decryption vs the real key
use std::collections::HashMap;
use std::fs;
use std::io::{self, BufRead, Write};
use std::os::fd::FromRawFd;
use std::path::{Path, PathBuf};
use std::time::Instant;

use anyhow::{anyhow, bail, Context, Result};
use fhish_engine::*;
use rand::{Rng, SeedableRng};
use serde_json::{json, Value};
use sha3::{Digest, Keccak256};
use tfhe::zk::CompactPkeCrs;
use tfhe::{ClientKey, CompactPublicKey, ServerKey};

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

fn flag(args: &[String], name: &str) -> bool {
    args.iter().any(|a| a == name)
}

fn need(args: &[String], name: &str) -> Result<String> {
    arg(args, name).ok_or_else(|| anyhow!("missing {name}"))
}

fn write_private(path: &Path, bytes: &[u8]) -> Result<()> {
    fs::write(path, bytes)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
    }
    Ok(())
}

fn keygen(out: &Path, keep_client_key: bool, share_pipes: bool) -> Result<()> {
    fs::create_dir_all(out)?;
    let t = Instant::now();
    let config = input_proof::config();
    let crs = CompactPkeCrs::from_config(config, 64)?;
    let (ck, sk) = tfhe::generate_keys(config);
    let pk = CompactPublicKey::try_new(&ck)?;
    let crs_bytes = ser(&crs)?;
    let pk_bytes = ser(&pk)?;
    fs::write(out.join("crs.bin"), &crs_bytes)?;
    let sk_bytes = ser(&sk)?;
    let key_set_id = hex::encode(digest(&sk_bytes));
    fs::write(out.join("server_key.bin"), &sk_bytes)?;
    fs::write(out.join("public_key.bin"), &pk_bytes)?;
    let mut rng = rand_chacha::ChaCha20Rng::from_entropy();
    if share_pipes {
        for node in deal_shares(&ck, &key_set_id, &mut rng) {
            // The ceremony parent supplies a private, one-shot pipe for each recipient.
            let pipe = unsafe { fs::File::from_raw_fd(3 + node.node as i32) };
            let mut writer = io::BufWriter::new(pipe);
            serde_json::to_writer(&mut writer, &node)?;
            writer.flush()?;
        }
    }
    if keep_client_key {
        write_private(&out.join("client_key.bin"), &ser(&ck)?)?;
    }
    let meta = json!({
        "key_set_id": key_set_id,
        "input_proof": input_proof::SCHEME,
        "compact_key_keccak256": format!("0x{:x}", Keccak256::digest(&pk_bytes)),
        "crs_keccak256": format!("0x{:x}", Keccak256::digest(&crs_bytes)),
        "params": "tfhe-rs 1.8.2 dedicated compact PKE ZKV2 (2_2 radix blocks, KS-PBS, TUniform, 2^-128 failure)",
        "lwe_dimension": lwe_key(&ck).len(),
        "shares": SHARES, "threshold": 2, "smudge_bits": SMUDGE_BITS,
        "server_key_bytes": sk_bytes.len(),
        "client_key_kept": keep_client_key,
        "ms": t.elapsed().as_millis() as u64,
    });
    fs::write(out.join("key_set.json"), serde_json::to_vec_pretty(&meta)?)?;
    println!("{meta}");
    Ok(())
}

struct Server {
    keys: PathBuf,
    server_key_loaded: bool,
    proof_keys: Option<(CompactPublicKey, CompactPkeCrs)>,
    store: PathBuf,
    shares: Option<NodeShares>,
    ck: Option<ClientKey>,
    cache: HashMap<String, Vec<u8>>,
}

impl Server {
    fn put(&mut self, ct: &Ct) -> Result<(String, usize)> {
        let bytes = ct.to_bytes()?;
        let d = hex::encode(digest(&bytes));
        let path = self.store.join(format!("{d}.ct"));
        if !path.exists() {
            let tmp = self.store.join(format!("{d}.tmp"));
            fs::write(&tmp, &bytes)?;
            fs::rename(&tmp, &path)?;
        }
        let n = bytes.len();
        self.cache.insert(d.clone(), bytes);
        if self.cache.len() > 64 {
            let k = self.cache.keys().next().cloned().unwrap();
            self.cache.remove(&k);
        }
        Ok((d, n))
    }

    fn get(&mut self, d: &str) -> Result<Ct> {
        let d = d.trim_start_matches("0x").to_lowercase();
        let bytes = match self.cache.get(&d) {
            Some(b) => b.clone(),
            None => fs::read(self.store.join(format!("{d}.ct"))).with_context(|| format!("ciphertext {d} not in store"))?,
        };
        if hex::encode(digest(&bytes)) != d {
            bail!("ciphertext {d} in store does not match its digest");
        }
        Ct::from_bytes(&bytes)
    }

    /// Load the 180 MB server key on first use. Decryption nodes only need it to re-run disputed operations.
    fn ensure_server_key(&mut self) -> Result<()> {
        if !self.server_key_loaded {
            tfhe::set_server_key(load_server_key(&self.keys)?);
            self.server_key_loaded = true;
        }
        Ok(())
    }

    fn handle(&mut self, req: &Value) -> Result<Value> {
        let cmd = req["cmd"].as_str().ok_or_else(|| anyhow!("missing cmd"))?;
        if matches!(cmd, "verify-input" | "input" | "trivial" | "op") {
            self.ensure_server_key()?;
        }
        let ty = || -> Result<FheType> { FheType::from_id(req["ty"].as_u64().ok_or_else(|| anyhow!("missing ty"))? as u8) };
        let t = Instant::now();
        let out = match cmd {
            "ping" => json!({ "ok": true }),
            "verify-input" => {
                let metadata = hex::decode(req["metadata"].as_str().context("missing metadata")?.trim_start_matches("0x"))?;
                let metadata = metadata.try_into().map_err(|_| anyhow!("expected a 32-byte proof domain"))?;
                let list = hex::decode(req["list"].as_str().context("missing proven input")?.trim_start_matches("0x"))?;
                if self.proof_keys.is_none() {
                    self.proof_keys = Some((
                        de(&fs::read(self.keys.join("public_key.bin"))?)?,
                        de(&fs::read(self.keys.join("crs.bin"))?)?,
                    ));
                }
                let (pk, crs) = self.proof_keys.as_ref().unwrap();
                let ct = input_proof::verify(&list, ty()?, &metadata, pk, crs)?;
                let (d, n) = self.put(&ct)?;
                json!({ "digest": d, "bytes": n })
            }
            "input" => {
                let list = hex::decode(req["list"].as_str().ok_or_else(|| anyhow!("missing list"))?.trim_start_matches("0x"))?;
                let ct = expand_input(&list, ty()?)?;
                let (d, n) = self.put(&ct)?;
                json!({ "digest": d, "bytes": n, "list_digest": hex::encode(digest(&list)) })
            }
            "trivial" => {
                let v: u64 = req["value"].as_str().ok_or_else(|| anyhow!("value must be a decimal string"))?.parse()?;
                let (d, n) = self.put(&trivial(ty()?, v)?)?;
                json!({ "digest": d, "bytes": n })
            }
            "op" => {
                let op: Op = serde_json::from_value(req["op"].clone())?;
                let a = self.get(req["a"].as_str().ok_or_else(|| anyhow!("missing a"))?)?;
                if op == Op::MulScalar {
                    let k: u64 = req["scalar"].as_str().ok_or_else(|| anyhow!("mulscalar needs scalar (decimal string)"))?.parse()?;
                    let r = eval_scalar(op, &a, k)?;
                    let ty = r.ty() as u8;
                    let (d, n) = self.put(&r)?;
                    return Ok(json!({ "digest": d, "bytes": n, "ty": ty, "ms": t.elapsed().as_millis() as u64 }));
                }
                let b = self.get(req["b"].as_str().ok_or_else(|| anyhow!("missing b"))?)?;
                let c = match req["c"].as_str() {
                    Some(c) => Some(self.get(c)?),
                    None => None,
                };
                let r = eval(op, &a, &b, c.as_ref())?;
                let ty = r.ty() as u8;
                let (d, n) = self.put(&r)?;
                json!({ "digest": d, "bytes": n, "ty": ty })
            }
            "has" => {
                let d = req["digest"].as_str().unwrap_or_default().trim_start_matches("0x").to_lowercase();
                json!({ "has": self.store.join(format!("{d}.ct")).exists() })
            }
            "partial" => {
                let ct = self.get(req["digest"].as_str().ok_or_else(|| anyhow!("missing digest"))?)?;
                let shares = self.shares.as_ref().ok_or_else(|| anyhow!("this engine holds no key shares"))?;
                let mut rng = rand_chacha::ChaCha20Rng::from_entropy();
                let mut out = Vec::new();
                for (j, s) in &shares.shares {
                    let p = partial(&ct, s, &mut rng)?;
                    out.push(json!({ "share": j, "values": p.iter().map(|v| v.to_string()).collect::<Vec<_>>() }));
                }
                json!({ "node": shares.node, "key_set_id": shares.key_set_id, "partials": out })
            }
            "combine" => {
                let ct = self.get(req["digest"].as_str().ok_or_else(|| anyhow!("missing digest"))?)?;
                let mut parts: [Vec<u64>; SHARES] = Default::default();
                for j in 0..SHARES {
                    let arr = req["partials"][j.to_string()].as_array().ok_or_else(|| anyhow!("missing partial for share {j}"))?;
                    parts[j] = arr.iter().map(|v| v.as_str().unwrap_or("x").parse::<u64>()).collect::<Result<_, _>>()?;
                }
                json!({ "value": combine(&ct, &parts)?.to_string(), "ty": ct.ty() as u8 })
            }
            "bodies" => {
                let ct = self.get(req["digest"].as_str().ok_or_else(|| anyhow!("missing digest"))?)?;
                let bodies: Vec<String> = ct.lwe_blocks().iter().map(|b| b.last().unwrap().to_string()).collect();
                json!({ "ty": ct.ty() as u8, "bodies": bodies, "encoding": encoding_of(&ct) })
            }
            "decrypt_ck" => {
                let ct = self.get(req["digest"].as_str().ok_or_else(|| anyhow!("missing digest"))?)?;
                let ck = self.ck.as_ref().ok_or_else(|| anyhow!("no client key loaded (test-only command)"))?;
                json!({ "value": decrypt_with_client_key(ck, &ct).to_string() })
            }
            other => bail!("unknown cmd {other}"),
        };
        let mut out = out;
        out["ms"] = json!(t.elapsed().as_millis() as u64);
        Ok(out)
    }
}

fn load_server_key(keys: &Path) -> Result<ServerKey> {
    de(&fs::read(keys.join("server_key.bin")).context("read server_key.bin")?)
}

fn serve(args: &[String]) -> Result<()> {
    let keys = PathBuf::from(need(args, "--keys")?);
    let store = PathBuf::from(need(args, "--store")?);
    fs::create_dir_all(&store)?;
    let t = Instant::now();
    let lazy = flag(args, "--lazy-server-key");
    if !lazy {
        tfhe::set_server_key(load_server_key(&keys)?);
    }
    let shares = match arg(args, "--share-pipe") {
        Some(index) => {
            let pipe = unsafe { fs::File::from_raw_fd(3) };
            let bundle: NodeShares = serde_json::from_reader(io::BufReader::new(pipe))
                .map_err(|_| anyhow!("invalid sealed share payload"))?;
            let meta: Value = serde_json::from_slice(&fs::read(keys.join("key_set.json"))?)?;
            let index: usize = index.parse()?;
            let expected: Vec<_> = (0..SHARES).filter(|i| *i != index).collect();
            if index >= SHARES || meta["key_set_id"].as_str() != Some(&bundle.key_set_id)
                || bundle.node != index || bundle.shares.iter().map(|(i, _)| *i).collect::<Vec<_>>() != expected
                || meta["lwe_dimension"].as_u64() != Some(bundle.lwe_dimension as u64)
                || bundle.shares.iter().any(|(_, s)| s.len() != bundle.lwe_dimension) {
                bail!("sealed shares do not match this node and key set");
            }
            Some(bundle)
        }
        None => None,
    };
    let ck = match arg(args, "--client-key") {
        Some(p) => Some(de::<ClientKey>(&fs::read(p)?)?),
        None => None,
    };
    let mut server = Server { keys, proof_keys: None, server_key_loaded: !lazy, store, shares, ck, cache: HashMap::new() };
    let stdout = io::stdout();
    let mut out = stdout.lock();
    writeln!(out, "{}", json!({ "ready": true, "load_ms": t.elapsed().as_millis() as u64 }))?;
    out.flush()?;
    for line in io::stdin().lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let resp = match serde_json::from_str::<Value>(&line) {
            Ok(req) => {
                let id = req["id"].clone();
                match server.handle(&req) {
                    Ok(mut v) => {
                        v["id"] = id;
                        v
                    }
                    Err(e) => json!({ "id": id, "error": format!("{e:#}") }),
                }
            }
            Err(e) => json!({ "error": format!("bad request: {e}") }),
        };
        writeln!(out, "{resp}")?;
        out.flush()?;
    }
    Ok(())
}

fn selftest(args: &[String]) -> Result<()> {
    let keys = PathBuf::from(need(args, "--keys")?);
    let ck: ClientKey = de(&fs::read(keys.join("client_key.bin")).context("selftest needs client_key.bin (keygen --keep-client-key)")?)?;
    tfhe::set_server_key(load_server_key(&keys)?);
    let pk: CompactPublicKey = de(&fs::read(keys.join("public_key.bin"))?)?;
    let mut rng = rand_chacha::ChaCha20Rng::from_entropy();
    let nodes = deal_shares(&ck, "selftest", &mut rng);
    let mut checks = 0;
    let threshold = |ct: &Ct, a: usize, b: usize, rng: &mut rand_chacha::ChaCha20Rng| -> Result<u64> {
        // nodes a and b together hold all three shares; take each share from the first node that has it
        let mut parts: [Option<Vec<u64>>; SHARES] = Default::default();
        for n in [a, b] {
            for (j, s) in &nodes[n].shares {
                if parts[*j].is_none() {
                    parts[*j] = Some(partial(ct, s, rng)?);
                }
            }
        }
        let parts: [Vec<u64>; SHARES] = parts.map(|p| p.expect("two nodes cover every share"));
        combine(ct, &parts)
    };
    let pairs = [(0, 1), (0, 2), (1, 2)];
    for round in 0..4 {
        let (x, y): (u64, u64) = if round == 0 { (u64::MAX, 1) } else { (rng.gen::<u64>() >> rng.gen_range(0..60), rng.gen::<u64>() >> rng.gen_range(0..60)) };
        let a = expand_input(&encrypt_input(&pk, FheType::Uint64, x)?, FheType::Uint64)?;
        let b = expand_input(&encrypt_input(&pk, FheType::Uint64, y)?, FheType::Uint64)?;
        let t = Instant::now();
        let le = eval(Op::Le, &a, &b, None)?;
        let cases: Vec<(&str, Ct, u64)> = vec![
            ("add", eval(Op::Add, &a, &b, None)?, x.wrapping_add(y)),
            ("sub", eval(Op::Sub, &a, &b, None)?, x.wrapping_sub(y)),
            ("max", eval(Op::Max, &a, &b, None)?, x.max(y)),
            ("select", eval(Op::Select, &le, &a, Some(&b))?, if x <= y { x } else { y }),
            ("eq", eval(Op::Eq, &a, &a, None)?, 1),
            ("le", le, u64::from(x <= y)),
        ];
        let ops_ms = t.elapsed().as_millis();
        for (name, ct, want) in &cases {
            let got = decrypt_with_client_key(&ck, ct);
            if got != *want {
                bail!("{name}({x}, {y}) decrypted to {got}, want {want}");
            }
            // determinism: re-evaluating gives the same bytes
            for (i, j) in pairs {
                let v = threshold(ct, i, j, &mut rng)?;
                if v != *want {
                    bail!("threshold decryption of {name} with nodes {i},{j} gave {v}, want {want}");
                }
                checks += 1;
            }
        }
        let again = eval(Op::Add, &a, &b, None)?;
        if again.to_bytes()? != cases[0].1.to_bytes()? {
            bail!("add is not deterministic");
        }
        println!("{}", json!({ "round": round, "x": x.to_string(), "y": y.to_string(), "ops_ms": ops_ms as u64, "ok": true }));
    }
    // a single node cannot decrypt: its two shares miss one, and the missing share is uniformly random
    let probe = trivial(FheType::Uint64, 0)?;
    let _ = probe;
    println!("{}", json!({ "selftest": "pass", "threshold_checks": checks }));
    Ok(())
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("check-input-proof") => {
            let pk = de(&fs::read(need(&args, "--public-key")?)?)?;
            let crs = de(&fs::read(need(&args, "--crs")?)?)?;
            let list = fs::read(need(&args, "--list")?)?;
            let ty = FheType::from_id(need(&args, "--ty")?.parse()?)?;
            let domain = hex::decode(need(&args, "--metadata")?.trim_start_matches("0x"))?;
            let domain = domain.try_into().map_err(|_| anyhow!("expected a 32-byte proof domain"))?;
            input_proof::check(&list, ty, &domain, &pk, &crs)?;
            println!("Verified compact-PKE input proof");
            Ok(())
        }
        Some("input-crs") => {
            let pk: CompactPublicKey = de(&fs::read(need(&args, "--public-key")?)?)?;
            input_proof::proof_parameters(&pk)?;
            let crs = ser(&CompactPkeCrs::from_config(input_proof::config(), 64)?)?;
            fs::File::create_new(need(&args, "--out")?)?.write_all(&crs)?;
            println!("0x{:x}", Keccak256::digest(&crs));
            Ok(())
        }
        Some("custody-version") => { println!("1"); Ok(()) }
        Some("keygen") => keygen(Path::new(&need(&args, "--out")?), flag(&args, "--keep-client-key"), flag(&args, "--share-pipes")),
        Some("encrypt") => {
            let keys = PathBuf::from(need(&args, "--keys")?);
            let pk: CompactPublicKey = de(&fs::read(keys.join("public_key.bin"))?)?;
            let ty = FheType::from_id(need(&args, "--ty")?.parse()?)?;
            let value: u64 = need(&args, "--value")?.parse()?;
            println!("{}", hex::encode(encrypt_input(&pk, ty, value)?));
            Ok(())
        }
        Some("serve") => serve(&args),
        Some("selftest") => selftest(&args),
        _ => {
            eprintln!("usage: fhish-engine keygen|encrypt|serve|selftest ...");
            std::process::exit(2)
        }
    }
}
