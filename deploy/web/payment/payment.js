import { payment } from "./diana.mjs";

async function checkReceipts() {
  const response = await fetch("./transaction.json", { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error("Payment descriptor unavailable");
  const { deployment, pay } = await response.json();
  return payment(deployment, pay);
}
const el = id => document.getElementById(id);
const put = (id, text) => { el(id).textContent = text; };
el("check").addEventListener("click", async () => {
  el("check").disabled = true;
  el("results").hidden = true;
  put("status", "Reading the transfer, private read request and settlement on Diana…");
  try {
    const {chainId, block, encryptedInput, transfer, transferReplay, privateReadRequest, publicSettlement} = await checkReceipts();
    if (chainId !== 9800) throw Error();
    put("input-proof", encryptedInput.inputProof);
    el("settlement-inputs").replaceChildren(...publicSettlement.inputs.map(input => {
      const item = document.createElement("li");
      item.textContent = "Input #" + input.seq + " · " + input.inputProof;
      return item;
    }));
    put("seq", encryptedInput.sequence);
    put("digest", encryptedInput.digest);
    put("replay", transferReplay.state === "accepted" ? "Signed input accepted at block " + transferReplay.atBlock.toLocaleString() : "Historical execution unavailable");
    put("recipient", transfer.recipient);
    put("transfer", transfer.block.toLocaleString());
    put("handle", privateReadRequest.handle);
    put("request", privateReadRequest.block.toLocaleString());
    put("amount", (Number(publicSettlement.amountBaseUnits) / 1000000).toLocaleString() + " QOR");
    put("signers", [0, 1, 2].filter(i => Number(publicSettlement.signerBitmap) & (1 << i)).map(i => "Node " + i).join(" and "));
    put("receipt", publicSettlement.receiptHash);
    put("status", "Receipts verified on Diana at block " + block.toLocaleString() + ".");
    el("results").hidden = false;
  } catch {
    put("status", "Diana receipts are unavailable. Try again to read them from the chain.");
  } finally {
    el("check").disabled = false;
  }
});
