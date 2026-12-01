export const networks = {
  "diana": {
    "chainId": 9800,
    "inputProofScheme": "fhish-tfhe-zkv2-1",
    "inputKeyHash": "0x893619348b196f65ad60dba4779de88b8c3804dec8dd56d87a91d8a4fc5e8e3f",
    "inputCrsHash": "0x4fac98ee7b0d68bc5e43e14d2beed67180d35be8b50c02fa0831a0dc963d34d6",
    "executor": "0x837f8277c539211ab45316381c61dc2f372a4b76",
    "oracle": "0x02e87d3209d935260d02701a1f1809ae9c0dfae5",
    "settlement": "0xc0f79c4479cc3926334d4a836080e1daade2f1aa",
    "committee": "0x9e14ce235494f7c313265bc889d5f3719f4455b8",
    "sealKeys": "0xf158e1dae24bc4102e168c3c460d86b3db00790b"
  },
  "devchain": {
    "chainId": 98000,
    "executor": "0x5fbdb2315678afecb367f032d93f642f64180aa3",
    "oracle": "0xdc64a140aa3e981100a9beca4e685f962f0cf6c9",
    "settlement": "0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0",
    "committee": "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512",
    "sealKeys": "0xcf7ed3acca5a467e9e704c703e8d87f634fb0fc9"
  }
};

/** Fill in a verified deployment before enabling FHE on qorechain-vladi. */
export const mainnet = Object.freeze({chainId: 9801, deployment: null});
