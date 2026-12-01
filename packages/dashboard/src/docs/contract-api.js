import { parseAbi } from "viem";
import generated from "../generated/interfaces.json";
import additional from "./extra-contracts.json";

// The upstream compatibility token, linked runtime and standalone examples compile outside packages/contracts.
export const interfaces = {
  ...generated,
  ...Object.fromEntries(Object.entries(additional).map(([name, signatures]) => [name, parseAbi(signatures)])),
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
