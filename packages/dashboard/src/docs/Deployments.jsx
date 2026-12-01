import diana from "../../../../deployments/diana.json";
import original from "../../../../deployments/diana-original.json";

export const contracts = [
  ...Object.entries(diana.txs).filter(([, record]) => record.address),
  ...Object.entries(diana.compat).filter(([, record]) => record.address),
  ["ConfidentialQOR (original)", original.txs.ConfidentialQOR],
];

export default function Deployments() {
  return <dl className="contract-addresses">{contracts.map(([name, record]) =>
    <div key={record.address}>
      <dt>{name}</dt>
      <dd><code>{record.address}</code><a href={record.explorer}>Creation at block {record.block.toLocaleString("en-US")} ↗</a></dd>
    </div>
  )}</dl>;
}
