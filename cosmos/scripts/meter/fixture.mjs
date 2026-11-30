// Build the three commitments produced by wrapping five QOR with the production evaluator.
import fs from "node:fs";
import { mldsa87 } from "@qorechain/pqc";
import { frame } from "../../../packages/node/src/cosmos.mjs";
import { ROOT } from "../../../packages/node/src/lib.mjs";
import { startEngines } from "../../../packages/node/test/production/engine-fixture.mjs";

const fleet = await startEngines();
try {
  const evalOp = async (request) => (await fleet.evaluator.request(request)).digest;
  const amount = await evalOp({ cmd: "trivial", ty: 5, value: "5000000" });
  const zero = await evalOp({ cmd: "trivial", ty: 5, value: "0" });
  const sum = await evalOp({ cmd: "op", op: "add", a: zero, b: amount });
  const digests = [amount, zero, sum];
  const { key_set_id: keySet } = JSON.parse(
    fs.readFileSync(ROOT + "/.data/local/keys/tfhe/key_set.json"),
  );
  const signer = mldsa87.keygen();
  const hex = (s) => Buffer.from(s, "hex");
  const b64 = (s) => Buffer.from(s).toString("base64");
  const body = frame(
    "fhish.native/batch/v1", "fhish-native-1", "settlement", "token",
    hex(keySet), hex("0000000000000001"), Buffer.concat(digests.map(hex)),
  );
  const members = Array.from({ length: 3 }, () => b64(mldsa87.keygen().publicKey));
  fs.writeFileSync(process.env.FIXTURE, JSON.stringify({
    settlement: { settlement: { signer: b64(signer.publicKey), key_set: keySet } },
    oracle: { oracle: { settlement: "settlement", members } },
    token: { token: { oracle: "oracle", denom: "uqor" } },
    batch: { post_batch: {
      source: "token", first: "1", digests,
      signature: b64(mldsa87.sign(signer.secretKey, body)),
    } },
  }));
} finally {
  await fleet.close();
}
