// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, externalEuint64} from "../FHE.sol";
import {FhishApp} from "../FhishApp.sol";
import {FhishExecutor} from "../FhishExecutor.sol";
import {FhishToken} from "./FhishToken.sol";

abstract contract TokenApp is FhishApp {
    struct Input {
        externalEuint64 handle;
        bytes proof;
    }
    FhishToken public immutable token;

    constructor(FhishToken token_) FhishApp(FhishExecutor(token_.fhishExecutor()), token_.oracle()) {
        token = token_;
    }

    function _input(Input calldata i) internal returns (euint64) {
        return FHE.fromExternal(i.handle, i.proof);
    }

    function _pull(FhishToken asset, address from, address to, euint64 amount) internal returns (euint64) {
        FHE.allow(amount, address(asset));
        return asset.confidentialTransferFrom(from, to, amount);
    }

    function _send(FhishToken asset, address to, euint64 amount) internal returns (euint64) {
        FHE.allow(amount, address(asset));
        return asset.confidentialTransfer(to, amount);
    }

    function _pair(FhishToken other) internal view {
        require(
            address(token) != address(other) && address(token.oracle()) == address(other.oracle()), "incompatible pair"
        );
    }

    function _zero() internal returns (euint64) {
        return FHE.asEuint64(0);
    }
}
