//! Fhish engine: TFHE (LWE) evaluation on tfhe-rs, content-addressed ciphertexts, and 2-of-3 threshold decryption.
//!
//! * Ciphertexts are tfhe-rs `FheUint64` / `FheBool`, serialized with tfhe's safe serialization. A ciphertext's id is
//!   `sha3_256(type_byte || bytes)`. Server-key evaluation (PBS, key switching) is deterministic, so anyone holding the
//!   public server key and the inputs re-derives the same bytes on the same engine build (the watchtower relies on it).
//! * Threshold decryption: the LWE encryption key `s` (the key ciphertexts rest under) is split additively,
//!   `s = s0 + s1 + s2 (mod 2^64)`, and replicated so node `i` holds every share except `s_i`. Any two nodes therefore
//!   cover all three shares and no single node holds `s`. A node's partial for share `j` and block `k` is
//!   `<a_k, s_j> + e` with `e` uniform in `[-2^SMUDGE_BITS, 2^SMUDGE_BITS]`; the combiner computes
//!   `b_k - sum_j partial_jk`, decodes each block and recomposes the radix integer.
//!
//! Credits: TFHE evaluation is Zama's tfhe-rs (BSD-3-Clause-Clear), used as a library.

pub mod input_proof;

use anyhow::{anyhow, bail, Context, Result};
use rand::{Rng, RngCore, SeedableRng};
use serde::{Deserialize, Serialize};
use sha3::{Digest, Sha3_256};
use tfhe::integer::IntegerCiphertext;
use tfhe::prelude::*;
use tfhe::safe_serialization::{safe_deserialize, safe_serialize};
use tfhe::{ClientKey, CompactCiphertextList, CompactPublicKey, ConfigBuilder, FheBool, FheUint64, ServerKey};

/// Byte limit for any single serialized object we read (keys are large; ciphertexts are ~1-3 MB).
pub const SIZE_LIMIT: u64 = 1 << 30;
/// Smudging noise for partial decryptions: uniform in +-2^SMUDGE_BITS. With 2_2 parameters delta = 2^59, so three
/// partials leave a margin of about 2^58 - 3 * 2^48 for the ciphertext's own noise.
pub const SMUDGE_BITS: u32 = 48;
pub const SHARES: usize = 3;

/// Zama-compatible type ids (fhevm): ebool = 0, euint64 = 5.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum FheType {
    Bool = 0,
    Uint64 = 5,
}

impl FheType {
    pub fn from_id(id: u8) -> Result<Self> {
        match id {
            0 => Ok(FheType::Bool),
            5 => Ok(FheType::Uint64),
            _ => bail!("unsupported FHE type id {id}"),
        }
    }
}

/// A ciphertext of either type.
pub enum Ct {
    Bool(FheBool),
    U64(FheUint64),
}

impl Ct {
    pub fn ty(&self) -> FheType {
        match self {
            Ct::Bool(_) => FheType::Bool,
            Ct::U64(_) => FheType::Uint64,
        }
    }

    pub fn to_bytes(&self) -> Result<Vec<u8>> {
        let mut out = vec![self.ty() as u8];
        match self {
            Ct::Bool(c) => safe_serialize(c, &mut out, SIZE_LIMIT),
            Ct::U64(c) => safe_serialize(c, &mut out, SIZE_LIMIT),
        }
        .map_err(|e| anyhow!("serialize: {e}"))?;
        Ok(out)
    }

    pub fn from_bytes(bytes: &[u8]) -> Result<Self> {
        let (ty, rest) = bytes.split_first().ok_or_else(|| anyhow!("empty ciphertext"))?;
        Ok(match FheType::from_id(*ty)? {
            FheType::Bool => Ct::Bool(safe_deserialize(rest, SIZE_LIMIT).map_err(|e| anyhow!("deserialize ebool: {e}"))?),
            FheType::Uint64 => Ct::U64(safe_deserialize(rest, SIZE_LIMIT).map_err(|e| anyhow!("deserialize euint64: {e}"))?),
        })
    }

    fn u64(&self) -> Result<&FheUint64> {
        match self {
            Ct::U64(c) => Ok(c),
            _ => bail!("expected euint64"),
        }
    }

    fn boolean(&self) -> Result<&FheBool> {
        match self {
            Ct::Bool(c) => Ok(c),
            _ => bail!("expected ebool"),
        }
    }

    /// The LWE blocks (mask ++ body) the ciphertext is made of, LSB first.
    pub fn lwe_blocks(&self) -> Vec<Vec<u64>> {
        match self {
            Ct::U64(c) => {
                let (radix, ..) = c.clone().into_raw_parts();
                radix.blocks().iter().map(|b| b.ct.as_ref().to_vec()).collect()
            }
            Ct::Bool(c) => vec![c.clone().into_raw_parts().ct.as_ref().to_vec()],
        }
    }
}

