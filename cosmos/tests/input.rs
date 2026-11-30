// MIT · Copyright (c) 2026 Nivesh Gajengi
use cosmwasm_std::{
    testing::{mock_env, MockApi},
    Binary, HexBinary, Uint64,
};
use cw_multi_test::{App, ContractWrapper, Executor};
use fhish_native::{execute, instantiate, msg::*, query, signing};
use fips204::{
    ml_dsa_87,
    traits::{SerDes, Signer},
};
use rand::rngs::OsRng;
use serde_json::{json, Value};
use std::{
    env, fs,
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
};

#[test]
fn real_compact_input_is_bound_to_owner_and_cannot_be_replayed() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_owned();
    let keys = env::var_os("FHISH_TFHE_KEYS")
        .map(PathBuf::from)
        .unwrap_or(root.join(".data/local/keys/tfhe"));
    let engine = env::var_os("FHISH_ENGINE")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let local = root.join("packages/engine/target/release/fhish-engine");
            if local.exists() {
                local
            } else {
                PathBuf::from(env::var_os("HOME").unwrap())
                    .join("Library/Caches/fhish-target/release/fhish-engine")
            }
        });
    let ct = Command::new(&engine)
        .arg("encrypt")
        .arg("--keys")
        .arg(&keys)
        .args(["--ty", "5", "--value", "7"])
        .output()
        .unwrap();
    assert!(ct.status.success());
    let temp = tempfile::tempdir().unwrap();
    let mut process = Command::new(&engine)
        .arg("serve")
        .arg("--keys")
        .arg(&keys)
        .arg("--store")
        .arg(temp.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    writeln!(
        process.stdin.take().unwrap(),
        "{}",
        json!({"id":1,"cmd":"input","ty":5,"list":String::from_utf8(ct.stdout).unwrap().trim()})
    )
    .unwrap();
    let result = process.wait_with_output().unwrap();
    assert!(result.status.success());
    let stdout = String::from_utf8(result.stdout).unwrap();
    let answer: Value = serde_json::from_str(stdout.lines().last().unwrap()).unwrap();
    let digest = HexBinary::from_hex(answer["digest"].as_str().unwrap()).unwrap();
    let metadata: Value =
        serde_json::from_slice(&fs::read(keys.join("key_set.json")).unwrap()).unwrap();
    let key_set = HexBinary::from_hex(metadata["key_set_id"].as_str().unwrap()).unwrap();
    let mut app = App::default();
    let alice = MockApi::default().addr_make("alice");
    let bob = MockApi::default().addr_make("bob");
    let code = app.store_code(Box::new(ContractWrapper::new(execute, instantiate, query)));
    let (pk, sk) = ml_dsa_87::try_keygen_with_rng(&mut OsRng).unwrap();
    let settlement = app
        .instantiate_contract(
            code,
            alice.clone(),
            &InstantiateMsg::Settlement {
                signer: pk.into_bytes().to_vec().into(),
                key_set: key_set.clone(),
            },
            &[],
            "settlement",
            None,
        )
        .unwrap();
    let members = (0..3)
        .map(|_| {
            Binary::new(
                ml_dsa_87::try_keygen_with_rng(&mut OsRng)
                    .unwrap()
                    .0
                    .into_bytes()
                    .to_vec(),
            )
        })
        .collect();
    let oracle = app
        .instantiate_contract(
            code,
            alice.clone(),
            &InstantiateMsg::Oracle {
                settlement: settlement.to_string(),
                members,
            },
            &[],
            "oracle",
            None,
        )
        .unwrap();
    let token = app
        .instantiate_contract(
            code,
            alice.clone(),
            &InstantiateMsg::Token {
                oracle: oracle.to_string(),
                denom: "uqor".into(),
            },
            &[],
            "token",
            None,
        )
        .unwrap();
    let mut domain = mock_env();
    domain.block = app.block_info();
    domain.contract.address = token.clone();
    let message = signing::input(&domain, alice.as_str(), &key_set, &digest);
    let signature = sk
        .try_sign_with_rng(&mut OsRng, &message, &[])
        .unwrap()
        .to_vec()
        .into();
    let transfer = ExecuteMsg::Transfer {
        recipient: bob.to_string(),
        input: Input { digest, signature },
    };
    assert!(app
        .execute_contract(bob, token.clone(), &transfer, &[])
        .is_err());
    let head: Uint64 = app
        .wrap()
        .query_wasm_smart(&token, &QueryMsg::Head {})
        .unwrap();
    assert!(head.is_zero());
    let receipt = app
        .execute_contract(alice.clone(), token.clone(), &transfer, &[])
        .unwrap();
    assert!(receipt.events.iter().any(|e| e.ty == "wasm-fhish.op"));
    assert!(app.execute_contract(alice, token, &transfer, &[]).is_err());
}
