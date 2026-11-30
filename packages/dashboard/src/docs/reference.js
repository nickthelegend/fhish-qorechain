import source from "../../../contracts/src/FHE.sol?raw";

const entries = {
  setExecutor: ["Set the executor in the calling contract’s configuration slot during initialization. FhishApp does this in its constructor.", "FHE.setExecutor(address(ex));"],
  executor: ["Read the configured executor. An unset address reverts with ExecutorNotSet().", "FhishExecutor ex = FHE.executor();"],
  asEuint64: ["Create an encrypted handle for a public literal. The constant appears in the operation log.", "euint64 zero = FHE.asEuint64(0);"],
  asEbool: ["Create a boolean handle from a public constant.", "ebool enabled = FHE.asEbool(true);"],
  "fromExternal:externalEuint64": ["Verify an input attestation for this sender and app, then record an integer input.", "euint64 amount = FHE.fromExternal(amountInput, proof);"],
  "fromExternal:externalEbool": ["Import a boolean ballot with its coprocessor attestation.", "ebool choice = FHE.fromExternal(ballotInput, proof);"],
  add: ["Add two encrypted integers modulo 2⁶⁴.", "euint64 next = FHE.add(balance, amount);"],
  sub: ["Subtract modulo 2⁶⁴. Use a comparison and select when underflow should move zero.", "euint64 left = FHE.sub(balance, moved);"],
  le: ["Return the encrypted inclusive comparison a ≤ b.", "ebool affordable = FHE.le(amount, balance);"],
  eq: ["Compare two encrypted integers for equality.", "ebool equal = FHE.eq(balance, amount);"],
  max: ["Choose the larger encrypted integer.", "euint64 peak = FHE.max(previous, current);"],
  mul: ["Multiply an encrypted integer by a public uint64 scalar modulo 2⁶⁴.", "euint64 weighted = FHE.mul(feature, 3);"],
  select: ["Use an encrypted condition to choose one of two integer handles without exposing the decision.", "euint64 moved = FHE.select(affordable, amount, zero);"],
  isInitialized: ["Check whether the wrapped handle is nonzero. This tests initialization, not the encrypted value.", "bool exists = FHE.isInitialized(balance);"],
  "allow:euint64": ["Grant an address access to an integer handle. A new result has its own ACL.", "FHE.allow(balance, msg.sender);"],
  allowThis: ["Grant the current contract access to an integer it is authorized to share. Newly recorded results already authorize their caller.", "FHE.allowThis(next);"],
  "allow:ebool": ["Grant access to a particular encrypted boolean.", "FHE.allow(approved, lender);"],
  isAllowed: ["Read an account’s permission for this integer handle.", "bool canRead = FHE.isAllowed(balance, owner);"],
  "makePubliclyDecryptable:euint64": ["Permit public decryption of this integer. Request the oracle callback separately.", "FHE.makePubliclyDecryptable(total);"],
  "makePubliclyDecryptable:ebool": ["Permit public decryption of a decision bit.", "FHE.makePubliclyDecryptable(approved);"],
  "toBytes32:euint64": ["Unwrap an integer handle for the oracle or an event.", "bytes32 handle = FHE.toBytes32(total);"],
  "toBytes32:ebool": ["Unwrap a boolean handle for the oracle or an event.", "bytes32 handle = FHE.toBytes32(approved);"],
};

// Signatures come from the compiled library's source, including its overloads.
export const apiSections = [...source.matchAll(/^    function (\w+)\(([^)]*)\)([^\n{]*)\{/gm)].map(([_, name, params, suffix]) => {
  const [description, example] = entries[name] ?? entries[name + ":" + params.split(" ")[0]];
  return { heading: name + "(" + params.split(", ").map(p => p.split(" ")[0]).join(", ") + ")", blocks: [
    description, { lang: "Solidity", code: "function " + name + "(" + params + ")" + suffix.trimEnd() + ";\n\n" + example },
  ] };
});
