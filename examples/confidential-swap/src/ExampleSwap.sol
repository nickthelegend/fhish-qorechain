// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool} from "@fhish/solidity/FHE.sol";
import {FhishToken} from "@fhish/solidity/usecases/FhishToken.sol";
import {TokenApp} from "@fhish/solidity/usecases/TokenApp.sol";

contract ExampleSwap is TokenApp {
    FhishToken public immutable quote;

    struct Order {
        address maker;
        address taker;
        euint64 sell;
        euint64 ask;
    }
    Order[] public orders;
    event Offered(uint256 indexed id, address indexed maker, address indexed taker);

    constructor(FhishToken base, FhishToken quote_) TokenApp(base) {
        _pair(quote_);
        quote = quote_;
    }

    function offer(address taker, Input calldata sell, Input calldata ask) external returns (uint256 id) {
        require(taker != address(0) && taker != msg.sender, "taker");
        euint64 escrow = _pull(token, msg.sender, address(this), _input(sell));
        euint64 price = _input(ask);
        FHE.allow(escrow, taker);
        FHE.allow(price, taker);
        id = orders.length;
        orders.push(Order(msg.sender, taker, escrow, price));
        emit Offered(id, msg.sender, taker);
    }

    function fill(uint256 id) external {
        Order storage o = orders[id];
        require(msg.sender == o.taker, "named taker only");
        euint64 zero = _zero();
        euint64 due = FHE.select(FHE.eq(o.sell, zero), zero, o.ask);
        euint64 paid = _pull(quote, msg.sender, o.maker, due);
        ebool matched = FHE.eq(paid, due);
        euint64 filled = FHE.select(matched, o.sell, zero);
        o.sell = FHE.sub(o.sell, filled);
        _send(token, o.taker, filled);
    }

    function cancel(uint256 id) external {
        Order memory o = orders[id];
        require(o.maker == msg.sender, "maker only");
        delete orders[id];
        _send(token, o.maker, o.sell);
    }
}
