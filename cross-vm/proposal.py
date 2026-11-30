#!/usr/bin/env python3
"""Prepare a Diana governance proposal using the built module and current public parameters."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
from subprocess import check_output

REST = "https://api-testnet.qore.host"
ALPHABET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
SALT = b"fhish-conditional-payout-v1"
STORE = "/cosmwasm.wasm.v1.MsgStoreCode"


def get(path):
    return json.loads(check_output(["curl", "--fail", "--silent", "--show-error", "--max-time", "25", REST + path]))


def convert(data, source, dest, pad):
    acc = bits = 0
    out = []
    for word in data:
        acc = (acc << source) | word
        bits += source
        while bits >= dest:
            bits -= dest
            out.append((acc >> bits) & ((1 << dest) - 1))
    if pad and bits:
        out.append((acc << (dest - bits)) & ((1 << dest) - 1))
    return out


def qor(data):
    words = convert(data, 8, 5, True)
    checksum = 1
    for digit in [3, 3, 3, 0, 17, 15, 18] + words + [0] * 6:
        top = checksum >> 25
        checksum = ((checksum & 0x1ffffff) << 5) ^ digit
        for i, g in enumerate([0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]):
            if top & (1 << i):
                checksum ^= g
    checksum ^= 1
    return "qor1" + "".join(ALPHABET[x] for x in words + [(checksum >> i) & 31 for i in (25, 20, 15, 10, 5, 0)])


def raw_qor(address):
    raw = bytes(convert([ALPHABET.index(c) for c in address[4:-6]], 5, 8, False))
    if qor(raw) != address:
        raise ValueError("Invalid qor address")
    return raw


def predict(wasm, authority):
    checksum = hashlib.sha256(wasm).digest()
    key = b"wasm\0" + b"".join(len(s).to_bytes(8, "big") + s for s in (checksum, raw_qor(authority), SALT, b""))
    return qor(hashlib.sha256(hashlib.sha256(b"module").digest() + key).digest())


def prepare(wasm, authority, gate, recipient):
    target = predict(wasm, authority)
    code = get("/cosmwasm/wasm/v1/code?pagination.reverse=true&pagination.limit=1")
    next_id = str(int(code["code_infos"][0]["code_id"]) + 1)
    # Proposal 40 exposes the decoded protobuf message schema. Some REST fields are computed query values.
    schema = get("/cosmos/gov/v1/proposals/40")["proposal"]["messages"][-1]
    params = get("/qorechain/crossvm/v1/params")
    update = {key: params[key] for key in schema if key in params}
    tagged = "cosmwasm:" + target
    if tagged in update["bridge_allowed_targets"]:
        raise ValueError("Target is already allowlisted")
    update["bridge_allowed_targets"].append(tagged)
    update["bridge_target_pins"].append({"target": tagged, "code_id": next_id, "history_len": "1"})
    init = {"gate": qor(bytes.fromhex(gate.removeprefix("0x"))), "recipient": recipient, "amount": {"denom": "uqor", "amount": "1"}}
    raw_qor(recipient)
    if len(raw_qor(init["gate"])) != 20:
        raise ValueError("Expected a 20-byte EVM gate address")
    circuit = {"authority": authority, "msg_type_urls": [STORE]}
    return {
        "messages": [
            {"@type": "/cosmos.circuit.v1.MsgResetCircuitBreaker", **circuit},
            {"@type": STORE, "sender": authority, "wasm_byte_code": base64.b64encode(gzip.compress(wasm, mtime=0)).decode(),
             "instantiate_permission": {"permission": "Everybody", "addresses": []}},
            {"@type": "/cosmos.circuit.v1.MsgTripCircuitBreaker", **circuit},
            {"@type": "/cosmwasm.wasm.v1.MsgInstantiateContract2", "sender": authority, "admin": "", "code_id": next_id,
             "label": "fhish-conditional-payout-v1", "msg": init, "funds": [], "salt": base64.b64encode(SALT).decode(), "fix_msg": False},
            {"@type": "/qorechain.crossvm.v1.MsgUpdateParams", "authority": authority, **update}
        ],
        "metadata": "", "deposit": "10000000uqor", "title": "Store and pin the Fhish conditional payout on Diana",
        "summary": f"Store Wasm SHA-256 {hashlib.sha256(wasm).hexdigest()}, instantiate immutable {target} and allow its pinned code. Only {init['gate']} can release the funded 1 uqor grant to {recipient}.",
        "expedited": False
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wasm", type=Path, default=Path(__file__).parent / "artifacts/fhish_conditional_payout.wasm")
    parser.add_argument("--gate")
    parser.add_argument("--recipient")
    args = parser.parse_args()
    authority = get("/cosmos/auth/v1beta1/module_accounts/gov")["account"]["base_account"]["address"]
    wasm = args.wasm.read_bytes()
    if args.gate and args.recipient:
        print(json.dumps(prepare(wasm, authority, args.gate, args.recipient), indent=2))
    elif args.gate or args.recipient:
        parser.error("--gate and --recipient must be supplied together")
    else:
        print(predict(wasm, authority))
