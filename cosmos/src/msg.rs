use cosmwasm_std::{Binary, HexBinary, Uint64};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "snake_case")]
pub enum InstantiateMsg {
    Settlement {
        signer: Binary,
        key_set: HexBinary,
    },
    Oracle {
        settlement: String,
        members: Vec<Binary>,
    },
    Token {
        oracle: String,
        denom: String,
    },
}

/// Single-use compact input expanded and stored by the coprocessor.
/// Signed for the exact chain, token, owner, key set and expanded ciphertext.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Input {
    pub digest: HexBinary,
    pub signature: Binary,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "snake_case")]
pub enum ExecuteMsg {
    Wrap {},
    Transfer {
        recipient: String,
        input: Input,
    },
    Unwrap {
        input: Input,
    },
    Payout {
        handle: Uint64,
        value: Uint64,
    },
    Allow {
        handle: Uint64,
        account: String,
    },
    PostBatch {
        source: String,
        first: Uint64,
        digests: Vec<HexBinary>,
        signature: Binary,
    },
    Request {
        handle: Uint64,
    },
    Vote {
        source: String,
        handle: Uint64,
        value: Uint64,
        member: u8,
        signature: Binary,
    },
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "snake_case")]
pub enum QueryMsg {
    SettlementConfig {},
    OracleConfig {},
    TokenConfig {},
    Head {},
    Operation { handle: Uint64 },
    Allowed { handle: Uint64, account: String },
    Balance { account: String },
    Withdrawal { handle: Uint64 },
    Settled { source: String },
    Result { source: String, handle: Uint64 },
    Receipt { source: String, handle: Uint64 },
}
