import { expect, test as browserTest } from "@playwright/test";
import { qorexMockFixtures } from "@qorechain/qorex-synpress";
import { createPublicClient, http, parseAbi, parseEventLogs } from "viem";

const origin = "http://127.0.0.1:5197";
const test = qorexMockFixtures({
  profile: "planned",
  autoApprove: false,
  allowMainnet: true,
  evmRpc: origin + "/rpc",
});
const pub = createPublicClient({ transport: http(origin + "/rpc") });
const recipient = "0x00000000000000000000000000000000000000b0";
const events = parseAbi([
  "event ConfidentialTransfer(address indexed from,address indexed to,bytes32 fromBalance,bytes32 toBalance)",
]);

test("QoreX approves a wrap and an encrypted payment from its connected account", async ({ page, qorex }) => {
  await page.addInitScript(() => {
    window.ethereum = {
      request: () => {
        throw Error("Wrong wallet selected");
      },
    };
  });
  await page.goto("/#/pay");
  const connect = page.getByRole("button", { name: "Connect QoreX", exact: true });
  await connect.click();
  await qorex.waitForApproval();
  await qorex.rejectNext();
  await expect(page.getByRole("alert").filter({ hasText: /reject|refus/i })).toBeVisible();
  await connect.click();
  await qorex.waitForApproval();
  await qorex.approveNext();
  await expect(page.getByRole("button", { name: /Disconnect QoreX/ })).toBeVisible();
  const wrap = page.getByRole("button", { name: "Wrap", exact: true });
  await wrap.click();
  await qorex.waitForApproval();
  await qorex.approveNext();
  await expect(page.getByText(/included in block/)).toBeVisible({ timeout: 45000 });
  await page.getByLabel("Recipient").fill(recipient);
  await page.getByLabel("QOR to send").fill("0.25");
  await page.getByRole("button", { name: "Encrypt & send" }).click();
  await qorex.waitForApproval({ timeout: 60000 });
  await qorex.approveNext();
  await expect(page.getByText(/pqcVerify accepted · block/)).toBeVisible({ timeout: 60000 });
  const sent = (await qorex.requests()).filter((r) => r.method === "evm:eth_sendTransaction");
  expect(sent).toHaveLength(2);
  const receipt = await pub.getTransactionReceipt({ hash: sent[1].result });
  const [transfer] = parseEventLogs({ abi: events, logs: receipt.logs });
  expect(receipt.status).toBe("success");
  expect(receipt.from.toLowerCase()).toBe(qorex.addresses.evm.toLowerCase());
  expect(transfer.args.from.toLowerCase()).toBe(receipt.from.toLowerCase());
  expect(transfer.args.to.toLowerCase()).toBe(recipient.toLowerCase());
  expect(transfer.args.toBalance).not.toMatch(/^0x0+$/);
  // Follow this specific payment through the real evaluator and signed batch posting loop.
  let claim;
  await expect
    .poll(
      async () => {
        const response = await page.request.get("/relayer/handle/" + transfer.args.toBalance);
        claim = await response.json();
        return claim.batchId;
      },
      { timeout: 60000 },
    )
    .toEqual(expect.any(Number));
  const batch = await (await page.request.get("/relayer/batch/" + claim.batchId)).json();
  expect(batch.rdkDataHash).toMatch(/^0x[0-9a-f]{64}$/);
  expect(batch.leaves).toContainEqual({
    seq: claim.seq,
    result: transfer.args.toBalance,
    digest: claim.postedDigest,
  });
  expect((await pub.getTransactionReceipt({ hash: batch.tx })).status).toBe("success");
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await qorex.switchNetwork("qorechain-vladi");
  await expect(connect).toBeVisible();
  await connect.click();
  await expect(page.getByRole("alert").filter({ hasText: "Switch to the Diana testnet" })).toBeVisible();
});

browserTest("a different injected wallet cannot satisfy Connect QoreX", async ({ page }) => {
  await page.addInitScript(() => {
    window.ethereum = {
      request: () => {
        throw Error("Wrong wallet selected");
      },
    };
  });
  await page.goto("/#/pay");
  await page.getByRole("button", { name: "Connect QoreX", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Install the QoreX extension");
  await expect(page.getByRole("button", { name: "Encrypt & send" })).toHaveCount(0);
});
