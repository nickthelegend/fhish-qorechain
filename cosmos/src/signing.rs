//! ML-DSA signs the SHA-256 of a sequence of u32-length-prefixed byte strings.
//! Integers inside a field are unsigned 64-bit big-endian. FIPS 204 context is empty.
use crate::error;
use cosmwasm_std::{ensure, Binary, Env, HexBinary, StdResult};
use fips204::{
    ml_dsa_87,
    traits::{SerDes, Verifier},
};
use sha2::{Digest, Sha256};

pub fn public_key(bytes: &Binary) -> StdResult<ml_dsa_87::PublicKey> {
    let raw = bytes
        .as_slice()
        .try_into()
        .map_err(|_| error("ML-DSA-87 public key length"))?;
    ml_dsa_87::PublicKey::try_from_bytes(raw).map_err(error)
}

pub fn verify(key: &Binary, message: &[u8; 32], signature: &Binary) -> StdResult<()> {
    let sig = signature
        .as_slice()
        .try_into()
        .map_err(|_| error("ML-DSA-87 signature length"))?;
    ensure!(
        public_key(key)?.verify(message, sig, &[]),
        error("invalid ML-DSA-87 signature")
    );
    Ok(())
}

pub fn frame(fields: &[&[u8]]) -> [u8; 32] {
    let mut sha = Sha256::new();
    for f in fields {
        sha.update((f.len() as u32).to_be_bytes());
        sha.update(f);
    }
    sha.finalize().into()
}

pub fn input(env: &Env, owner: &str, key_set: &HexBinary, digest: &HexBinary) -> [u8; 32] {
    frame(&[
        b"fhish.native/input/u64/v1",
        env.block.chain_id.as_bytes(),
        env.contract.address.as_bytes(),
        owner.as_bytes(),
        key_set.as_slice(),
        digest.as_slice(),
    ])
}

pub fn batch(
    env: &Env,
    source: &str,
    key_set: &HexBinary,
    first: u64,
    digests: &[HexBinary],
) -> [u8; 32] {
    let packed: Vec<u8> = digests.iter().flat_map(|d| d.iter().copied()).collect();
    frame(&[
        b"fhish.native/batch/v1",
        env.block.chain_id.as_bytes(),
        env.contract.address.as_bytes(),
        source.as_bytes(),
        key_set.as_slice(),
        &first.to_be_bytes(),
        &packed,
    ])
}

pub fn reveal(
    env: &Env,
    source: &str,
    key_set: &HexBinary,
    handle: u64,
    digest: &HexBinary,
    value: u64,
) -> [u8; 32] {
    frame(&[
        b"fhish.native/reveal/v1",
        env.block.chain_id.as_bytes(),
        env.contract.address.as_bytes(),
        source.as_bytes(),
        key_set.as_slice(),
        &handle.to_be_bytes(),
        digest.as_slice(),
        &value.to_be_bytes(),
    ])
}
