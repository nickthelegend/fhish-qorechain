# Fhish Confidential Token

Hold, pay and delegate in encrypted base units. A standalone issuer mints and holders burn. A converter escrows one underlying asset and lets holders withdraw it.

## Choose the denomination

Deploy one FhishToken per asset using executor, oracle, mode, asset address, unit, decimals, name and symbol. Modes 0, 1 and 2 select standalone, ERC-20 and native QOR. Pass the zero address for standalone and native. Unit is the number of raw underlying units represented by one confidential base unit. For six-decimal QOR use 10¹² wei. For an 18-decimal ERC-20 with six confidential decimals also use 10¹². The converter checks divisibility, actual incoming balance delta and the uint64 supply cap. Rebasing assets need a fixed-balance wrapper first. ERC-20s that charge the recipient an exit fee can reduce the net amount received.

```js
import { zeroAddress } from "viem";

const issued = await issuer.deploy("FhishToken", [
  dep.executor, dep.oracle, 0, zeroAddress, 1n, 6, "Private cash", "pCASH",
]);
const cash = issued.contractAddress;
```

## Mint, pay and delegate

Register recipients through SealKeyRegistry. Contracts can receive and compose encrypted value. The standalone issuer's mint amount and total supply stay encrypted. An unaffordable debit or overflowing mint moves zero. The holder and spender can read an encrypted allowance. An operator has unlimited transfer authority until its expiry and can be revoked with timestamp zero.

```js
await issuer.token(cash).mint(alice, 100n);
await owner.token(cash).approve(bob, 25n);
await spender.token(cash).sendFrom(alice, carol, 12n);
await owner.token(cash).operator(payroll, untilTimestamp);
await owner.token(cash).burn(5n);
```

## Deposit and withdraw

Approve the converter on the underlying ERC-20 before calling wrap. Native deposits attach the exact value. The unwrap request debits only the selected amount. The committee opens that amount after finality. Once credited, the holder can collect to a chosen address and retry a failed payout.

```js
await owner.token(native).wrapNative(alice, 7_000_000_000_000n);
await owner.token(native).unwrap(3n);
// After the threshold receipt credits claimable(alice)
await owner.token(native).collect(alice);
```

For an ERC-20 with six decimals and a converter unit of one, this deposits one underlying token. The approval is a public transaction on the underlying ERC-20. Subsequent transfers use encrypted amounts on the converter.

```js
import { erc20Abi } from "viem";

const raw = 1_000_000n;
const approval = await wallet.writeContract({
  address: underlying, abi: erc20Abi, functionName: "approve", args: [converter, raw],
});
const receipt = await pub.waitForTransactionReceipt({ hash: approval });
if (receipt.status !== "success") throw new Error("Underlying approval reverted");
await owner.token(converter).wrap(alice, raw);
await owner.token(converter).send(bob, 250_000n);
```

## Authorize a reader

The issuer rotates the auditor to a registered account. That account can also register a fresh seal key for future requests. Each permitted request names a reader and the hash of its current seal key. At least two distinct KMS nodes must return valid sealed shares for the opening. The SDK verifies their signatures, combines the shares locally and submits the signed envelope hashes for an on-chain delivery receipt. Rotation and grant revocation take effect for new requests. A reader can still open previously authorized deliveries. Balances and transfer amounts are scoped separately. The auditor may request any recorded movement. A holder's viewer may request only that holder's balance.

```js
await issuer.token(cash).setAuditor(reviewer);
const receipt = await auditor.token(cash).viewBalance(alice);
await owner.token(cash).grantView(carol, true);
await viewer.token(cash).viewBalance(alice);
await owner.token(cash).grantView(carol, false);
```

## Interface

The transfer overloads accept either an app-bound input plus proof or a handle already authorized for both the caller and token. The API extends encrypted transfers with encrypted allowances. ERC-165 identifies IFhishConfidentialToken. Applications that need the draft’s callback-transfer interface must handle that feature separately.

[Solidity interface](../../packages/contracts/src/usecases/IFhishConfidentialToken.sol) · [FhishToken source](../../packages/contracts/src/usecases/FhishToken.sol) · [ERC-7984 draft](https://eips.ethereum.org/EIPS/eip-7984)

[Diana scenario and receipts](../proof/diana-e2e.json#L648) · [Executable application checks](../../packages/node/src/usecases/scenarios.mjs)
