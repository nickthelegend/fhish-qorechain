use crate::{
    error,
    msg::{ExecuteMsg, QueryMsg},
    settlement, signing,
};
use cosmwasm_std::{
    ensure, to_json_binary, Addr, Binary, Deps, DepsMut, Env, HexBinary, Response, StdResult,
    Uint64, WasmMsg,
};
use cw_storage_plus::{Item, Map};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Config {
    pub settlement: Addr,
    pub key_set: HexBinary,
    pub members: Vec<Binary>,
}
#[derive(Serialize, Deserialize, Default)]
pub struct Receipt {
    pub votes: [Option<Uint64>; 3],
    pub paid: Option<Uint64>,
}

const CONFIG: Item<Config> = Item::new("oracle");
const REQUESTS: Map<(&Addr, u64), Receipt> = Map::new("requests");

pub fn init(deps: DepsMut, settlement: String, members: Vec<Binary>) -> StdResult<()> {
    ensure!(members.len() == 3, error("three committee keys required"));
    for (i, key) in members.iter().enumerate() {
        ensure!(
            !members[..i].contains(key),
            error("duplicate committee key")
        );
        signing::public_key(key)?;
    }
    let settlement = deps.api.addr_validate(&settlement)?;
    let cfg: settlement::Config = deps
        .querier
        .query_wasm_smart(&settlement, &QueryMsg::SettlementConfig {})?;
    CONFIG.save(
        deps.storage,
        &Config {
            settlement,
            key_set: cfg.key_set,
            members,
        },
    )
}

pub fn request(deps: DepsMut, source: Addr, handle: Uint64) -> StdResult<Response> {
    let key = (&source, handle.u64());
    ensure!(!REQUESTS.has(deps.storage, key), error("duplicate request"));
    // The requesting contract can expose only its own handles. A token requests only the burn output.
    REQUESTS.save(deps.storage, key, &Receipt::default())?;
    Ok(Response::new().add_event(
        cosmwasm_std::Event::new("fhish.decrypt")
            .add_attribute("source", source)
            .add_attribute("handle", handle),
    ))
}

pub fn vote(
    deps: DepsMut,
    env: Env,
    source: String,
    handle: Uint64,
    value: Uint64,
    member: u8,
    signature: Binary,
) -> StdResult<Response> {
    let source = deps.api.addr_validate(&source)?;
    let key = (&source, handle.u64());
    let mut receipt = REQUESTS.load(deps.storage, key)?;
    let idx = member as usize;
    ensure!(
        idx < 3 && receipt.paid.is_none() && receipt.votes[idx].is_none(),
        error("invalid or duplicate vote")
    );
    let cfg = CONFIG.load(deps.storage)?;
    let digest: HexBinary = deps.querier.query_wasm_smart(
        cfg.settlement,
        &QueryMsg::Result {
            source: source.to_string(),
            handle,
        },
    )?;
    signing::verify(
        &cfg.members[idx],
        &signing::reveal(
            &env,
            source.as_str(),
            &cfg.key_set,
            handle.u64(),
            &digest,
            value.u64(),
        ),
        &signature,
    )?;
    receipt.votes[idx] = Some(value);
    let mut response = Response::new()
        .add_attribute("action", "vote")
        .add_attribute("member", member.to_string());
    if receipt.votes.iter().filter(|v| **v == Some(value)).count() == 2 {
        receipt.paid = Some(value);
        response = response.add_message(WasmMsg::Execute {
            contract_addr: source.to_string(),
            msg: to_json_binary(&ExecuteMsg::Payout { handle, value })?,
            funds: vec![],
        });
    }
    REQUESTS.save(deps.storage, key, &receipt)?;
    Ok(response)
}

pub fn query(deps: Deps, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::OracleConfig {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::Receipt { source, handle } => to_json_binary(&REQUESTS.load(
            deps.storage,
            (&deps.api.addr_validate(&source)?, handle.u64()),
        )?),
        _ => Err(error("unknown oracle query")),
    }
}
