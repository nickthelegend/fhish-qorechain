use crate::{
    error,
    fhe::{self, Euint64, Fhe},
    msg::{ExecuteMsg, Input, QueryMsg},
    oracle, settlement, signing,
};
use cosmwasm_std::{
    ensure, to_json_binary, Addr, BankMsg, Binary, Coin, Deps, DepsMut, Env, HexBinary,
    MessageInfo, Response, StdResult, Uint64, WasmMsg,
};
use cw_storage_plus::{Item, Map};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Config {
    pub oracle: Addr,
    pub settlement: Addr,
    pub denom: String,
    pub key_set: HexBinary,
    pub signer: Binary,
}
const CONFIG: Item<Config> = Item::new("token");
const BALANCE: Map<&Addr, Euint64> = Map::new("balance");
const WITHDRAWAL: Map<u64, Addr> = Map::new("withdrawal");
const RESERVE: Item<Uint64> = Item::new("reserve");
const USED: Map<&[u8], bool> = Map::new("used");

pub fn init(deps: DepsMut, oracle: String, denom: String) -> StdResult<()> {
    ensure!(
        (3..=128).contains(&denom.len())
            && denom.as_bytes()[0].is_ascii_alphabetic()
            && denom
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"/:._-".contains(&b)),
        error("invalid denom")
    );
    let oracle = deps.api.addr_validate(&oracle)?;
    let conf: oracle::Config = deps
        .querier
        .query_wasm_smart(&oracle, &QueryMsg::OracleConfig {})?;
    let settlement: settlement::Config = deps
        .querier
        .query_wasm_smart(&conf.settlement, &QueryMsg::SettlementConfig {})?;
    RESERVE.save(deps.storage, &Uint64::zero())?;
    CONFIG.save(
        deps.storage,
        &Config {
            oracle,
            settlement: conf.settlement,
            denom,
            key_set: settlement.key_set,
            signer: settlement.signer,
        },
    )
}

fn balance(fhe: &mut Fhe, who: &Addr) -> StdResult<Euint64> {
    match BALANCE.may_load(fhe.storage, who)? {
        Some(h) => Ok(h),
        None => fhe.trivial(Uint64::zero()),
    }
}
fn save(fhe: &mut Fhe, who: &Addr, h: Euint64) -> StdResult<()> {
    fhe::allow(fhe.storage, h.id(), fhe.actor, who)?;
    BALANCE.save(fhe.storage, who, &h)
}
fn credit(fhe: &mut Fhe, who: &Addr, amount: Euint64) -> StdResult<()> {
    let prev = balance(fhe, who)?;
    let next = fhe.add(prev, amount)?;
    save(fhe, who, next)
}
fn debit(fhe: &mut Fhe, env: &Env, cfg: &Config, who: &Addr, input: Input) -> StdResult<Euint64> {
    ensure!(
        input.digest.len() == 32 && !USED.has(fhe.storage, input.digest.as_slice()),
        error("invalid or consumed input")
    );
    signing::verify(
        &cfg.signer,
        &signing::input(env, who.as_str(), &cfg.key_set, &input.digest),
        &input.signature,
    )?;
    USED.save(fhe.storage, input.digest.as_slice(), &true)?;
    let amount = fhe.imported(input.digest)?;
    let prev = balance(fhe, who)?;
    let zero = fhe.trivial(Uint64::zero())?;
    let fits = fhe.le(amount, prev)?;
    let moved = fhe.select(fits, amount, zero)?;
    let next = fhe.sub(prev, moved)?;
    save(fhe, who, next)?;
    fhe::allow(fhe.storage, moved.id(), fhe.actor, who)?;
    Ok(moved)
}

pub fn execute(deps: DepsMut, env: Env, info: MessageInfo, msg: ExecuteMsg) -> StdResult<Response> {
    let cfg = CONFIG.load(deps.storage)?;
    let mut fhe = Fhe {
        storage: deps.storage,
        actor: &env.contract.address,
        events: vec![],
    };
    let mut response = Response::new();
    match msg {
        ExecuteMsg::Wrap {} => {
            ensure!(
                info.funds.len() == 1 && info.funds[0].denom == cfg.denom,
                error("one backing denomination required")
            );
            let n = Uint64::try_from(info.funds[0].amount)?;
            ensure!(!n.is_zero(), error("empty deposit"));
            RESERVE.update(fhe.storage, |r| {
                r.checked_add(n).map_err(cosmwasm_std::StdError::from)
            })?;
            let minted = fhe.trivial(n)?;
            credit(&mut fhe, &info.sender, minted)?;
        }
        ExecuteMsg::Transfer { recipient, input } => {
            let recipient = deps.api.addr_validate(&recipient)?;
            let moved = debit(&mut fhe, &env, &cfg, &info.sender, input)?;
            credit(&mut fhe, &recipient, moved)?;
            fhe::allow(fhe.storage, moved.id(), fhe.actor, &recipient)?;
            response = response.add_attribute("movement", moved.id());
        }
        ExecuteMsg::Unwrap { input } => {
            let handle = debit(&mut fhe, &env, &cfg, &info.sender, input)?.id();
            WITHDRAWAL.save(fhe.storage, handle.u64(), &info.sender)?;
            response = response
                .add_attribute("withdrawal", handle)
                .add_message(WasmMsg::Execute {
                    contract_addr: cfg.oracle.into(),
                    funds: vec![],
                    msg: to_json_binary(&ExecuteMsg::Request { handle })?,
                });
        }
        ExecuteMsg::Payout { handle, value } => {
            ensure!(info.sender == cfg.oracle, error("oracle only"));
            let to = WITHDRAWAL.load(fhe.storage, handle.u64())?;
            WITHDRAWAL.remove(fhe.storage, handle.u64());
            RESERVE.update(fhe.storage, |r| {
                r.checked_sub(value).map_err(cosmwasm_std::StdError::from)
            })?;
            if !value.is_zero() {
                response = response.add_message(BankMsg::Send {
                    to_address: to.into(),
                    amount: vec![Coin::new(value.u64() as u128, cfg.denom)],
                });
            }
        }
        ExecuteMsg::Allow { handle, account } => fhe::allow(
            fhe.storage,
            handle,
            &info.sender,
            &deps.api.addr_validate(&account)?,
        )?,
        _ => return Err(error("unknown token execute")),
    }
    Ok(response.add_events(fhe.events))
}

pub fn query(deps: Deps, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::TokenConfig {} => to_json_binary(&CONFIG.load(deps.storage)?),
        QueryMsg::Head {} => to_json_binary(&fhe::HEAD.may_load(deps.storage)?.unwrap_or_default()),
        QueryMsg::Operation { handle } => {
            to_json_binary(&fhe::OPS.load(deps.storage, handle.u64())?)
        }
        QueryMsg::Balance { account } => {
            to_json_binary(&BALANCE.may_load(deps.storage, &deps.api.addr_validate(&account)?)?)
        }
        QueryMsg::Allowed { handle, account } => to_json_binary(&fhe::allowed(
            deps.storage,
            handle,
            &deps.api.addr_validate(&account)?,
        )),
        QueryMsg::Withdrawal { handle } => {
            to_json_binary(&WITHDRAWAL.may_load(deps.storage, handle.u64())?)
        }
        _ => Err(error("unknown token query")),
    }
}
