import type { Account, Address, EIP1193Provider, Hex, PublicClient, WalletClient, TransactionReceipt } from "viem";
import type { SealKeyPair } from "@qorechain/qoreseal";
export { generateSealKeys } from "@qorechain/qoreseal";
export interface Deployment {executor:Address; oracle:Address; settlement:Address; committee:Address; sealKeys:Address; inputProofScheme?:"legacy"|"fhish-tfhe-zkv2-1"; inputKeyHash?:Hex; inputCrsHash?:Hex}
export interface Input {user:Address; app:Address; ty:0|5}
export interface Attestation {handle:Hex; proof:Hex; ctDigest:Hex; bytes:number; expandMs:number}
export interface Claim {seq:number; batchId:number; postedDigest:Hex; proof:Hex[]}
export interface Reader {pub:PublicClient; deployment:Deployment; relayer:string; handle:Hex; timeoutMs?:number}
export interface Recipient extends Reader {wallet:WalletClient; nodeUrls:string[]; sealKeys:SealKeyPair}
export interface Delivery {requestId:bigint; value:bigint; digest:Hex; nodes:number[]; tx:Hex; envelopes:{node:number; envelopeHash:Hex; publicKey:Hex; signature:Hex}[]}
export function viemClients(options:{chainId?:9800|98000; rpcUrl?:string; account:Account|Address; provider?:EIP1193Provider}):{pub:PublicClient; wallet:WalletClient};
export function fetchPublicKey(relayer:string):Promise<Uint8Array>;
export interface ProofDeployment {inputProofScheme:string; inputKeyHash:Hex; inputCrsHash:Hex}
export function fetchProofKeys(relayer:string,deployment:ProofDeployment):Promise<{publicKey:Uint8Array;crsBytes:Uint8Array}>;
export const inputProofScheme: "fhish-tfhe-zkv2-1";
export function fetchInputCrs(relayer:string):Promise<Uint8Array>;
export interface InputProofParameters {crsBytes:Uint8Array; context:Input & {chainId:number|bigint; executor:Address}}
export function encrypt(publicKey:Uint8Array,value:bigint|boolean,proofParameters?:InputProofParameters):Promise<Hex>;
export function attestInput(relayer:string,input:Input & {list:Hex; scheme?:"fhish-tfhe-zkv2-1"|"legacy"}):Promise<Attestation>;
export function verifyInput(pub:PublicClient,executor:Address,input:Input,attestation:Attestation):Promise<boolean>;
export function mined(pub:PublicClient,hash:Hex):Promise<TransactionReceipt>;
export function waitForResult(options:Reader):Promise<Claim>;
export function registerSealKey(options:{pub:PublicClient; wallet:WalletClient; deployment:Deployment; sealKeys:SealKeyPair; publicKey:Uint8Array; sign:(digest:Uint8Array)=>Uint8Array|Promise<Uint8Array>}):Promise<TransactionReceipt>;
export function openDelivery(options:Recipient & {receipt:TransactionReceipt}):Promise<Delivery>;
export function userDecrypt(options:Recipient):Promise<Delivery>;