/// `sha3_256(ciphertext bytes)`, the ciphertext's content id (the bytes already start with the type byte).
pub fn digest(bytes: &[u8]) -> [u8; 32] {
    Sha3_256::digest(bytes).into()
}

/// The supported operations; ids match `FhishExecutor.Op` in the contracts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Add,
    Sub,
    Le,
    Select,
    Max,
    Eq,
    /// a * k for a public scalar k (wrapping); the scalar travels separately from the operands
    MulScalar,
}

pub fn eval_scalar(op: Op, a: &Ct, k: u64) -> Result<Ct> {
    match op {
        Op::MulScalar => Ok(Ct::U64(a.u64()? * k)),
        _ => bail!("{op:?} does not take a scalar"),
    }
}

pub fn eval(op: Op, a: &Ct, b: &Ct, c: Option<&Ct>) -> Result<Ct> {
    Ok(match op {
        Op::MulScalar => bail!("mulscalar needs a scalar: use eval_scalar"),
        Op::Add => Ct::U64(a.u64()? + b.u64()?),
        Op::Sub => Ct::U64(a.u64()? - b.u64()?),
        Op::Le => Ct::Bool(a.u64()?.le(b.u64()?)),
        Op::Max => Ct::U64(a.u64()?.max(b.u64()?)),
        // eq also compares two ebools: the committee uses it to compare a posted result with a re-run one
        Op::Eq => match (a, b) {
            (Ct::Bool(x), Ct::Bool(y)) => Ct::Bool(x.eq(y)),
            _ => Ct::Bool(a.u64()?.eq(b.u64()?)),
        },
        // select(cond, if_true, if_false)
        Op::Select => {
            let t = b.u64()?;
            let f = c.ok_or_else(|| anyhow!("select needs three operands"))?.u64()?;
            Ct::U64(a.boolean()?.select(t, f))
        }
    })
}

pub fn trivial(ty: FheType, value: u64) -> Result<Ct> {
    Ok(match ty {
        FheType::Uint64 => Ct::U64(FheUint64::encrypt_trivial(value)),
        FheType::Bool => Ct::Bool(FheBool::encrypt_trivial(value != 0)),
    })
}

/// Client side: encrypt one value under the compact public key. Returns the serialized `CompactCiphertextList`.
pub fn encrypt_input(pk: &CompactPublicKey, ty: FheType, value: u64) -> Result<Vec<u8>> {
    let mut builder = CompactCiphertextList::builder(pk);
    match ty {
        FheType::Uint64 => builder.push(value),
        FheType::Bool => builder.push(value != 0),
    };
    let list = builder.build();
    let mut out = Vec::new();
    safe_serialize(&list, &mut out, SIZE_LIMIT).map_err(|e| anyhow!("serialize input: {e}"))?;
    Ok(out)
}

/// Coprocessor side: expand a user's input list (one value of the expected type) into a ciphertext.
/// Needs the server key to be set on this thread.
pub fn expand_input(list_bytes: &[u8], ty: FheType) -> Result<Ct> {
    let list: CompactCiphertextList = safe_deserialize(list_bytes, SIZE_LIMIT).map_err(|e| anyhow!("input list: {e}"))?;
    if list.len() != 1 {
        bail!("an input must hold exactly one value, got {}", list.len());
    }
    let expanded = list.expand().context("expand input")?;
    Ok(match ty {
        FheType::Uint64 => Ct::U64(expanded.get::<FheUint64>(0)?.ok_or_else(|| anyhow!("input is not an euint64"))?),
        FheType::Bool => Ct::Bool(expanded.get::<FheBool>(0)?.ok_or_else(|| anyhow!("input is not an ebool"))?),
    })
}

/// Block decoding parameters of the default configuration (2_2 radix blocks with a padding bit).
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Encoding {
    pub message_modulus: u64,
    pub carry_modulus: u64,
}

impl Encoding {
    pub fn delta(&self) -> u64 {
        (1u64 << 63) / (self.message_modulus * self.carry_modulus)
    }

    /// `round(v / delta) mod (2 * message * carry)`, then the message part.
    pub fn decode_block(&self, plain: u64) -> u64 {
        let d = self.delta();
        let q = plain / d + u64::from((plain % d) >= d / 2 + d % 2);
        let full = 2 * self.message_modulus * self.carry_modulus;
        (q % full) % self.message_modulus
    }
}

pub fn encoding_of(ct: &Ct) -> Encoding {
    let blk = match ct {
        Ct::U64(c) => c.clone().into_raw_parts().0.blocks()[0].clone(),
        Ct::Bool(c) => c.clone().into_raw_parts(),
    };
    Encoding { message_modulus: blk.message_modulus.0, carry_modulus: blk.carry_modulus.0 }
}

