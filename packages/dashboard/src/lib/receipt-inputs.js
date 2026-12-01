import { provenInputLabel, legacyInputLabel, pinnedInputScheme } from "../../../../deploy/web/payment/diana.mjs";
import { operandHandles } from "../../../node/src/shared.mjs";

export function inputPolicy(deployment, op) {
  if (deployment.inputProofScheme !== pinnedInputScheme) return legacyInputLabel;
  if (op && deployment.inputVerification && op.block < deployment.inputVerification.height) {
    return "input proof: predates the anchored compact-PKE policy; only the attestation is evidenced here";
  }
  return provenInputLabel;
}

// Walk the actual executor events. An old balance can depend on inputs from both policies.
export function receiptInputs(ops, handle, deployment) {
  const byHandle = new Map(ops.map(op => [op.result,op]));
  const pending = [handle], seen = new Set(), inputs = [];
  while (pending.length) {
    const next = pending.pop();
    if (seen.has(next)) continue;
    seen.add(next);
    const op = byHandle.get(next);
    if (!op) return null;
    if (op.op === "input") inputs.push({seq:op.seq,handle:op.result,proof:inputPolicy(deployment,op)});
    else pending.push(...operandHandles(op));
  }
  return inputs.sort((a,b) => a.seq-b.seq);
}
