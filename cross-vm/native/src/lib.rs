use cosmwasm_std::{
    entry_point, to_json_binary, Addr, BankMsg, Binary, Coin, Deps, DepsMut, Env, MessageInfo,
    Response, StdError, StdResult,
};
use cw_storage_plus::Item;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug)]
pub struct InstantiateMsg {
    /// The qor1 encoding of the calling EVM gate's 20 bytes.
    pub gate: String,
    pub recipient: String,
    pub amount: Coin,
}
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "snake_case")]
pub enum ExecuteMsg {
    Fund {},
    Release {},
}
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "snake_case")]
pub enum QueryMsg {
    Grant {},
}
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Grant {
    pub gate: Addr,
    pub recipient: Addr,
    pub amount: Coin,
    pub funded: bool,
    pub released: bool,
}
const GRANT: Item<Grant> = Item::new("grant");

#[entry_point]
pub fn instantiate(
    deps: DepsMut,
    _: Env,
    info: MessageInfo,
    msg: InstantiateMsg,
) -> StdResult<Response> {
    if !info.funds.is_empty() || msg.amount.denom != "uqor" || msg.amount.amount.is_zero() {
        return Err(StdError::generic_err(
            "expected a positive uqor grant and no initial funds",
        ));
    }
    GRANT.save(
        deps.storage,
        &Grant {
            gate: deps.api.addr_validate(&msg.gate)?,
            recipient: deps.api.addr_validate(&msg.recipient)?,
            amount: msg.amount,
            funded: false,
            released: false,
        },
    )?;
    Ok(Response::new())
}

#[entry_point]
pub fn execute(deps: DepsMut, _: Env, info: MessageInfo, msg: ExecuteMsg) -> StdResult<Response> {
    let mut g = GRANT.load(deps.storage)?;
    let response = match msg {
        ExecuteMsg::Fund {} => {
            if g.funded || info.funds.as_slice() != [g.amount.clone()] {
                return Err(StdError::generic_err("expected exact one-time funding"));
            }
            g.funded = true;
            Response::new().add_attribute("action", "fund")
        }
        ExecuteMsg::Release {} => {
            if info.sender != g.gate || !info.funds.is_empty() || !g.funded || g.released {
                return Err(StdError::generic_err("grant cannot be released"));
            }
            g.released = true;
            Response::new()
                .add_message(BankMsg::Send {
                    to_address: g.recipient.to_string(),
                    amount: vec![g.amount.clone()],
                })
                .add_attribute("action", "release")
        }
    };
    GRANT.save(deps.storage, &g)?;
    Ok(response)
}

#[entry_point]
pub fn query(deps: Deps, _: Env, _: QueryMsg) -> StdResult<Binary> {
    to_json_binary(&GRANT.load(deps.storage)?)
}
