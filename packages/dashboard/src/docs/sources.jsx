// Vite publishes the original example files next to the documentation on static hosts.
const files = import.meta.glob([
  "../../../../examples/*/{README.md,*.sol,*.mjs,src/*.sol,test/*.t.sol}",
  "../../../../cross-vm/{README.md,diana.json,evm/src/*.sol,evm/diana.mjs,native/src/lib.rs}",
  "../../../solidity/{FHE.sol,FhishConfig.sol,examples/*.sol,usecases/*.sol}",
  "../../../../deployments/diana.json",
  "../../../../docs/proof/input-verifier-diana.json",
  "../../../../docs/proof/input-verifier-diana.json.{proven,ordinary}.bin",
  "../../../../docs/{DEPLOY.md,THREAT_MODEL.md,OPERATORS.md,proof/{diana-e2e,consumer-install,input-policy-diana,demo-sessions-diana}.json}",
], {eager:true, query:"?url&no-inline", import:"default"});
export function Files({ paths }) {
  const items = Object.entries(files).map(([key,href])=>[key.replace(/^\.\.\/\.\.\/\.\.\/\.\.\//,"").replace(/^\.\.\/\.\.\/\.\.\/solidity\//,"packages/solidity/"),href]);
  const selected = items.filter(([path])=>paths.some(ref=>path===ref || (ref.endsWith("/") && path.startsWith(ref))));
  return <div className="doc-files">{selected.map(([path,href])=><a key={path} href={href}>{path} ↗</a>)}</div>;
}
