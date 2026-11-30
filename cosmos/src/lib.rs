// SPDX-License-Identifier: MIT
//! A single code upload supports three separately instantiated, immutable contract roles.
pub mod fhe;
pub mod msg;
mod oracle;
mod settlement;
pub mod signing;
mod token;

use cosmwasm_std::{
    ensure, Binary, Deps, DepsMut, Env, MessageInfo, Response, StdError, StdResult,
};
use cw_storage_plus::Item;
use msg::{ExecuteMsg, InstantiateMsg, QueryMsg};

fn error(message: &str) -> StdError {
    StdError::generic_err(message)
}

const ROLE: Item<u8> = Item::new("role");

#[cfg_attr(not(feature = "library"), cosmwasm_std::entry_point)]
pub fn instantiate(
    mut deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: InstantiateMsg,
) -> StdResult<Response> {
    ensure!(info.funds.is_empty(), error("unexpected funds"));
    let role = match msg {
        InstantiateMsg::Settlement { signer, key_set } => {
            settlement::init(deps.branch(), signer, key_set)?;
            1
        }
        InstantiateMsg::Oracle {
            settlement,
            members,
        } => {
            oracle::init(deps.branch(), settlement, members)?;
            2
        }
        InstantiateMsg::Token { oracle, denom } => {
            token::init(deps.branch(), oracle, denom)?;
            3
        }
    };
    ROLE.save(deps.storage, &role)?;
    Ok(Response::new())
}

#[cfg_attr(not(feature = "library"), cosmwasm_std::entry_point)]
pub fn execute(deps: DepsMut, env: Env, info: MessageInfo, msg: ExecuteMsg) -> StdResult<Response> {
    if !matches!(msg, ExecuteMsg::Wrap {}) {
        ensure!(info.funds.is_empty(), error("unexpected funds"));
    }
    match (ROLE.load(deps.storage)?, msg) {
        (
            1,
            ExecuteMsg::PostBatch {
                source,
                first,
                digests,
                signature,
            },
        ) => settlement::post(deps, env, source, first, digests, signature),
        (2, ExecuteMsg::Request { handle }) => oracle::request(deps, info.sender, handle),
        (
            2,
            ExecuteMsg::Vote {
                source,
                handle,
                value,
                member,
                signature,
            },
        ) => oracle::vote(deps, env, source, handle, value, member, signature),
        (3, msg) => token::execute(deps, env, info, msg),
        _ => Err(error("wrong contract role")),
    }
}

#[cfg_attr(not(feature = "library"), cosmwasm_std::entry_point)]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match ROLE.load(deps.storage)? {
        1 => settlement::query(deps, msg),
        2 => oracle::query(deps, msg),
        3 => token::query(deps, msg),
        _ => Err(error("unknown role")),
    }
}
