export interface Deployment {
  chainId: number
  executor: `0x${string}`
  oracle: `0x${string}`
  settlement: `0x${string}`
  committee: `0x${string}`
  sealKeys: `0x${string}`
}
export declare const networks: {
  diana: Deployment & {chainId: 9800}
  devchain: Deployment & {chainId: 98000}
};
export declare const mainnet: {readonly chainId: 9801; readonly deployment: null};
