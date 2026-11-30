// MIT · Copyright (c) 2026 Nivesh Gajengi
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import fs from "node:fs";
import path from "node:path";
import { mldsa87 } from "@qorechain/pqc";
import { stack } from "../../packages/node/test/production/stack-fixture.mjs";
import { startEngines } from "../../packages/node/test/production/engine-fixture.mjs";
import { abi, ROOT } from "../../packages/node/src/lib.mjs";
import {
  encrypt,
  submitInput,
  userDecrypt,
} from "../../packages/node/src/client.mjs";
import { withdrawalMember } from "../committee.mjs";
import { cosmosAdapter } from "../../packages/node/src/cosmos.mjs";

const b64 = (bytes) => Buffer.from(bytes).toString("base64");

async function localWasm(t) {
  const exe = path.join(
    process.env.CARGO_TARGET_DIR ?? path.join(ROOT, "cosmos/target"),
    "debug/examples/multitest",
  );
  const child = spawn(exe, { stdio: ["pipe", "pipe", "inherit"] });
  const exited = once(child, "exit");
  t.after(async () => {
    child.stdin.end();
    await exited;
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const read = async () => {
    const { value, done } = await lines.next();
    if (done) throw new Error("cw-multi-test terminated");
    return JSON.parse(value);
  };
  const ready = await read();
  const call = async (request) => {
    child.stdin.write(JSON.stringify(request) + "\n");
    const response = await read();
    if (response.error) throw new Error(response.error);
    return response.ok;
  };
  // Queries can arrive concurrently from the adapter. Keep the stdin protocol ordered.
  let previous = Promise.resolve();
  const send = (request) => {
    const result = previous.then(() => call(request));
    previous = result.catch(() => {});
    return result;
  };
  return {
    ...ready,
    instantiate: (msg) => send({ instantiate: msg }),
    query: (contract, msg) => send({ query: { contract, msg } }),
    bank: (account) => send({ bank: { account } }),
    execute: (contract, msg, funds = [], sender = ready.alice) =>
      send({ execute: { sender, contract, msg, funds } }),
  };
}

async function evmPayment(t, list) {
  const s = await stack(t);
  const { alice, bob } = s.users;
  async function write(fn, args, value) {
    const hash = await alice.wallet.writeContract({
      address: s.dep.token,
      abi: abi("ConfidentialQOR"),
      functionName: fn,
      args,
      value,
      gas: 6000000n,
    });
    assert.equal(
      (await s.pub.waitForTransactionReceipt({ hash })).status,
      "success",
    );
    return hash;
  }
  const wrap = await write("wrap", [], 5000000n * 10n ** 12n);
  const input = await submitInput(s.relayer, {
    ty: 5,
    list,
    user: alice.account.address,
    app: s.dep.token,
  });
  const transfer = await write("confidentialTransfer", [
    bob.account.address,
    input.handle,
    input.proof,
  ]);
  await s.settled();
  const committeeKeyHashes = JSON.parse(
    fs.readFileSync(path.join(ROOT, ".data/local/keys/public.json")),
  ).nodes.map((n) => n.mldsaKeyHash);
  const balances = [];
  for (const user of [alice, bob]) {
    const handle = await s.read(s.dep.token, "ConfidentialQOR", "balanceOf", [
      user.account.address,
    ]);
    const answer = await userDecrypt({
      ...user,
      network: "local",
      dep: s.dep,
      handle,
      nodeUrls: s.nodeUrls,
      committeeKeyHashes,
    });
    balances.push(String(answer.value));
  }
  return { wrap, transfer, balances };
}

test(
  "one encrypted payment on Cosmos and EVM",
  { timeout: 360000 },
  async (t) => {
    const list = process.env.FHISH_NATIVE_LIST
      ? fs.readFileSync(process.env.FHISH_NATIVE_LIST, "utf8").trim()
      : encrypt("local", 5, 1500000);
    const keySet = JSON.parse(
      fs.readFileSync(path.join(ROOT, ".data/local/keys/tfhe/key_set.json")),
    ).key_set_id;
    let evm, native;
    await t.test(
      "Solidity execution and two sealed threshold deliveries",
      async (tx) => {
        evm = await evmPayment(tx, list);
        assert.deepEqual(evm.balances, ["3500000", "1500000"]);
      },
    );
    await t.test(
      "cw-multi-test payment, signed settlement and two-member withdrawal",
      async (tx) => {
        const chain = await localWasm(tx);
        const fleet = await startEngines();
        tx.after(() => fleet.close());
        const { alice, bob, chainId } = chain;
        const attester = mldsa87.keygen();
        const members = Array.from({ length: 3 }, () => mldsa87.keygen());
        const settlementInit = {
          settlement: { signer: b64(attester.publicKey), key_set: keySet },
        };
        const settlement = await chain.instantiate(settlementInit);
        const oracle = await chain.instantiate({
          oracle: { settlement, members: members.map((k) => b64(k.publicKey)) },
        });
        const source = await chain.instantiate({
          token: { oracle, denom: "uqor" },
        });
        const options = {
          chainId,
          source,
          settlement,
          keySet,
          attester,
          engine: fleet.evaluator,
        };
        let batch,
          badSignatureChecked = false;
        const relay = {
          query: chain.query,
          execute: async (contract, msg) => {
            if (!badSignatureChecked) {
              const bad = structuredClone(msg);
              const sig = Buffer.from(bad.post_batch.signature, "base64");
              sig[0] ^= 1;
              bad.post_batch.signature = b64(sig);
              await assert.rejects(chain.execute(contract, bad));
              assert.equal(await chain.query(settlement, { settled: { source } }), "0");
              const gap = structuredClone(msg);
              gap.post_batch.first = "2";
              await assert.rejects(chain.execute(contract, gap));
              badSignatureChecked = true;
            }
            batch = msg;
            return chain.execute(contract, msg);
          },
        };
        const adapter = cosmosAdapter({ ...options, chain: relay });
        await adapter.validate();
        const wrap = await chain.execute(source, { wrap: {} }, [
          { denom: "uqor", amount: "5000000" },
        ]);
        assert.ok(wrap.events.some((e) => e.type === "wasm-fhish.op"));
        const input = await adapter.attest(alice, list);
        const transfer = { transfer: { recipient: bob, input } };
        await assert.rejects(chain.execute(source, transfer, [], bob));
        await chain.execute(source, transfer);
        await assert.rejects(chain.execute(source, transfer));
        await adapter.flush();
        await assert.rejects(chain.execute(settlement, batch));
        const readBalance = async (account) => {
          const handle = await chain.query(source, { balance: { account } });
          const digest = await chain.query(settlement, {
            result: { source, handle },
          });
          return String(await fleet.open(digest));
        };
        const balances = await Promise.all([
          readBalance(alice),
          readBalance(bob),
        ]);
        assert.deepEqual(balances, ["3500000", "1500000"]);
        const high = await adapter.attest(alice, encrypt("local", 5, 5000001));
        await chain.execute(source, {
          transfer: { recipient: bob, input: high },
        });
        await adapter.flush();
        assert.deepEqual(
          await Promise.all([readBalance(alice), readBalance(bob)]),
          balances,
        );
        const withdrawal = await adapter.attest(
          bob,
          encrypt("local", 5, 1000000),
        );
        const burn = await chain.execute(
          source,
          { unwrap: { input: withdrawal } },
          [],
          bob,
        );
        const handle = burn.events
          .flatMap((e) => e.attributes)
          .find((a) => a.key === "withdrawal").value;
        await adapter.flush();
        const digest = await chain.query(settlement, {
          result: { source, handle },
        });
        const value = String(await fleet.open(digest, [1, 2]));
        const workers = await Promise.all(
          [1, 2].map(async (index) =>
            withdrawalMember({
              chain,
              chainId,
              source,
              oracle,
              settlement,
              keySet,
              index,
              keys: members[index],
              engine: await fleet.spawnEngine({
                lazy: true,
                shares: path.join(
                  ROOT,
                  `.data/local/keys/node${index}/shares.json`,
                ),
              }),
            }),
          ),
        );
        const vote1 = await workers[0].vote(handle, workers[1].partial);
        const vote2 = await workers[1].vote(handle, workers[0].partial);
        await assert.rejects(
          chain.execute(source, { payout: { handle, value } }),
        );
        await chain.execute(oracle, vote1);
        await assert.rejects(chain.execute(oracle, vote1));
        assert.equal(await chain.bank(bob), "0");
        await chain.execute(oracle, vote2);
        assert.equal(await chain.bank(bob), "1000000");
        await assert.rejects(chain.execute(oracle, vote1));
        assert.equal(await readBalance(bob), "500000");
        native = {
          balances,
          settled: await chain.query(settlement, { settled: { source } }),
          withdrawal: value,
          source,
          settlement,
          oracle,
        };
      },
    );
    assert.deepEqual(native?.balances, evm?.balances);
    const evidence = {
      runtime: { native: "cw-multi-test", evm: "local EthereumJS VM" },
      keySet,
      compactInputSha256: (await import("node:crypto"))
        .createHash("sha256")
        .update(Buffer.from(list.replace(/^0x/, ""), "hex"))
        .digest("hex"),
      evm,
      native,
    };
    if (process.env.FHISH_NATIVE_PROOF)
      fs.writeFileSync(
        process.env.FHISH_NATIVE_PROOF,
        JSON.stringify(evidence, null, 2) + "\n",
      );
    t.diagnostic(JSON.stringify(evidence));
  },
);
