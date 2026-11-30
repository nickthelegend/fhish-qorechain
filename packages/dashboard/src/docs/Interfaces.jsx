import { useState } from "react";
import interfaces from "../generated/interfaces.json";
import { Code } from "../presentation/Code.jsx";

function parameter(p) {
  return p.type.startsWith("tuple")
    ? "(" + p.components.map(parameter).join(", ") + ")" + p.type.slice(5)
    : p.type;
}
export function signature(item) {
  const params = list => list.map(p=>[parameter(p), p.name].filter(Boolean).join(" ")).join(", ");
  const mutability = item.stateMutability === "nonpayable" ? "" : " " + item.stateMutability;
  const returns = item.outputs.length ? " returns (" + params(item.outputs) + ")" : "";
  return "function " + item.name + "(" + params(item.inputs) + ")" + mutability + returns;
}
export default function Interfaces() {
  const names = Object.keys(interfaces).sort();
  const initial = names.find(n=>n.toLowerCase() === location.hash.split("/")[1]) || "FhishExecutor";
  const [name,setName] = useState(initial);
  return <div className="abi-reference"><label>Contract or interface <select aria-label="Contract or interface" value={name} onChange={e=>setName(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select></label>
    {interfaces[name].map(item=>{
      const declaration = signature(item);
      const read = ["view","pure"].includes(item.stateMutability);
      const names = item.inputs.map((p,i)=>p.name || "arg"+(i+1));
      const args = names.length ? ", args: ["+names.join(", ")+"]" : "";
      const value = item.stateMutability === "payable" ? ", value" : "";
      const client = read ? "pub.readContract" : "wallet.writeContract";
      const example = 'const abi = parseAbi(['+JSON.stringify(declaration)+']);\nconst '+(read?'result':'hash')+' = await '+client+'({\n  address, abi, functionName: "'+item.name+'"'+args+value+'\n});';
      return <section key={declaration}><h3>{item.name}({item.inputs.map(parameter).join(", ")})</h3><Code label={name}>{example}</Code></section>;
    })}</div>;
}
