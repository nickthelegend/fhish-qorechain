# @fhish/solidity

Compute on private uint64 and boolean values in an EVM contract. Install with `npm install https://github.com/nickthelegend/fhish-qorechain/releases/download/v0.1.0/fhish-solidity-0.1.0.tgz`.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import {FHE, euint64, externalEuint64} from "@fhish/solidity/FHE.sol";
import {FhishConfig} from "@fhish/solidity/FhishConfig.sol";

contract Double {
    mapping(address => euint64) public result;
    constructor() { FhishConfig.configure(FhishConfig.current()); }
    function compute(externalEuint64 input, bytes calldata proof) external {
        euint64 output = FHE.mul(FHE.fromExternal(input, proof), 2);
        result[msg.sender] = FHE.allow(output, msg.sender);
    }
}
```

Use Solidity 0.8.28, Cancun, optimization and viaIR. Foundry needs `remappings = ["@fhish/solidity/=node_modules/@fhish/solidity/"]` under `[profile.default]`. Hardhat resolves the same import from node_modules. The constructor selects Diana (9800) or the standard devchain deployment (98000). Pass your actual addresses to configure for a separately deployed stack. Mainnet configuration reverts until a verified deployment exists.

Use the SDK to encrypt and get the input proof for the sender and contract. Only addresses the contract authorizes can request sealed results. Public decryption requires an explicit grant and a final settlement proof.

JavaScript and TypeScript clients can import `networks` for the two active deployments. The separate `mainnet` export identifies qorechain-vladi (9801) and reports `deployment: null` until its contract addresses are verified.
