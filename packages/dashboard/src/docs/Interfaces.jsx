import { interfaces, signature, callExample, methodAnchor } from "./contract-api.js";
import { Code } from "../presentation/Code.jsx";

export default function Interfaces() {
  const names = Object.keys(interfaces).sort();
  const contract = location.hash.split("/")[1]?.split("--")[0];
  const selected = names.find(n => n.toLowerCase() === contract) || "FhishExecutor";
  return <div className="abi-reference">
    <label>Contract or interface
      <select aria-label="Contract or interface" value={selected}
        onChange={event => { location.hash = "interfaces/" + event.target.value.toLowerCase(); }}>
        {names.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
    <h2 id={selected.toLowerCase()} tabIndex="-1">{selected}</h2>
    {interfaces[selected].map(item => {
      const declaration = signature(item);
      return <section key={declaration}>
        <h3 id={methodAnchor(selected,item)} tabIndex="-1">{declaration}</h3>
        <Code label={selected}>{callExample(item)}</Code>
      </section>;
    })}
  </div>;
}
