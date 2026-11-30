//! Handles are scoped to the emitting contract. The application owns each fresh result.
//! Persisting the operation also lets a disconnected subscriber catch up without an indexer.
use crate::error;
use cosmwasm_std::{ensure, to_json_string, Addr, Event, HexBinary, StdResult, Storage, Uint64};
use cw_storage_plus::{Item, Map};
use serde::{Deserialize, Serialize};

#[derive(Copy, Clone, Debug, Serialize, Deserialize)]
pub struct Euint64(Uint64);
#[derive(Copy, Clone, Debug, Serialize, Deserialize)]
pub struct Ebool(Uint64);

impl Euint64 {
    pub fn id(self) -> Uint64 {
        self.0
    }
}
impl Ebool {
    pub fn id(self) -> Uint64 {
        self.0
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Op {
    Trivial { ty: u8, value: Uint64 },
    Input { digest: HexBinary },
    Add(Euint64, Euint64),
    Sub(Euint64, Euint64),
    Le(Euint64, Euint64),
    Select(Ebool, Euint64, Euint64),
    Max(Euint64, Euint64),
}

pub const HEAD: Item<Uint64> = Item::new("op_head");
pub const OPS: Map<u64, Op> = Map::new("ops");
const ACL: Map<(u64, &Addr), bool> = Map::new("acl");

pub fn allowed(s: &dyn Storage, handle: Uint64, who: &Addr) -> bool {
    ACL.has(s, (handle.u64(), who))
}

pub fn allow(s: &mut dyn Storage, handle: Uint64, caller: &Addr, account: &Addr) -> StdResult<()> {
    ensure!(allowed(s, handle, caller), error("handle ACL"));
    ACL.save(s, (handle.u64(), account), &true)
}

pub struct Fhe<'a> {
    pub storage: &'a mut dyn Storage,
    pub actor: &'a Addr,
    pub events: Vec<Event>,
}

impl Fhe<'_> {
    fn record(&mut self, op: Op) -> StdResult<Uint64> {
        use Op::*;
        let operands = match &op {
            Trivial { .. } | Input { .. } => vec![],
            Add(a, b) | Sub(a, b) | Le(a, b) | Max(a, b) => vec![(a.0, false), (b.0, false)],
            Select(c, a, b) => vec![(c.0, true), (a.0, false), (b.0, false)],
        };
        for (handle, expect_bool) in operands {
            ensure!(
                allowed(self.storage, handle, self.actor),
                error("operand ACL")
            );
            let is_bool = matches!(
                OPS.load(self.storage, handle.u64())?,
                Le(..) | Trivial { ty: 0, .. }
            );
            ensure!(is_bool == expect_bool, error("operand type mismatch"));
        }
        let seq = HEAD
            .may_load(self.storage)?
            .unwrap_or_default()
            .checked_add(Uint64::one())?;
        OPS.save(self.storage, seq.u64(), &op)?;
        HEAD.save(self.storage, &seq)?;
        ACL.save(self.storage, (seq.u64(), self.actor), &true)?;
        self.events.push(
            Event::new("fhish.op")
                .add_attribute("seq", seq)
                .add_attribute("op", to_json_string(&op)?),
        );
        Ok(seq)
    }
    pub fn trivial(&mut self, value: Uint64) -> StdResult<Euint64> {
        self.record(Op::Trivial { ty: 5, value }).map(Euint64)
    }
    pub fn boolean(&mut self, value: bool) -> StdResult<Ebool> {
        self.record(Op::Trivial {
            ty: 0,
            value: Uint64::new(value as u64),
        })
        .map(Ebool)
    }
    /// The embedding contract must authenticate the input attestation before calling this.
    pub fn imported(&mut self, digest: HexBinary) -> StdResult<Euint64> {
        ensure!(digest.len() == 32, error("input digest length"));
        self.record(Op::Input { digest }).map(Euint64)
    }
    pub fn add(&mut self, a: Euint64, b: Euint64) -> StdResult<Euint64> {
        self.record(Op::Add(a, b)).map(Euint64)
    }
    pub fn sub(&mut self, a: Euint64, b: Euint64) -> StdResult<Euint64> {
        self.record(Op::Sub(a, b)).map(Euint64)
    }
    pub fn max(&mut self, a: Euint64, b: Euint64) -> StdResult<Euint64> {
        self.record(Op::Max(a, b)).map(Euint64)
    }
    pub fn le(&mut self, a: Euint64, b: Euint64) -> StdResult<Ebool> {
        self.record(Op::Le(a, b)).map(Ebool)
    }
    pub fn select(&mut self, c: Ebool, a: Euint64, b: Euint64) -> StdResult<Euint64> {
        self.record(Op::Select(c, a, b)).map(Euint64)
    }
}
