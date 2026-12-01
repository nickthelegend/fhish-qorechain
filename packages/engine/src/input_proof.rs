//! One proven compact input, under the network's dedicated compact encryption and casting keys.
use crate::{Ct, FheType};
use anyhow::{anyhow, ensure, Result};
use tfhe::integer::ciphertext::IntegerProvenCompactCiphertextListConformanceParams;
use tfhe::prelude::*;
use tfhe::safe_serialization::safe_deserialize_conformant;
use tfhe::shortint::parameters::{
    CompactPublicKeyEncryptionParameters, PARAM_KEYSWITCH_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
    PARAM_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
    PARAM_PKE_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
};
use tfhe::zk::CompactPkeCrs;
use tfhe::{
    CompactPublicKey, Config, ConfigBuilder, FheBool, FheUint64, ProvenCompactCiphertextList,
};

pub const SCHEME: &str = "fhish-tfhe-zkv2-1";

pub fn config() -> Config {
    ConfigBuilder::with_custom_parameters(PARAM_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128)
        .use_dedicated_compact_public_key_parameters((
            PARAM_PKE_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
            PARAM_KEYSWITCH_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
        ))
        .build()
}

/// Diana's original compact key encrypts directly under the big LWE key. Check
/// its actual encryption parameters before using the same ZKV2 CRS generator.
/// Packing and sanitization use the existing PBS key instead of a casting key.
pub fn proof_parameters(pk: &CompactPublicKey) -> Result<CompactPublicKeyEncryptionParameters> {
    let params = pk.parameters();
    let dedicated = PARAM_PKE_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128;
    if params != dedicated {
        let direct = CompactPublicKeyEncryptionParameters::try_from(
            PARAM_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128,
        )?;
        ensure!(params == direct, "unsupported direct compact public key");
        ensure!(
            params.encryption_lwe_dimension == dedicated.encryption_lwe_dimension
                && params.encryption_noise_distribution == dedicated.encryption_noise_distribution
                && params.message_modulus == dedicated.message_modulus
                && params.carry_modulus == dedicated.carry_modulus
                && params.ciphertext_modulus == dedicated.ciphertext_modulus,
            "direct compact key does not match the ZKV2 encryption parameters"
        );
    }
    Ok(params)
}

pub fn verify(
    bytes: &[u8],
    ty: FheType,
    metadata: &[u8; 32],
    pk: &CompactPublicKey,
    crs: &CompactPkeCrs,
) -> Result<Ct> {
    let params = IntegerProvenCompactCiphertextListConformanceParams::from_crs_and_parameters(
        proof_parameters(pk)?,
        crs,
    );
    let list: ProvenCompactCiphertextList =
        safe_deserialize_conformant(bytes, 1024 * 1024, &params)
            .map_err(|e| anyhow!("invalid proven input: {e}"))?;
    ensure!(list.len() == 1, "expected one proven value");
    let values = list.verify_and_expand(crs, pk, metadata)?;
    Ok(match ty {
        FheType::Bool => Ct::Bool(
            values
                .get::<FheBool>(0)?
                .ok_or_else(|| anyhow!("expected bool"))?,
        ),
        FheType::Uint64 => Ct::U64(
            values
                .get::<FheUint64>(0)?
                .ok_or_else(|| anyhow!("expected uint64"))?,
        ),
    })
}
