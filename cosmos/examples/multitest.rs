//! JSON lines driver used by the real-ciphertext payment test. All calls go through the
//! cw-multi-test router, including nested queries, oracle callbacks and bank transfers.
use cosmwasm_std::{coins, testing::MockApi, Addr, Coin};
use cw_multi_test::{App, AppBuilder, ContractWrapper, Executor};
use fhish_native::{execute, instantiate, msg::*, query};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{self, BufRead};

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Call {
    Instantiate(InstantiateMsg),
    Execute {
        sender: String,
        contract: String,
        msg: ExecuteMsg,
        funds: Vec<Coin>,
    },
    Query {
        contract: String,
        msg: QueryMsg,
    },
    Bank {
        account: String,
    },
}

fn call(
    app: &mut App,
    code: u64,
    alice: &Addr,
    cmd: Call,
) -> Result<Value, Box<dyn std::error::Error>> {
    match cmd {
        Call::Instantiate(msg) => Ok(json!(app.instantiate_contract(
            code,
            alice.clone(),
            &msg,
            &[],
            "fhish",
            None
        )?)),
        Call::Execute {
            sender,
            contract,
            msg,
            funds,
        } => {
            let res = app.execute_contract(
                Addr::unchecked(sender),
                Addr::unchecked(contract),
                &msg,
                &funds,
            )?;
            Ok(json!({"events":res.events}))
        }
        Call::Query { contract, msg } => Ok(app.wrap().query_wasm_smart(contract, &msg)?),
        Call::Bank { account } => Ok(json!(app.wrap().query_balance(account, "uqor")?.amount)),
    }
}

fn main() {
    let alice = MockApi::default().addr_make("alice");
    let bob = MockApi::default().addr_make("bob");
    let mut app = AppBuilder::new().build(|router, _, store| {
        router
            .bank
            .init_balance(store, &alice, coins(10_000_000, "uqor"))
            .unwrap();
    });
    app.update_block(|b| b.chain_id = "fhish-native-local".into());
    let code = app.store_code(Box::new(ContractWrapper::new(execute, instantiate, query)));
    println!(
        "{}",
        json!({"alice":alice,"bob":bob,"chainId":app.block_info().chain_id})
    );
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let res = serde_json::from_str(&line)
            .map_err(Into::into)
            .and_then(|cmd| call(&mut app, code, &alice, cmd));
        match res {
            Ok(value) => println!("{}", json!({"ok":value})),
            Err(e) => println!("{}", json!({"error":format!("{e:#}")})),
        }
    }
}
