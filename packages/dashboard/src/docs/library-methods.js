import facade from "../../../solidity/compat/FHE.sol?raw";
import pqc from "../../../solidity/lib/PQC.sol?raw";

function methods(source, library) {
  return [...source.matchAll(/^\s*function\s+(\w+)\s*\(([^)]*)\)\s*(internal[^{}]*)\{/gm)].map(match => {
    const [, name, inputs, qualifiers] = match;
    const args = inputs.trim() ? inputs.split(",").map(input => input.trim().split(/\s+/).pop()).join(", ") : "";
    const signature = `function ${name}(${inputs}) ${qualifiers}`.trim().replace(/\s+/g, " ");
    const result = qualifiers.includes("returns") ? "return " : "";
    return {name, signature, example: signature + " {\n    " + result + library + "." + name + "(" + args + ");\n}"};
  });
}

export const libraryMethods = {
  compatibility: methods(facade, "FHE"),
  pqc: methods(pqc, "PQC"),
};
