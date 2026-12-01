# Build Before Q-Day: project form (draft for the project page)

The fields as they appear on build.qorechain.io. Items marked **Nick** can only be done by Nick.

| Field | Value |
|---|---|
| Name | Fhish on QoreChain |
| Category | Protocol Builders (team of 2–4) |
| One line | Every encrypted app in our QoreChain survey was a locked box the chain could only store. Fhish lets contracts compute on what’s inside, post-quantum end to end. |
| Team | Nick (nickthelegend), Manikanta. **Nick**: both register with GitHub + X + a QoreX testnet address |
| Repository | **Nick**: public GitHub repo (MIT), pushed only on his yes |
| Video (≤ 3 min) | **Nick**: record from docs/FILM.md |
| Cover image (16:9, ≥ 1200 × 675) | [Featured image, 1440 × 810](docs/shots/featured.jpg) · the live dashboard reading a local signed batch |
| Testnet addresses (qor1…) | Funded on Diana. [Contract and account addresses](docs/NICK.md#qor1-addresses-for-the-project-page). Deployer `qor18w73kjc7p2r83yaszus8rzkq9nt9c8h7q8u5qz`, coprocessor `qor1u35yk2upuu7y2p0sxa03pd49zn5lma5ey79ynk`, nodes `qor1y3jcac6jzdcegkc3hrh63ey7rkduf9ek036umd`, `qor192ss3eg6s5xc65wqqt2l3l6fsraekd7pqxlefy`, `qor13zmefkhmkmuhk5ysxp0m6u0vqc5h5yd0u5k2e5` (full list and amounts in docs/DEPLOY.md) |
| Country / region | **Nick** |
| Kits used | QoreChain SDK, EVM helpers, PQC, QoreSeal, React/QoreX connection, wallet mock and Synpress, RDK batch preparation, official MCP verification. Native RDK publication awaits rollup funding. [Evidence by kit and feature](README.md#qorechain-tech-used) |
| Special awards | Best AI-Native Build (AI_USAGE.md), Top-Quality, People's Choice |

## Description

Every "encrypted app" we found among the fest's projects stores a locked box the chain can only hand back. Fhish
lets contracts compute on encrypted values: add, subtract, compare, select, max, and multiply by a public scalar,
through a Zama-style `FHE.sol`. Each layer is a lattice:
- TFHE inputs encrypted in the browser;
- results settled in ML-DSA-87 signed batches that QoreChain verifies with its pqcVerify precompile;
- decryption by 2 of 3 nodes that never hold the key alone, sealed to the user's ML-KEM-1024 key through QoreSeal.

A watchtower re-runs every operation, and a wrong result loses the relayer its bond.

Three uses ship in one product:
- **Pay:** confidential QOR.
- **Mandate:** an AI agent that spends under a limit it cannot read.
- **Score:** a lender's model on features nobody sees; the lender learns only yes or no.

## How it's made

[Precompile call sites and tests](docs/AUDIT.md) cover each Solidity signature and key-status check. QCAI Stage 1 and Stage 2 require Dashboard sign-in.

- **Engine and contracts:**
  - tfhe-rs 1.8.2 engine, with deterministic FFT so watchtowers reproduce results byte for byte;
  - a 2-of-3 additive split of the LWE key, with smudged partial decryptions;
  - Solidity executor, settlement, committee, oracle and seal-key registry on QoreChain's EVM;
  - Node coprocessor, decryption nodes and watchtower, running in Docker.
- **Browser:** tfhe WASM to encrypt; QoreSeal and qorechain-pqc to open and verify.
- **Tests:**
  - 35 Foundry tests check real ML-DSA-87;
  - an end-to-end run covers Pay, Mandate, Score and a fraud proof;
  - our signatures were checked against diana's live precompile.
- **Credits:** built on the published Fhish core (MIT, Oct 2026), credited and pinned as a submodule.

## Nick's remaining steps

1. Register Nick and Manikanta on build.qorechain.io (GitHub + X + QoreX testnet address each).
2. Sign in to the faucet and send test QOR to the addresses `setup.mjs --network diana` prints; then the testnet
   deploy follows docs/DEPLOY.md.
3. Say yes to the public push (MIT repo).
4. Record the video from docs/FILM.md.
5. Put the qor1 addresses on the project page.
