import evidence from "../../../deploy/demo/proof/latency-diana.json";

const run = evidence.measurement;
const time = iso => iso.slice(11,23);
const seconds = ms => (ms/1000).toFixed(3) + " s";

export default function PaymentTimeline() {
  return <div>
    <h3>No-wallet payment · Batch {run.batch.id}</h3>
    <p>On {run.clickedAt.slice(0,10)} a signed-out browser sent a sponsored payment on Diana. All times are UTC.</p>
    <ol>
      <li>Clicked Encrypt &amp; send at <time dateTime={run.clickedAt}>{time(run.clickedAt)}</time>.</li>
      <li><a href={run.order.explorer}>Payment order</a> mined at {time(run.order.time)}, {seconds(run.durationsMs.clickToOrder)} after the click.</li>
      <li><a href={run.batch.explorer}>Batch {run.batch.id}</a> posted at {time(run.batch.time)}, {seconds(run.durationsMs.orderToPosted)} after the order.</li>
      <li><a href={"https://rpc-testnet.qore.host/block?height="+run.final.block}>Finality block {run.final.block.toLocaleString("en-US")}</a> at {time(run.final.time)}, {seconds(run.durationsMs.postedToFinal)} after posting.</li>
      <li><a href={run.privateRead.explorer}>Private read request</a> mined at {time(run.privateRead.time)}. The browser verified replies from nodes {run.decrypt.verifiedNodes.join(", ")} and opened the balance at {time(run.decrypt.openedAt)}.</li>
    </ol>
    {run.inputAdmission.inputs.map(input => <p key={input.seq}>Amount input #{input.seq} · {input.soundness}.</p>)}
    <p>Click to verified decryption took {seconds(run.durationsMs.clickToOpening)}. <a href="/proof/latency-diana.json">Browser and block timing record</a> · <a href="/#/pay">Try it without a wallet</a></p>
  </div>;
}
