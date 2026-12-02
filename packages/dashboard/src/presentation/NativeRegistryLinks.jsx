import proof from "../../../../docs/proof/qoreseal-native-registry.json";

export default function NativeRegistryLinks() {
  return <>
    <p>The three committee nodes are registered in QoreChain's native QoreSeal registry. Each Diana record contains the ML-KEM-1024 key whose fingerprint the node reports.</p>
    <div className="row">
      {proof.registrations.filter(row => row.nodeStatus).map(row =>
        <a className="text-link" key={row.qor1} href={row.queryUrl}>Node {row.role.slice(4)} registry record</a>
      )}
    </div>
  </>;
}
