// Diana uses an EVM signer plus an ML-DSA key for its native authorization window.
import assert from "node:assert/strict";
import { identity, rest, fetchEvmWindow, openEvmWindowMsg, nativeTx } from "../../../deploy/demo/chain.mjs";

export function watcherIdentity(secret) {
  if (!/^[0-9a-f]{128}$/.test(secret ?? "")) throw Error("Dedicated Diana watcher secret missing or malformed");
  return identity("0x" + secret.slice(0,64), Buffer.from(secret.slice(64), "hex"));
}

export async function authorizeChallenge(actor, settlement) {
  const target = settlement.toLowerCase();
  const ready = w => w.live && w.remainingBlocks > 5n && w.remainingTxs > 0n && w.remainingValue >= 600000n &&
    w.allowedTargets.length === 1 && w.allowedTargets[0].toLowerCase() === target;
  const inspect = () => fetchEvmWindow({rest, address:actor.cosmos});
  if (ready(await inspect())) return;
  const tx = await nativeTx(actor, [openEvmWindowMsg({sender:actor.cosmos, blocks:17280, maxTxs:1,
    maxValue:650000, allowedTargets:[target]})], {maxFee:50000});
  assert.ok(ready(await inspect()), "Watcher window failed readback");
  return tx;
}
