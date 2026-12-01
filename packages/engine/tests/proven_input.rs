use fhish_engine::{decrypt_with_client_key, encrypt_input, input_proof, ser, FheType};
use tfhe::zk::{CompactPkeCrs, ZkComputeLoad};
use tfhe::{CompactPublicKey, ProvenCompactCiphertextList};

#[test]
fn proven_payment_under_an_existing_direct_key() {
    let (ck, sk, pk) = fhish_engine::generate();
    let crs = CompactPkeCrs::from_config(input_proof::config(), 64).unwrap();
    let domain = [42; 32];
    let bytes = ser(&ProvenCompactCiphertextList::builder(&pk)
        .push(7u64)
        .build_with_proof_packed(&crs, &domain, ZkComputeLoad::Verify)
        .unwrap())
    .unwrap();
    assert!(input_proof::check(&bytes, FheType::Uint64, &domain, &pk, &crs).is_ok());
    assert!(input_proof::check(&bytes, FheType::Uint64, &[43; 32], &pk, &crs).is_err());
    tfhe::set_server_key(sk);
    let check =
        |bytes: &[u8], domain| input_proof::verify(bytes, FheType::Uint64, domain, &pk, &crs);
    assert_eq!(
        decrypt_with_client_key(&ck, &check(&bytes, &domain).unwrap()),
        7
    );
    assert!(check(&bytes, &[43; 32]).is_err());
    assert!(check(&encrypt_input(&pk, FheType::Uint64, 7).unwrap(), &domain).is_err());
}

#[test]
fn verifier_checks_domain_cardinality_and_encrypted_type() {
    let config = input_proof::config();
    let (ck, sk) = tfhe::generate_keys(config);
    let pk = CompactPublicKey::new(&ck);
    let crs = CompactPkeCrs::from_config(config, 64).unwrap();
    tfhe::set_server_key(sk);
    let metadata = [17; 32];
    let list = ProvenCompactCiphertextList::builder(&pk)
        .push(true)
        .build_with_proof_packed(&crs, &metadata, ZkComputeLoad::Verify)
        .unwrap();
    let bytes = ser(&list).unwrap();
    let check = |bytes: &[u8], ty, domain| input_proof::verify(bytes, ty, domain, &pk, &crs);
    assert_eq!(
        decrypt_with_client_key(&ck, &check(&bytes, FheType::Bool, &metadata).unwrap()),
        1
    );
    assert!(check(&bytes, FheType::Bool, &[18; 32]).is_err());
    assert!(check(&bytes, FheType::Uint64, &metadata).is_err());
    let ordinary = encrypt_input(&pk, FheType::Bool, 1).unwrap();
    assert!(check(&ordinary, FheType::Bool, &metadata).is_err());
    let two = ProvenCompactCiphertextList::builder(&pk)
        .push(true)
        .push(false)
        .build_with_proof_packed(&crs, &metadata, ZkComputeLoad::Verify)
        .unwrap();
    assert!(check(&ser(&two).unwrap(), FheType::Bool, &metadata).is_err());
}
