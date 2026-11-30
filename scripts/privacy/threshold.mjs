// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import { combinePartials, mergePartials, SEAL_CHAIN } from "../../packages/node/src/shared.mjs";
import { flip, json, requireNode, viem } from "./common.mjs";
const seal = requireNode("@qorechain/qoreseal");

export async function thresholdEvidence(
  { network, pub, dep, nodeUrls, id, handle, user, sealKeys, expected, committeeKeyHashes },
) {
  const answers = [], signatures = [], single = [], pairs = [];
  for (const url of nodeUrls) {
    const res = await fetch(url + "/user-decrypt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: json({ id: String(id) }),
    });
    assert.ok(res.ok);
    const reply = await res.json(),
      envelope = seal.envelopeFromText(reply.envelope),
      parsed = seal.parseEnvelope(envelope);
    assert.equal(parsed.mode, "hybrid");
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].mlkemCiphertext.length, 1568);
    assert.equal(parsed.entries[0].x25519Ciphertext.length, 32);
    assert.equal(viem.keccak256(reply.mldsaPublicKey), committeeKeyHashes[reply.node]);
    const envelopeHash = viem.keccak256(envelope);
    const d = viem.keccak256(
      viem.encodeAbiParameters(viem.parseAbiParameters("string,uint256,address,uint256,bytes32"), [
        "FHISH_USERDEC_V1",
        BigInt(dep.chainId),
        dep.oracle,
        id,
        envelopeHash,
      ]),
    );
    const verify = (sig) =>
      pub.readContract({
        address: "0x0000000000000000000000000000000000000a01",
        abi: viem.parseAbi(["function pqcVerify(bytes,bytes,bytes) view returns (bool)"]),
        functionName: "pqcVerify",
        args: [reply.mldsaPublicKey, sig, d],
      });
    assert.equal(await verify(reply.signature), true);
    assert.equal(await verify(flip(reply.signature)), false);
    const answer = JSON.parse(
      new TextDecoder().decode(
        seal.open({
          chainId: SEAL_CHAIN[network],
          purpose: "fhish-user-decrypt",
          envelope,
          keys: sealKeys,
          aad: new TextEncoder().encode(id + "|" + handle + "|" + user.toLowerCase()),
        }),
      ),
    );
    assert.equal(answer.node, reply.node);
    assert.equal(answer.handle, handle);
    assert.equal(answer.requestId, String(id));
    answers.push(answer);
    signatures.push({
      node: reply.node,
      envelopeHash,
      scheme: parsed.mode,
      kemBytes: 1568,
      pqcVerify: true,
      changedSignature: false,
    });
    const kept = Object.keys(answer.partials);
    assert.deepEqual(kept.map(Number), [0, 1, 2].filter((i) => i !== answer.node));
    assert.throws(() => mergePartials([answer]), /two distinct nodes/);
    for (const ids of [...kept.map((k) => [k]), kept]) {
      const parts = Object.fromEntries(
        [0, 1, 2].map((j) => [
          j,
          ids.includes(String(j)) ? answer.partials[j] : answer.bodies.map(() => "0"),
        ]),
      );
      single.push({
        node: answer.node,
        kept: ids,
        zeroFilledMissingMatched: combinePartials(answer, parts) === expected,
      });
    }
  }
  for (let i = 0; i < answers.length; i++) {
    for (let j = i + 1; j < answers.length; j++) {
      assert.equal(answers[i].digest, answers[j].digest);
      assert.deepEqual(answers[i].bodies, answers[j].bodies);
      const value = combinePartials(answers[i], mergePartials([answers[i], answers[j]]));
      assert.equal(value, expected);
      pairs.push([answers[i].node, answers[j].node]);
    }
  }
  return { signatures, single, successfulPairs: pairs };
}
