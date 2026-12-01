import { parseAbi, toFunctionSelector } from "viem";
import generated from "../generated/interfaces.json";
import additional from "./extra-contracts.json";

// A standalone example can have the exact ABI of its corresponding protocol contract.
// Others compile outside packages/contracts and carry their own compiler-derived signatures.
export const interfaces = {
  ...generated,
  ...Object.fromEntries(Object.entries(additional).map(([name, abi]) =>
    [name, typeof abi === "string" ? generated[abi] : parseAbi(abi)])),
};

function parameter(p) {
  return p.type.startsWith("tuple")
    ? "(" + p.components.map(parameter).join(", ") + ")" + p.type.slice(5)
    : p.type;
}

export function signature(item) {
  const params = list => list.map(p => [parameter(p), p.name].filter(Boolean).join(" ")).join(", ");
  const mutability = item.stateMutability === "nonpayable" ? "" : " " + item.stateMutability;
  const returns = item.outputs.length ? " returns (" + params(item.outputs) + ")" : "";
  return "function " + item.name + "(" + params(item.inputs) + ")" + mutability + returns;
}

export function methodAnchor(contract, item) {
  return contract.toLowerCase() + "--" + toFunctionSelector(item);
}

export function methodLabel(contract, item) {
  return contract + "." + item.name + "(" + item.inputs.map(parameter).join(", ") + ")";
}

export function callExample(item) {
  const read = ["view", "pure"].includes(item.stateMutability);
  const payable = item.stateMutability === "payable";
  const parameters = ["client", "address"];
  if (item.inputs.length) parameters.push("args");
  if (payable) parameters.push("value");
  const options = ["address", "abi", "functionName: " + JSON.stringify(item.name), ...parameters.slice(2)];
  return [
    'import { parseAbi } from "viem";',
    "",
    "const abi = parseAbi([" + JSON.stringify(signature(item)) + "]);",
    "export function " + item.name + "(" + parameters.join(", ") + ") {",
    "  return client." + (read ? "readContract" : "writeContract") + "({",
    "    " + options.join(", "),
    "  });",
    "}",
  ].join("\n");
}
