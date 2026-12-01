// MIT · Copyright (c) 2026 Nivesh Gajengi
import { encodeAbiParameters, keccak256, parseAbiParameters } from "viem";

export const inputProofScheme = "fhish-tfhe-zkv2-1";
const fields = parseAbiParameters("string, uint256, address, address, address, uint8");

export function inputProofDomain({chainId, executor, user, app, ty}) {
  return keccak256(encodeAbiParameters(fields, [inputProofScheme, BigInt(chainId), executor, user, app, ty]));
}
