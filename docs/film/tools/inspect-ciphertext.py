"""Read a local coprocessor object by the commitment returned by the payment."""
import argparse
import hashlib
import re
from urllib.request import urlopen

parser = argparse.ArgumentParser()
parser.add_argument("digest", help="signed input commitment from the local payment")
digest = parser.parse_args().digest
if not re.fullmatch(r"0x[0-9a-f]{64}", digest):
    parser.error("expected a 32-byte hexadecimal commitment")

with urlopen("http://127.0.0.1:8701/ct/" + digest, timeout=10) as reply:
    ciphertext = reply.read()
observed = "0x" + hashlib.sha3_256(ciphertext).hexdigest()
print(f"Ciphertext length   {len(ciphertext):,} bytes")
print(f"SHA3-256            {observed}")
print(f"Matches commitment  {observed == digest}\n")
print("First 96 stored bytes")
for offset in range(0, min(96, len(ciphertext)), 16):
    print(f"{offset:08x}   {ciphertext[offset:offset + 16].hex(' ')}")
if observed != digest:
    raise SystemExit(1)
