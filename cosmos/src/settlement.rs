use crate::{error, msg::QueryMsg, signing};
use cosmwasm_std::{
    ensure, to_json_binary, Addr, Binary, Deps, DepsMut, Env, HexBinary, Response, StdResult,
    Uint64,
};
use cw_storage_plus::{Item, Map};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Config {
    pub signer: Binary,
    pub key_set: HexBinary,
}
const CONFIG: Item<Config> = Item::new("settlement");
const LAST: Map<&Addr, Uint64> = Map::new("last");
const RESULT: Map<(&Addr, u64), HexBinary> = Map::new("result");
pub const MAX_BATCH: usize = 32;

pub fn init(deps: DepsMut, signer: Binary, key_set: HexBinary) -> StdResult<()> {
    signing::public_key(&signer)?;
    ensure!(key_set.len() == 32, error("key set length"));
    CONFIG.save(deps.storage, &Config { signer, key_set })
}

pub fn post(
    deps: DepsMut,
    env: Env,
    source: String,
    first: Uint64,
    digests: Vec<HexBinary>,
    signature: Binary,
) -> StdResult<Response> {
    let source = deps.api.addr_validate(&source)?;
    ensure!(
        (1..=MAX_BATCH).contains(&digests.len()) && digests.iter().all(|d| d.len() == 32),
        error("invalid batch")
    );
    let last = LAST.may_load(deps.storage, &source)?.unwrap_or_default();
    ensure!(
        first == last.checked_add(Uint64::one())?,
        error("batch gap or replay")
    );
    let end = last.checked_add(Uint64::new(digests.len() as u64))?;
    let head: Uint64 = deps.querier.query_wasm_smart(&source, &QueryMsg::Head {})?;
    ensure!(end <= head, error("unrequested handle"));
    let cfg = CONFIG.load(deps.storage)?;
    signing::verify(
        &cfg.signer,
        &signing::batch(&env, source.as_str(), &cfg.key_set, first.u64(), &digests),
        &signature,
    )?;
    for (i, d) in digests.into_iter().enumerate() {
        RESULT.save(deps.storage, (&source, first.u64() + i as u64), &d)?;
    }
    LAST.save(deps.storage, &source, &end)?;
    Ok(Response::new()
        .add_attribute("action", "batch")
        .add_attribute("source", source)
        .add_attribute("first", first)
        .add_attribute("last", end))
}

pub fn query(deps: Deps, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::SettlementConfig {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::Settled { source } => to_json_binary(
            &LAST
                .may_load(deps.storage, &deps.api.addr_validate(&source)?)?
                .unwrap_or_default(),
        ),
        QueryMsg::Result { source, handle } => to_json_binary(&RESULT.load(
            deps.storage,
            (&deps.api.addr_validate(&source)?, handle.u64()),
        )?),
        _ => Err(error("unknown settlement query")),
    }
}
