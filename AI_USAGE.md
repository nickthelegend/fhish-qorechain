# How AI was used to build Fhish on QoreChain

Fhish on QoreChain was built in two days by one human (Nick) directing **Claude Code** (Anthropic, Claude Opus 5.5),
run as a coding agent on his laptop. This file says what the agent did, how it was steered and checked, and what the
humans did.

## The workflow

1. **Research.** A planning session read the fest pages, the QoreChain docs and the 274 submitted projects, and
   proposed five ideas with projected scores (research/qorechain/IDEAS.md in Nick's workspace). Nick chose Fhish on
   QoreChain, and later told it to build on his published Fhish core and to fold in Mandate and Score.
2. **Build agent.** A second Claude Code session got a written brief and built the repo commit by commit. It:
   - read the tfhe-rs 1.8.2 source to find the raw LWE internals it needed;
   - checked QoreChain facts against the live testnet before relying on them: pqcVerify accepting our signatures, and
     which EVM opcodes diana supports;
   - wrote the engine, contracts, services, dashboard and docs;
   - ran every test it reports.
3. **Guardrails it worked under** (Nick's standing rules):
   - no mocks and no fake success; a missing key is reported as "Setup required";
   - never print secrets; secrets live in gitignored files with mode 600;
   - no push and no public repo without Nick's own yes;
   - one heavy job at a time under a memory watchdog on an 16 GB laptop;
   - commit after each step.
4. **Checking.** Every claim in the README is backed by a test or a recorded run (TESTING.md, docs/proof). Where the
   agent couldn't test something (the live testnet deploy, the EVM window flow) it says so.

## What the agent generated

All code in `packages/`:
- the Rust engine;
- the Solidity contracts and their 35 tests;
- the coprocessor, decryption nodes, watchtower, key ceremony and e2e;
- the devchain;
- the dashboard;
- the MCP server.

Also the Docker setup and every document here.

## Where testing by the agent changed the design

These are real course corrections, each visible in the commit history:
- **Non-deterministic ciphertexts.** The first end-to-end run showed two engine processes producing different bytes
  for the same operation. The agent traced it to tfhe-fft choosing its FFT algorithm by timing, forced one algorithm
  with a tfhe-rs feature, and added a cross-process determinism test. Without that, the watchtower would have
  challenged honest results.
- **A boolean-noise false positive.** The committee first ruled any differing ebool result as fraud. The fix adds FHE
  eq for ebools, so a noise-only difference is never punished.
- **Data availability.** Batch leaves first lived only in the coprocessor's API, so a coprocessor could withhold
  them. They moved on chain as calldata, with the root computed by the contract.
- **Two build problems on this laptop:**
  - The memory watchdog stopped the tfhe-rs compile three times. The agent changed build settings rather than the
    watchdog.
  - The Docker VM ran out of memory. The agent added temporary swap inside the VM and removed it afterwards.

## What the humans did

- **Nick:**
  - designed and published the Fhish core this extends (MIT, Oct 2026), including its API, the coprocessor/KMS
    split, browser encryption and the deep-sea interface;
  - chose the idea, the category and the scope;
  - set the rules above;
  - registers the team, funds the testnet accounts, records the film and decides on publishing.
- **Manikanta:** team member (Protocol Builders needs two to four). Registration and testing.
- **Human review:** before the public push, Nick reviews the diff (`git log`) and the README claims against
  TESTING.md.

## Prompts, in short

The build brief asked for:
- a post-quantum FHE coprocessor on QoreChain;
- each of the six Protocol Builders requirements, shown in the README;
- tfhe-rs, ML-DSA-87 through pqcVerify, ML-KEM-1024 through QoreSeal;
- a k-of-n decryption oracle;
- a watchtower;
- an MCP server, a dashboard, and null-402-style docs.

A follow-up asked to build on the published Fhish core as a credited submodule, run the relayer in Docker, encrypt in
the browser, and fold in Mandate and Score.

For the presentation pass, Codex rebuilt the dashboard and judge guide, derived the batch fingerprint from the on-chain root and captured the live Docker product with Playwright. The submitted cover uses browser pixels from that run.

The dashboard uses original ImageGen renders for the protocol objects, logo and app icon. The prompt set and selected candidates are documented in [ART.md](docs/ART.md). Batch fingerprints continue to be drawn from on-chain roots.
