import { interfaces, signature, callExample } from "./contract-api.js";
import { Code } from "../presentation/Code.jsx";

export default function Interfaces() {
  const names = Object.keys(interfaces).sort();
  const selected = names.find(n => n.toLowerCase() === location.hash.split("/")[1]) || "FhishExecutor";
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
        <h3>{declaration}</h3>
        <Code label={selected}>{callExample(item)}</Code>
      </section>;
    })}
  </div>;
}
