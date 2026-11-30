import { apiSections } from "./reference.js";
import tallySource from "../../../contracts/src/examples/SecretTally.sol?raw";
import threatFile from "../../../../docs/THREAT_MODEL.md?url";
import deployFile from "../../../../docs/DEPLOY.md?url";
import proofFile from "../../../../docs/proof/docker-e2e.json?url";

const code = (lang, text) => ({ lang, code: text });
const link = (label, href) => ({ label, href });
const section = (heading, ...blocks) => ({ heading, blocks });
const page = (id, group, title, intro, art, sections) => ({ id, group, title, intro, art, sections });

export const pages = [
  page("overview", "Start here", "Developer overview", "Build a Solidity app that can use a secret without asking its owner to reveal it.", "fish", [
    section("What the chain sees", "An encrypted balance is a public handle pointing to a ciphertext. Your contract can add to that balance, compare it with a payment, or choose an outcome. The executor records the instructions and their order. The inputs and intermediate values stay encrypted."),
    section("Where the work happens", "The client encrypts with the network public key. The coprocessor evaluates the contract’s operations with TFHE and signs a batch of results. A watchtower can replay that work. Two committee nodes are needed to open a final result.", link("Follow your first encrypted payment", "#quickstart")),
    section("Choose what to reveal", "Pay grants the owner access to an encrypted balance. Score publishes an approval bit and grants the applicant access to their score. Secret Tally collects encrypted ballots and publishes a single count when the poll closes.", link("Build Secret Tally", "#secret-tally")),
    section("Networks and evidence", "The reproducible Docker demo uses the local devchain (98000). On Diana (9800), the executor deployed at block 11,050,411 and Secret Tally at block 11,050,463. The Docker run records the private payment, settled withdrawal and watchtower challenge.", link("Inspect the recorded Docker run", proofFile)),
  ]),
  page("quickstart", "Start here", "Your first payment", "Encrypt an amount, compute two balances and open yours in about five minutes on a running local stack.", "coin", [
    section("Prepare a fresh local stack", "Allow extra time for cold builds. From the repository root, use Node 22+, pnpm, Rust, Foundry and Docker. The startup script resets the local demo chain and service volumes. Use a disposable local checkout. Leave the preview running in its own terminal.", code("Shell", `pnpm install
(cd packages/engine && cargo build --release --locked)
scripts/docker-up.sh
pnpm --filter @fhish/dashboard build
pnpm --filter @fhish/dashboard preview`), link("Open Pay", "/#/pay")),
    section("Fund an encrypted balance", "Choose Alice on a fresh deployment. Under Wrap QOR, enter 2 and press Wrap. The deposit amount is public. The contract credits 2,000,000 base units to Alice’s encrypted cQOR balance."),
    section("Encrypt and compute", "Choose Bob as recipient, enter 0.5 and press Encrypt & send. TFHE WASM encrypts 500,000 base units in the tab. The relayer attests the input. The contract compares it with the encrypted balance and selects the amount it can move. A mined transaction shows its block and gas."),
    section("Open the result", "Wait for the batch to post. The local chain mines on demand, so use Advance challenge window when it appears. As Alice, press Reveal to me. The browser registers her seal key if needed, verifies the node signatures and combines the shares. On this fresh example Alice sees 1.5 QOR. Switch to Bob and reveal his 0.5 QOR."),
    section("Check it independently", "Open Verify, choose a result from a final batch, then select Verify. A true return checks the digest’s membership and finality. Stop your local services when finished.", link("Inspect a result", "/#/verify"), code("Shell", "scripts/docker-up.sh down")),
  ]),
  page("fhe", "Reference", "FHE.sol reference", "Types, signatures and call-site examples for every function in the Solidity library.", "sphere", [
    section("The four handle types", "euint64 wraps a bytes32 handle to an unsigned encrypted integer. ebool wraps a bytes32 handle to a boolean. externalEuint64 and externalEbool wrap input handles from the gateway, before the app imports them using the matching proof. The type tags are 5 for uint64 and 0 for bool.",
      code("Solidity", `import {FHE, euint64, ebool, externalEuint64, externalEbool} from "../FHE.sol";

function readInputs(externalEuint64 amountIn, bytes calldata p,
                    externalEbool choiceIn, bytes calldata q) internal {
    euint64 amount = FHE.fromExternal(amountIn, p);
    ebool choice = FHE.fromExternal(choiceIn, q);
    FHE.allow(FHE.select(choice, amount, FHE.asEuint64(0)), msg.sender);
}`)),
    section("Calling convention", "Examples are statements inside an app contract. Import FhishExecutor when naming that type. Inherit FhishApp and pass the deployed executor and oracle to its base constructor. Operations enqueue work and return handles immediately. Only authorized handles can be operands. Each newly produced result has its own permissions."),
    ...apiSections,
  ]),
  page("relayer", "Protocol", "Coprocessor and relayer", "Follow an attested input from a browser to the worker that evaluates it.", "box", [
    section("Input gateway", "GET /keys/public returns the compact TFHE public key. POST /input accepts a type tag, a serialized compact ciphertext list, the user and the destination app. The gateway expands the list, checks its type, hashes the ciphertext and signs the binding with ML-DSA-87. Submit the returned handle and proof in the app transaction."),
    section("Evaluation and storage", "The executor emits FheOp events. The relayer resolves operand handles to ciphertexts, evaluates each instruction in sequence using the public server key, and stores the output by digest. GET /ops lists recent work, /batch/{id} exposes a posted batch, and /ct/{digest} returns the corresponding ciphertext."),
    section("Inspect Docker services", "The devchain listens on 8645, the coprocessor on 8701 and the three nodes on 8710–8712. Each node has its own volume. The coprocessor only needs the evaluation material, input gateway signing key and funded batch account. A private reveal needs two reachable nodes.", code("Shell", `docker compose -p fhish-qore ps
curl -fsS http://127.0.0.1:8701/status
curl -fsS http://127.0.0.1:8710/status`)),
  ]),
  page("settlement", "Protocol", "Batches and settlement", "A signed range of operations gives a result a public, independently checkable commitment.", "seal", [
    section("What a batch commits to", "The bonded coprocessor submits consecutive results beginning at nextSeq. Each leaf double-hashes the ABI encoding of the sequence number, result handle and ciphertext digest. The contract checks which operation produced the handle, sorts sibling hashes, promotes an odd node, and recomputes the Merkle root."),
    section("Signature and finality", "The ML-DSA-87 signature binds the chain, settlement contract, batch ID, sequence range, operation accumulator and results root. BatchLeaves exposes the claimed handles and digests. A pending batch becomes final once its finalAt block arrives with no active challenge."),
    section("Verify a receipt", "verifyResult checks finality, range, producer and inclusion. For public decryption the oracle also checks signatures from two distinct committee members over the request-bound result. Its receipt contains the ciphertext digest, value, batch, signer bitmap and receipt hash. An app’s onlyOracle callback can now release funds or record an outcome.", code("Solidity", "bool valid = settlement.verifyResult(batchId, seq, handle, digest, proof);"), link("Inspect batches and receipts", "/#/verify")),
  ]),
  page("watchtower", "Protocol", "Watchtower and challenges", "Replay a signed result using public evaluation material and compare it with the posted digest.", "tower", [
    section("Run a read-only scan", "Use the same engine build and CPU family as the relayer. Give the watcher access to the network server key, contract deployment and RPC. A scan prints mismatches and exits with status 3 if it finds any.", code("Shell", "node packages/node/bin/fhish-watch.mjs scan --network local")),
    section("Challenge before finality", "A funded watcher can submit the exact challenge bond, the disputed sequence and an inclusion proof before finalAt. The batch enters Challenged. The committee independently recomputes the operation. For differing uint64 ciphertexts it compares values under encryption and opens one equality bit. Different builds can produce different noise bytes for the same value."),
    section("Read the ruling", "A two-signature fraud verdict invalidates the batch and later batches, rewinds nextSeq and pays both bonds to the challenger. Rejection returns the batch to Pending and pays the challenge bond to the coprocessor. Inspect the recorded fraud ruling and subsequent clean replay in the Docker evidence.", link("Read the run", proofFile)),
  ]),
  page("decryption", "Protocol", "Threshold decryption", "Two distinct nodes help recover a value. Your app chooses whether the answer is private or public.", "shards", [
    section("Three shares across three nodes", "Setup splits the TFHE secret into three additive shares. Each node holds a different pair. Any two nodes cover all three shares, and one node lacks a share. Nodes compute partial decryptions with smudging noise. The recipient combines each distinct share once."),
    section("Deliver a result with QoreSeal", "Grant the recipient permission on the result. Register their ML-KEM-1024 and X25519 public keys with an ML-DSA-87 binding. After finality, requestUserDecryption checks the handle ACL. Each node seals its partials to that recipient and signs the envelope. The client verifies committee identity and signature, opens each envelope with request, handle and recipient as associated data, checks that the ciphertext bodies agree, then combines locally."),
    section("Authorize one private delivery", "A contract with handle access can call requestUserDecryptionFor(handle, reader) for a reader with a registered seal key. The oracle commits to the handle, reader and KEM key hash. Once two distinct nodes have signed envelopes for the request, confirmDelivery can record their signer bitmap on chain. This receipt proves the nodes signed the envelopes. The private value stays with the recipient."),
    section("Publish an outcome", "Make only the intended final handle publicly decryptable and request a callback. Two nodes sign the plaintext and digest. The oracle checks the batch proof and quorum before invoking the callback. Anyone can then see that value.", link("Read the settlement checks", "#settlement")),
  ]),
  page("qorechain", "Integration", "QoreChain integration", "Use the Diana EVM lane for Solidity and the native lane for post-quantum authorization.", "shield", [
    section("Chain and window", "Diana uses EVM chain ID 9800 and RPC https://evm-testnet.qore.host. Each sender registers an ML-DSA-87 key with proof of possession and opens a hybrid-signed EVM window on the native lane. The window budgets blocks, transactions and value. Contract creation needs an unscoped window. Scope subsequent windows to the contracts each role calls.", link("QoreChain EVM window reference", "https://docs.qorechain.io/developer-guide/evm-window-reference/")),
    section("Two precompiles", "At 0x0A01, pqcVerify checks a 2,592-byte public key, a 4,627-byte signature and a raw message. Fhish signs domain-separated 32-byte digests. At 0x0A02, pqcKeyStatus returns registration, algorithm ID, public key and possessionProven. SealKeyRegistry checks the account’s proven key when configured for Diana. Fhish rejects missing or malformed precompile output.", link("Official EVM precompile reference", "https://docs.qorechain.io/developer-guide/evm-precompiles/")),
    section("Deployment status", "The project accounts have received test QOR and registered their keys. Diana receipts confirm deployment of the executor and Secret Tally. You can repeat the live signature check without a funded wallet. Local chain 98000 reproduces the two precompiles and has no native authorization lane.", code("Shell", "FHISH_LIVE=1 node --test packages/devchain/test/*.test.mjs"), link("Inspect the Diana Secret Tally deployment", "https://explore.qore.network/tx/0x74cda9162d3ddc8575bc2a4b0bc70a8d695e12dc9cb7e797e3184eb446559ff3"), link("Download role allocations and deployment commands", deployFile)),
  ]),
  page("sdk", "Integration", "SDK and MCP", "Use the client module to submit encrypted inputs, or give an assistant read-only access to a deployment.", "envelope", [
    section("Prepare an SDK input", "Run this as an ES module inside packages/node with node-tfhe installed. Supply the connected wallet address and deployed app address. For browser use, the dashboard initializes the tfhe WASM module and submits the same wire format.", code("JavaScript", `import * as wasm from "node-tfhe";
import { fetchPublicKey, encryptWasm, submitInput } from "./src/client.mjs";

const relayer = "http://127.0.0.1:8701";
const pk = await fetchPublicKey(relayer);
const list = await encryptWasm(wasm, pk, 5, 500000n);
const { handle, proof } = await submitInput(relayer, { ty: 5, list, user, app });`)),
    section("Send and reveal", "For cQOR pass [recipient, handle, proof] to confidentialTransfer using the same wallet and app as the attestation. registerSealKey binds a recipient seal key to the account. userDecrypt takes the deployment, wallet, seal keys, node URLs and pinned committee key hashes, and returns the value, digest, node indices, request transaction and envelope signatures. Use openDelivery with a mined request receipt to collect replies for an app-authorized read."),
    section("Start the stdio MCP server", "Configure an MCP client to launch the following process in the repository root. The deployment manifest, contract ABIs and RPC must be available. The server needs no wallet. The scan also needs the engine and public evaluation material.", code("Shell", "FHISH_NETWORK=local node packages/mcp/src/server.mjs")),
    section("Available tools", "fhish_status reads contracts, bond and finality window. fhish_ops takes a limit of 1–200. fhish_batches lists ranges, roots and status. fhish_verify_handle takes a 32-byte hex handle and checks its proof. fhish_receipts lists public settlements and signers. fhish_challenges reads rulings. fhish_watchtower_scan replays the operations without submitting a challenge."),
  ]),
  page("secret-tally", "Build an app", "Build Secret Tally", "Collect a private yes or no from each address and publish one total after voting closes.", "ballot", [
    section("Define the disclosure", "A boolean ballot bounds each contribution to zero or one. The contract alone can use the running total. The closing block fixes the last eligible vote. Participation and timing are public. One address gets one vote, so a real election needs an eligibility policy. A very small electorate can also disclose individual choices through the final count."),
    section("Compile the example", "The following source is included at packages/contracts/src/examples/SecretTally.sol. Deploy it yourself with the executor, oracle and a future closing block from your network. The local quickstart installs Pay, Mandate and Score. The Diana deployment also includes a Secret Tally instance.", code("Shell", "(cd packages/contracts && forge build src/examples/SecretTally.sol)"), code("Solidity", tallySource.trim())),
    section("Deploy to your local chain", "In a Node module under packages/node, use your connected viem public client and funded wallet. Load the executor and oracle from that chain’s deployment manifest. This poll stays open for 100 blocks. Use the returned address as the input’s app and the built contract ABI when voting.", code("JavaScript", `import { artifact, loadDeployment } from "./src/lib.mjs";
const dep = loadDeployment("local");
const { abi: tallyAbi, bytecode } = artifact("SecretTally");
const closesAt = (await pub.getBlockNumber()) + 100n;
const deployment = await wallet.deployContract({
  abi: tallyAbi, bytecode, args: [dep.executor, dep.oracle, closesAt]
});
const receipt = await pub.waitForTransactionReceipt({ hash: deployment });
if (receipt.status !== "success") throw new Error("Deployment reverted");
const app = receipt.contractAddress;`)),
    section("Cast a ballot", "From the SDK example, use the voter address as user and the deployed SecretTally address as app. Encrypt a boolean with type 0. Call vote from that same voter before closesAt. voted(address) records participation. The running total is a fresh encrypted handle after each addition.", code("JavaScript", `const list = await encryptWasm(wasm, pk, 0, true);
const { handle, proof } = await submitInput(relayer, { ty: 0, list, user, app });
const hash = await wallet.writeContract({
  address: app, abi: tallyAbi, functionName: "vote", args: [handle, proof]
});
await pub.waitForTransactionReceipt({ hash });`)),
    section("Open the final count", "At or after closesAt any account can call close once. Watch the oracle request, then wait for a final batch and two signatures. Read settled() before yesVotes() to distinguish a pending result from a settled zero. Compare the value and signer bitmap in Verify with the callback result.", link("Read about threshold delivery", "#decryption")),
  ]),
  page("threat-model", "Trust", "Threat model", "Know who can learn a value, who can halt the system and what a settlement actually proves.", "shield", [
    section("Confidentiality", "The dealer sees the full TFHE secret at setup. Two colluding committee nodes can reconstruct it. The demo runs three keys under one operator. The implementation lacks a lattice proof of plaintext knowledge for inputs, and the chosen partial-decryption smudging parameters have no formal proof here."),
    section("Correctness and availability", "Correctness depends on a watcher checking before the challenge window expires and an honest quorum ruling. A Merkle proof establishes what was committed. Missing inputs can stop evaluation. Losing the coprocessor or a quorum delays openings. FFT noise can differ across builds, especially for boolean results."),
    section("Visible metadata", "Addresses, contract calls, operation order, handles, batch ranges and public callbacks are observable. Wraps and withdrawals reveal public amounts. Large PQ signatures increase gas and calldata. The local demonstration exercises a single-machine deployment.", link("Download the full model with 15 threats and eight limits", threatFile)),
  ]),
  page("faq", "Trust", "Common questions", "Answers for integrating a first app and diagnosing a local deployment.", "sphere", [
    section("Why is Reveal to me disabled?", "Confirm the handle has been produced, its batch is final and two nodes are reachable. On the local devchain, advance the challenge window in the dashboard. Check account permissions and seal-key registration if the request is rejected."),
    section("What does Setup required mean?", "The dashboard needs a deployment manifest during the build and a reachable chain at runtime. Start the local stack, build again and restart preview. Compare the network banner with your intended chain. The documentation works with the stack stopped."),
    section("Why did a payment succeed without moving funds?", "The contract selects zero when the encrypted amount exceeds the encrypted balance. The receipt shows a mined transaction either way. An authorized account can decrypt its resulting balance."),
    section("Can a contract branch on a secret?", "Solidity conditionals take a public bool. Use FHE.le or FHE.eq to produce an ebool, then FHE.select to choose a value. Request public decryption only for an output intended to be disclosed.", link("See the FHE.sol examples", "#fhe")),
  ]),
];
