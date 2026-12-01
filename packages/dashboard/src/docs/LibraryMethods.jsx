import { Code } from "../presentation/Code.jsx";
import { libraryMethods } from "./library-methods.js";

export default function LibraryMethods({library}) {
  return <div className="abi-reference">{libraryMethods[library].map(method =>
    <section key={method.signature}>
      <h3>{method.signature}</h3>
      <Code label="Solidity">{method.example}</Code>
    </section>
  )}</div>;
}
