// MIT · Copyright (c) 2026 Nivesh Gajengi
import { mldsa87 } from "@qorechain/pqc";
import { mergePartials } from "../packages/node/src/shared.mjs";
import { frame, revealMessage } from "../packages/node/src/cosmos.mjs";

// Call these methods from a member's authenticated peer transport. The configured source
// is the particular immutable token instance the member has agreed to service.
export function withdrawalMember({
  chain,
  chainId,
  source,
  oracle,
  settlement,
  keySet,
  index,
  keys,
  engine,
}) {
  async function pending(handle) {
    const [token, config, destination, receipt, digest] = await Promise.all([
      chain.query(source, { token_config: {} }),
      chain.query(oracle, { oracle_config: {} }),
      chain.query(source, { withdrawal: { handle } }),
      chain.query(oracle, { receipt: { source, handle } }),
      chain.query(settlement, { result: { source, handle } }),
    ]);
    if (
      !destination ||
      receipt.paid !== null ||
      token.oracle !== oracle ||
      token.settlement !== settlement ||
      config.settlement !== settlement ||
      token.key_set !== keySet ||
      config.key_set !== keySet ||
      config.members[index] !== Buffer.from(keys.publicKey).toString("base64")
    )
      throw new Error("No matching pending withdrawal");
    return { digest, members: config.members };
  }
  function partialBody(handle, digest, node, parts) {
    const fields = [
      chainId,
      oracle,
      source,
      keySet,
      handle,
      digest,
      String(node),
    ];
    for (const j of [0, 1, 2].filter((j) => j !== node))
      fields.push(String(j), ...parts[j]);
    return frame("fhish.native/partial/v1", ...fields);
  }
  async function partial(handle) {
    const { digest } = await pending(handle);
    const response = await engine.request({ cmd: "partial", digest });
    if (response.node !== index || response.key_set_id !== keySet)
      throw new Error("Wrong TFHE shares");
    const partials = Object.fromEntries(
      response.partials.map((p) => [p.share, p.values]),
    );
    const signed = mldsa87.sign(
      keys.secretKey,
      partialBody(handle, digest, index, partials),
    );
    return {
      node: index,
      digest,
      partials,
      signature: Buffer.from(signed).toString("base64"),
    };
  }
  async function vote(handle, peerPartial) {
    const { digest, members } = await pending(handle);
    const own = await partial(handle);
    const peer = await peerPartial(handle);
    if (
      ![0, 1, 2].includes(peer.node) ||
      peer.node === index ||
      peer.digest !== digest ||
      !mldsa87.verify(
        Buffer.from(members[peer.node], "base64"),
        partialBody(handle, digest, peer.node, peer.partials),
        Buffer.from(peer.signature, "base64"),
      )
    ) {
      throw new Error("Invalid committee partial");
    }
    const shares = mergePartials([own, peer]);
    const { value } = await engine.request({
      cmd: "combine",
      digest,
      partials: shares,
    });
    const signed = mldsa87.sign(
      keys.secretKey,
      revealMessage({ chainId, oracle, source, keySet, handle, digest, value }),
    );
    return {
      vote: {
        source,
        handle,
        value,
        member: index,
        signature: Buffer.from(signed).toString("base64"),
      },
    };
  }
  return { partial, vote };
}
