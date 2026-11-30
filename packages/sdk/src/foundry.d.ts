import type {Abi, Address, Hex, PublicClient, TransactionReceipt, WalletClient} from "viem";
import type {SealKeyPair} from "@qorechain/qoreseal";
import type {Deployment} from "../index.js";
type Network = Deployment & {chainId:number};
type Contract = {
  address:Address;
  input(value:bigint|boolean):Promise<{handle:Hex;proof:Hex}>;
  read<T=unknown>(name:string,args?:unknown[]):Promise<T>;
  write(name:string,args?:unknown[],value?:bigint):Promise<TransactionReceipt>;
  amount(name:string,args:unknown[],value:bigint):Promise<TransactionReceipt>;
};
type Actor = {address:Address; contract(name:string,target:Address):Contract; deploy(name:string,args:unknown[]):Promise<Contract>; token(name?:string,mode?:number):Promise<Contract>; open(handle:Hex):Promise<bigint>; audit(handle:Hex,r:TransactionReceipt):Promise<bigint>};
export type Example = {A:Actor; B:Actor; core:[Address,Address]; pub:PublicClient; until(height:bigint):Promise<void>; decision(receipt:TransactionReceipt):Promise<bigint>; transactions:Hex[]};
export function exampleSession(options:{pub:PublicClient; users:{wallet:WalletClient;sealKeys:SealKeyPair}[]; deployment:Network;relayer:string;nodeUrls:string[];out?:string}):Promise<Example>;
export function runExample(url:string,networks:Record<string,Network>,scenario:(example:Example)=>Promise<unknown>):Promise<void>;
