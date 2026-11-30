//! Real tfhe-rs keys, real ciphertexts: no mocks. One key set is generated per test binary run (~5 s).
use fhish_engine::*;
use rand::SeedableRng;
use std::sync::OnceLock;

struct Fixture {
    ck: tfhe::ClientKey,
    pk: tfhe::CompactPublicKey,
    nodes: Vec<NodeShares>,
}

fn fx() -> &'static Fixture {
    static F: OnceLock<Fixture> = OnceLock::new();
    F.get_or_init(|| {
        let (ck, sk, pk) = generate();
        tfhe::set_server_key(sk);
        let mut rng = rand_chacha::ChaCha20Rng::seed_from_u64(1);
        let nodes = deal_shares(&ck, "test", &mut rng);
        Fixture { ck, pk, nodes }
    })
}

fn sk_on_thread() {
    // tfhe's server key is thread-local; tests run on several threads
    thread_local!(static SET: std::cell::Cell<bool> = const { std::cell::Cell::new(false) });
    SET.with(|s| {
        if !s.get() {
            let f = fx();
            let (_, sk) = (f, tfhe::ServerKey::new(&f.ck));
            tfhe::set_server_key(sk);
            s.set(true);
        }
    });
}

fn enc(v: u64) -> Ct {
    sk_on_thread();
    expand_input(&encrypt_input(&fx().pk, FheType::Uint64, v).unwrap(), FheType::Uint64).unwrap()
}

fn threshold(ct: &Ct, a: usize, b: usize) -> u64 {
    let mut rng = rand_chacha::ChaCha20Rng::seed_from_u64(9);
    let mut parts: [Option<Vec<u64>>; SHARES] = Default::default();
    for n in [a, b] {
        for (j, s) in &fx().nodes[n].shares {
            if parts[*j].is_none() {
                parts[*j] = Some(partial(ct, s, &mut rng).unwrap());
            }
        }
    }
    combine(ct, &parts.map(|p| p.unwrap())).unwrap()
}

#[test]
fn every_node_holds_two_shares_and_misses_its_own() {
    for n in &fx().nodes {
        let idx: Vec<usize> = n.shares.iter().map(|(j, _)| *j).collect();
        assert_eq!(idx.len(), 2);
        assert!(!idx.contains(&n.node));
    }
}

#[test]
fn shares_sum_to_the_real_lwe_key() {
    let s = lwe_key(&fx().ck);
    let get = |j: usize| fx().nodes.iter().flat_map(|n| n.shares.iter()).find(|(i, _)| *i == j).unwrap().1.clone();
    let (s0, s1, s2) = (get(0), get(1), get(2));
    for k in 0..s.len() {
        assert_eq!(s0[k].wrapping_add(s1[k]).wrapping_add(s2[k]), s[k]);
    }
}

#[test]
fn any_two_nodes_decrypt_add_and_sub_with_wraparound() {
    let (a, b) = (enc(u64::MAX - 5), enc(9));
    sk_on_thread();
    let sum = eval(Op::Add, &a, &b, None).unwrap();
    let diff = eval(Op::Sub, &b, &a, None).unwrap();
    for (i, j) in [(0, 1), (0, 2), (1, 2)] {
        assert_eq!(threshold(&sum, i, j), 3);
        assert_eq!(threshold(&diff, i, j), 15);
    }
}

#[test]
fn le_select_max_eq_match_plaintext_semantics() {
    let (a, b) = (enc(700), enc(250));
    sk_on_thread();
    let le = eval(Op::Le, &a, &b, None).unwrap();
    assert_eq!(threshold(&le, 0, 1), 0);
    let pick = eval(Op::Select, &le, &a, Some(&b)).unwrap(); // a <= b ? a : b
    assert_eq!(threshold(&pick, 1, 2), 250);
    assert_eq!(threshold(&eval(Op::Max, &a, &b, None).unwrap(), 0, 2), 700);
    assert_eq!(threshold(&eval(Op::Eq, &a, &a, None).unwrap(), 0, 1), 1);
    assert_eq!(decrypt_with_client_key(&fx().ck, &pick), 250);
}

#[test]
fn evaluation_is_deterministic_so_watchtowers_can_recompute_digests() {
    let (a, b) = (enc(41), enc(1));
    sk_on_thread();
    let x = eval(Op::Add, &a, &b, None).unwrap().to_bytes().unwrap();
    let y = eval(Op::Add, &a, &b, None).unwrap().to_bytes().unwrap();
    assert_eq!(digest(&x), digest(&y));
    let t1 = trivial(FheType::Uint64, 5).unwrap().to_bytes().unwrap();
    let t2 = trivial(FheType::Uint64, 5).unwrap().to_bytes().unwrap();
    assert_eq!(t1, t2);
}

#[test]
fn a_wrong_partial_gives_garbage_not_the_value() {
    // A node that lacks share j and guesses it (here: uses zeros) does not get the plaintext.
    let ct = enc(123_456);
    let mut rng = rand_chacha::ChaCha20Rng::seed_from_u64(3);
    let n0 = &fx().nodes[0]; // holds shares 1 and 2, misses 0
    let p1 = partial(&ct, &n0.shares.iter().find(|(j, _)| *j == 1).unwrap().1, &mut rng).unwrap();
    let p2 = partial(&ct, &n0.shares.iter().find(|(j, _)| *j == 2).unwrap().1, &mut rng).unwrap();
    let guess = partial(&ct, &vec![0u64; n0.lwe_dimension], &mut rng).unwrap();
    assert_ne!(combine(&ct, &[guess, p1, p2]).unwrap(), 123_456);
}

#[test]
fn ciphertexts_round_trip_and_reject_wrong_types() {
    let ct = enc(77);
    let bytes = ct.to_bytes().unwrap();
    assert_eq!(bytes[0], FheType::Uint64 as u8);
    let back = Ct::from_bytes(&bytes).unwrap();
    assert_eq!(digest(&back.to_bytes().unwrap()), digest(&bytes));
    assert!(Ct::from_bytes(&[9, 1, 2, 3]).is_err());
    sk_on_thread();
    assert!(eval(Op::Le, &trivial(FheType::Bool, 1).unwrap(), &ct, None).is_err());
}
