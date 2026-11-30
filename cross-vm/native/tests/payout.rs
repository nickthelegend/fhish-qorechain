use cosmwasm_std::{coin, coins, Addr, Empty};
use cw_multi_test::{App, ContractWrapper, Executor};
use fhish_conditional_payout::*;

struct Fixture {
    app: App,
    contract: Addr,
    gate: Addr,
    recipient: Addr,
    sponsor: Addr,
}
fn fixture() -> Fixture {
    let api = cosmwasm_std::testing::MockApi::default();
    let gate = api.addr_make("gate");
    let recipient = api.addr_make("recipient");
    let sponsor = api.addr_make("sponsor");
    let mut app = App::new(|router, _, storage| {
        router
            .bank
            .init_balance(storage, &sponsor, coins(100, "uqor"))
            .unwrap()
    });
    let code = app.store_code(Box::new(ContractWrapper::<_, _, _, _, _, _, Empty>::new(
        execute,
        instantiate,
        query,
    )));
    let contract = app
        .instantiate_contract(
            code,
            sponsor.clone(),
            &InstantiateMsg {
                gate: gate.to_string(),
                recipient: recipient.to_string(),
                amount: coin(10, "uqor"),
            },
            &[],
            "grant",
            None,
        )
        .unwrap();
    Fixture {
        app,
        contract,
        gate,
        recipient,
        sponsor,
    }
}
#[test]
fn pays_exact_recipient_once() {
    let mut f = fixture();
    f.app
        .execute_contract(
            f.sponsor.clone(),
            f.contract.clone(),
            &ExecuteMsg::Fund {},
            &coins(10, "uqor"),
        )
        .unwrap();
    assert!(f
        .app
        .execute_contract(
            f.sponsor.clone(),
            f.contract.clone(),
            &ExecuteMsg::Release {},
            &[]
        )
        .is_err());
    f.app
        .execute_contract(
            f.gate.clone(),
            f.contract.clone(),
            &ExecuteMsg::Release {},
            &[],
        )
        .unwrap();
    assert!(f
        .app
        .execute_contract(f.gate, f.contract.clone(), &ExecuteMsg::Release {}, &[])
        .is_err());
    let g: Grant = f
        .app
        .wrap()
        .query_wasm_smart(f.contract, &QueryMsg::Grant {})
        .unwrap();
    assert!(g.funded && g.released);
    assert_eq!(
        f.app.wrap().query_balance(f.recipient, "uqor").unwrap(),
        coin(10, "uqor")
    );
}
#[test]
fn refused_transfers_roll_back() {
    let mut f = fixture();
    assert!(f
        .app
        .execute_contract(f.gate, f.contract.clone(), &ExecuteMsg::Release {}, &[])
        .is_err());
    for bad in [9, 11] {
        assert!(f
            .app
            .execute_contract(
                f.sponsor.clone(),
                f.contract.clone(),
                &ExecuteMsg::Fund {},
                &coins(bad, "uqor")
            )
            .is_err());
    }
    assert_eq!(
        f.app.wrap().query_balance(&f.sponsor, "uqor").unwrap(),
        coin(100, "uqor")
    );
    f.app
        .execute_contract(
            f.sponsor.clone(),
            f.contract.clone(),
            &ExecuteMsg::Fund {},
            &coins(10, "uqor"),
        )
        .unwrap();
    assert!(f
        .app
        .execute_contract(
            f.sponsor.clone(),
            f.contract,
            &ExecuteMsg::Fund {},
            &coins(10, "uqor")
        )
        .is_err());
    assert_eq!(
        f.app.wrap().query_balance(f.sponsor, "uqor").unwrap(),
        coin(90, "uqor")
    );
}
