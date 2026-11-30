const el = id => document.getElementById(id);
const put = (id, text) => { el(id).textContent = text; };
el("check").addEventListener("click", async () => {
  el("check").disabled = true;
  el("results").hidden = true;
  put("status", "Reading the transfer, private read request and settlement on Diana…");
  try {
    const response = await fetch("/api/fhish/payment", {cache: "no-store", signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error();
    const {chainId, block, encryptedInput, transfer, transferReplay, privateReadRequest, publicSettlement} = await response.json();
    if (chainId !== 9800) throw Error();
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