/// Key material a decryption node holds: two of the three additive shares of the LWE key.
#[derive(Clone, Serialize, Deserialize)]
pub struct NodeShares {
    pub node: usize,
    /// (share index, share vector)
    pub shares: Vec<(usize, Vec<u64>)>,
    pub lwe_dimension: usize,
    /// sha3-256 of the public server key this key set belongs to.
    pub key_set_id: String,
}

/// Dealer: split the client key's LWE encryption key into three additive shares and hand node `i` all but share `i`.
pub fn deal_shares(ck: &ClientKey, key_set_id: &str, rng: &mut impl RngCore) -> Vec<NodeShares> {
    let s: Vec<u64> = lwe_key(ck);
    let n = s.len();
    let s0: Vec<u64> = (0..n).map(|_| rng.next_u64()).collect();
    let s1: Vec<u64> = (0..n).map(|_| rng.next_u64()).collect();
    let s2: Vec<u64> = (0..n).map(|k| s[k].wrapping_sub(s0[k]).wrapping_sub(s1[k])).collect();
    let all = [s0, s1, s2];
    (0..SHARES)
        .map(|node| NodeShares {
            node,
            shares: (0..SHARES).filter(|j| *j != node).map(|j| (j, all[j].clone())).collect(),
            lwe_dimension: n,
            key_set_id: key_set_id.to_string(),
        })
        .collect()
}

/// The LWE key ciphertexts rest under (the big key in the KS-PBS pattern).
pub fn lwe_key(ck: &ClientKey) -> Vec<u64> {
    let (integer_ck, ..) = ck.clone().into_raw_parts();
    let shortint_ck = integer_ck.into_raw_parts();
    shortint_ck.encryption_key().as_ref().to_vec()
}

/// One node's partial decryption of every block of `ct` for one of its shares.
pub fn partial(ct: &Ct, share: &[u64], rng: &mut impl Rng) -> Result<Vec<u64>> {
    let bound = 1i64 << SMUDGE_BITS;
    ct.lwe_blocks()
        .iter()
        .map(|blk| {
            let n = blk.len() - 1;
            if n != share.len() {
                bail!("ciphertext dimension {n} does not match share dimension {}", share.len());
            }
            let dot = blk[..n].iter().zip(share).fold(0u64, |acc, (a, s)| acc.wrapping_add(a.wrapping_mul(*s)));
            let e = rng.gen_range(-bound..=bound) as u64; // two's complement wrap is the torus negative
            Ok(dot.wrapping_add(e))
        })
        .collect()
}

/// Combine one partial per share (index = share index) into the plaintext.
pub fn combine(ct: &Ct, partials: &[Vec<u64>; SHARES]) -> Result<u64> {
    let enc = encoding_of(ct);
    let blocks = ct.lwe_blocks();
    for p in partials {
        if p.len() != blocks.len() {
            bail!("partial has {} blocks, ciphertext has {}", p.len(), blocks.len());
        }
    }
    let bits = enc.message_modulus.ilog2();
    let mut value: u64 = 0;
    for (k, blk) in blocks.iter().enumerate() {
        let body = *blk.last().unwrap();
        let plain = partials.iter().fold(body, |acc, p| acc.wrapping_sub(p[k]));
        let m = enc.decode_block(plain);
        if k as u32 * bits < 64 {
            value |= m << (k as u32 * bits);
        }
    }
    Ok(match ct {
        Ct::Bool(_) => value & 1,
        Ct::U64(_) => value,
    })
}

pub fn decrypt_with_client_key(ck: &ClientKey, ct: &Ct) -> u64 {
    match ct {
        Ct::U64(c) => c.decrypt(ck),
        Ct::Bool(c) => u64::from(c.decrypt(ck)),
    }
}

pub fn default_config() -> tfhe::Config {
    ConfigBuilder::default().build()
}

pub fn ser<T: serde::Serialize + tfhe::Versionize + tfhe::named::Named>(obj: &T) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    safe_serialize(obj, &mut out, SIZE_LIMIT).map_err(|e| anyhow!("serialize: {e}"))?;
    Ok(out)
}

pub fn de<T: serde::de::DeserializeOwned + tfhe::Unversionize + tfhe::named::Named>(bytes: &[u8]) -> Result<T> {
    safe_deserialize(bytes, SIZE_LIMIT).map_err(|e| anyhow!("deserialize: {e}"))
}

pub fn chacha(seed: [u8; 32]) -> rand_chacha::ChaCha20Rng {
    rand_chacha::ChaCha20Rng::from_seed(seed)
}

pub type Keys = (ClientKey, ServerKey, CompactPublicKey);

pub fn generate() -> Keys {
    let (ck, sk) = tfhe::generate_keys(default_config());
    let pk = CompactPublicKey::new(&ck);
    (ck, sk, pk)
}
