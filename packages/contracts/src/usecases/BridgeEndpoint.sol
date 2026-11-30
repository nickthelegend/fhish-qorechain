// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PQC} from "../lib/PQC.sol";

/// A fixed pair of endpoints trusts an independent ML-DSA witness to observe finalized source events.
abstract contract BridgeEndpoint {
    address private immutable admin;
    bytes32 public immutable witnessKeyHash;
    uint256 public immutable peerChain;
    address public peer;
    uint256 public nextNonce;
    mapping(uint256 => bool) public consumed;
    event Outbound(
        uint256 indexed nonce,
        uint256 indexed destinationChain,
        address indexed destination,
        address recipient,
        uint64 units
    );
    event Delivered(uint256 indexed nonce, address indexed recipient, uint64 units);

    constructor(uint256 chain, bytes32 keyHash) {
        require(chain != block.chainid && keyHash != 0, "bridge configuration");
        peerChain = chain;
        witnessKeyHash = keyHash;
        admin = msg.sender;
    }

    function bindPeer(address endpoint) external {
        require(msg.sender == admin && peer == address(0) && endpoint != address(0), "peer already set or unauthorized");
        peer = endpoint;
    }

    function _out(address recipient, uint64 units) internal {
        require(peer != address(0) && recipient != address(0) && units != 0, "invalid outbound");
        emit Outbound(++nextNonce, peerChain, peer, recipient, units);
    }

    function messageDigest(uint256 nonce, address recipient, uint64 units) public view returns (bytes32) {
        return keccak256(
            abi.encode("FHISH_BRIDGE_V1", peerChain, peer, block.chainid, address(this), nonce, recipient, units)
        );
    }

    function deliver(uint256 nonce, address recipient, uint64 units, bytes calldata key, bytes calldata signature)
        external
    {
        require(
            nonce != 0 && !consumed[nonce] && peer != address(0) && recipient != address(0) && units > 0,
            "invalid delivery"
        );
        require(
            keccak256(key) == witnessKeyHash
                && PQC.verifyDigest(key, signature, messageDigest(nonce, recipient, units)),
            "bad witness"
        );
        consumed[nonce] = true;
        _deliver(recipient, units);
        emit Delivered(nonce, recipient, units);
    }

    function _deliver(address recipient, uint64 units) internal virtual;
}
