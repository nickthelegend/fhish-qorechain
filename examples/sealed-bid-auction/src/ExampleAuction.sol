// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

/// Fixed deposits keep even the payment token's auditor from reading a losing bid.
contract ExampleAuction is TokenApp {
    FhishToken public immutable lotToken;
    address public immutable seller;
    uint256 public immutable endBlock;
    uint64 public immutable deposit;
    mapping(address => uint64) public number;
    mapping(uint64 => address) public bidder;
    mapping(address => euint64) private escrow;
    uint64 public count;
    address public winner;
    bool public requested;
    bool public decided;
    bool public lotCollected;
    euint64 private lot;
    euint64 private high;
    euint64 private leader;

    constructor(FhishToken payment, FhishToken goods, uint64 deposit_, uint256 end) TokenApp(payment) {
        _pair(goods);
        require(end > block.number && deposit_ > 0, "auction terms");
        seller = msg.sender;
        lotToken = goods;
        endBlock = end;
        deposit = deposit_;
        high = _zero();
        leader = _zero();
    }

    function list(Input calldata size) external {
        require(msg.sender == seller && !FHE.isInitialized(lot) && block.number < endBlock, "cannot list");
        lot = _pull(lotToken, seller, address(this), _input(size));
    }

    function bid(Input calldata sealedBid) external {
        require(
            FHE.isInitialized(lot) && msg.sender != seller && number[msg.sender] == 0 && block.number < endBlock,
            "cannot bid"
        );
        uint64 id = ++count;
        number[msg.sender] = id;
        bidder[id] = msg.sender;
        euint64 paid = _pull(token, msg.sender, address(this), FHE.asEuint64(deposit));
        escrow[msg.sender] = paid;
        euint64 offer = _input(sealedBid);
        offer = FHE.select(FHE.le(offer, paid), offer, _zero());
        offer = FHE.select(FHE.le(FHE.asEuint64(1), lot), offer, _zero());
        leader = FHE.select(FHE.le(offer, high), leader, FHE.asEuint64(id)); // earliest positive bid wins ties
        high = FHE.max(high, offer);
    }

    function close() external returns (uint256) {
        require(block.number >= endBlock && !requested, "cannot close");
        requested = true;
        FHE.makePubliclyDecryptable(leader);
        return oracle.requestDecryption(FHE.toBytes32(leader), this.onWinner.selector);
    }

    function onWinner(uint256, uint64 id) external onlyOracle {
        winner = bidder[id];
        decided = true;
    }

    function settleBid(address account) external {
        euint64 paid = escrow[account];
        require(decided && FHE.isInitialized(paid), "no settled bid");
        escrow[account] = euint64.wrap(0);
        if (account == winner) {
            _send(token, seller, high);
            paid = FHE.sub(paid, high);
        }
        _send(token, account, paid);
    }

    function collectLot() external {
        require(decided && !lotCollected && FHE.isInitialized(lot), "no settled lot");
        lotCollected = true;
        _send(lotToken, winner == address(0) ? seller : winner, lot);
    }
}
