import { historicalBob } from "./common.mjs";
// MIT · Copyright (c) 2026 Nivesh Gajengi
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { abi, clients, readSecret } from "../../packages/node/src/lib.mjs";
import { openDelivery } from "../../packages/node/src/client.mjs";
import { read, requireNode, viem } from "./common.mjs";
import { scanner } from "./scan.mjs";

// Recover an already authorized test request against the operator's running Diana services.
export async function currentService(reference, onOpened) {
  const gateway = process.env.FHISH_PRIVACY_DIANA_RELAYER ?? "http://127.0.0.1:8820";
  const nodes = (process.env.FHISH_PRIVACY_DIANA_NODES ??
    "http://127.0.0.1:8821,http://127.0.0.1:8822,http://127.0.0.1:8823").split(",");
  const dep = read("deployments/diana.json"), { pub } = clients("diana"), s = scanner();
  const health = await fetch(gateway + "/status", { signal: AbortSignal.timeout(3000) }).then((r) =>
    r.json()
  );
  assert.equal(health.network, "diana");
  assert.equal(health.executor.toLowerCase(), dep.executor.toLowerCase());
  const prior = reference ?? historicalBob(read("docs/proof/diana-e2e.json").steps.find((x) => x.step === "Pay").bob);
  const receipt = await pub.getTransactionReceipt({ hash: prior.tx });
  const metadata = read(".data/diana/keys/public.json"), seal = requireNode("@qorechain/qoreseal");
  const keys = seal.sealKeysFromSeed(
    viem.hexToBytes("0x" + readSecret(".data/diana/keys/accounts/user_bob.kem.seed")),
  );
  const original = globalThis.fetch;
  let sealed = 0;
  try {
    globalThis.fetch = async (url, init) => {
      const response = await original(url, init);
      if (nodes.some((u) => String(url) === u + "/user-decrypt")) {
        const body = await response.clone().text();
        s.scan("active KMS request", "/user-decrypt", init.body);
        s.scan("active KMS response", "/user-decrypt", body);
        if (response.ok) {
          const p = seal.parseEnvelope(seal.envelopeFromText(JSON.parse(body).envelope));
          assert.equal(p.mode, "hybrid");
          assert.equal(p.entries[0].mlkemCiphertext.length, 1568);
          assert.equal(p.entries[0].x25519Ciphertext.length, 32);
          sealed++;
        }
      }
      return response;
    };
    const delivery = await openDelivery({
      network: "diana",
      pub,
      wallet: { account: { address: dep.roles.bob } },
      dep,
      handle: prior.handle,
      sealKeys: keys,
      nodeUrls: nodes,
      committeeKeyHashes: metadata.nodes.map((n) => n.mldsaKeyHash),
      receipt,
    });
    assert.equal(delivery.digest, prior.digest);
    if (prior.value !== undefined) assert.equal(String(delivery.value), prior.value);
    onOpened?.(String(delivery.value));
    const block = await pub.getBlockNumber();
    const oracle = { address: dep.oracle, abi: abi("FhishDecryptionOracle"), blockNumber: block };
    const bitmap = await pub.readContract({
      ...oracle,
      functionName: "deliverySigners",
      args: [delivery.requestId],
    });
    if (bitmap === 0n) {
      await pub.simulateContract({
        ...oracle,
        functionName: "confirmDelivery",
        args: [delivery.requestId, delivery.envelopes],
      });
      const modified = delivery.envelopes.map((e, i) => i ? e : { ...e, envelopeHash: viem.zeroHash });
      await assert.rejects(
        pub.simulateContract({
          ...oracle,
          functionName: "confirmDelivery",
          args: [delivery.requestId, modified],
        }),
        /bad envelope signature|revert/i,
      );
    }
    return {
      measuredAt: new Date().toISOString(),
      block: Number(block),
      executor: health.executor,
      requestTx: prior.tx,
      request: String(delivery.requestId),
      verifiedNodes: delivery.nodes,
      ciphertextDigest: delivery.digest,
      recipientMatchesKnownValue: prior.value === undefined ? null : true,
      hybridEnvelopes: sealed,
      minedConfirmationBitmap: String(bitmap),
      confirmDeliverySimulation: bitmap === 0n
        ? "valid accepted; altered envelope hash rejected"
        : "already confirmed",
      scan: s.result(),
    };
  } finally {
    globalThis.fetch = original;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const measurement = await currentService();
  fs.writeFileSync(process.argv[2], JSON.stringify(measurement));
  console.log("Verified active Diana KMS request", measurement.request, measurement.verifiedNodes);
}
