export interface Deployment {
  chainId: number
  executor: `0x${string}`
  oracle: `0x${string}`
  settlement: `0x${string}`
  committee: `0x${string}`
  sealKeys: `0x${string}`
}
export declare const networks: Record<"diana" | "devchain", Deployment>;
