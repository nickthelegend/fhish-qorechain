use cosmwasm_std::{testing::MockStorage, Addr, Uint64};
use fhish_native::fhe::{allow, allowed, Euint64, Fhe};

#[test]
fn operations_check_acl_and_type_even_after_handle_deserialization() {
    let mut storage = MockStorage::new();
    let app = Addr::unchecked("owner");
    let client = Addr::unchecked("client");
    let mut fh = Fhe {
        storage: &mut storage,
        actor: &app,
        events: vec![],
    };
    let aa = fh.trivial(Uint64::new(10)).unwrap();
    let bb = fh.trivial(Uint64::new(20)).unwrap();
    let max = fh.max(aa, bb).unwrap();
    let cond = fh.le(max, aa).unwrap();
    let forged: Euint64 = serde_json::from_value(serde_json::json!(cond.id())).unwrap();
    assert!(fh.add(forged, bb).is_err());
    assert_eq!(fh.events.len(), 4);
    allow(fh.storage, aa.id(), &app, &client).unwrap();
    fh.actor = &client;
    assert!(fh.sub(aa, bb).is_err());
    assert!(allow(fh.storage, bb.id(), &client, &client).is_err());
    assert!(allowed(fh.storage, aa.id(), &client));
}
