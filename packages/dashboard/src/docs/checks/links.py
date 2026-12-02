"""Check reader links, project indexes and the native or EVM receipt behind each Diana explorer transaction."""
import concurrent.futures
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

origin, inventory = sys.argv[1:]
root = Path(__file__).resolve().parents[5]
urls = set()
if inventory != "-":
    urls.update(urljoin(origin, href) for href in json.loads(Path(inventory).read_text()))
pattern = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")
for index in [root / "README.md", root / "docs/README.md", root / "docs/use-cases/README.md"]:
    for href in pattern.findall(index.read_text()):
        if href.startswith("https://"):
            urls.add(href)
        else:
            relative, _, fragment = href.partition("#")
            file = index.parent / unquote(relative) if relative else index
            if not file.exists():
                raise SystemExit(f"Missing file in {index.name}: {href}")
            if fragment and file.suffix == ".md":
                headings = re.findall(r"^#{1,6}\s+(.+)$", file.read_text(), re.M)
                anchors = {re.sub(r"[^\w -]", "", heading.lower()).replace(" ", "-") for heading in headings}
                if unquote(fragment) not in anchors:
                    raise SystemExit(f"Missing heading in {index.name}: {href}")

def read(url, body=False, payload=None):
    cmd = ["curl", "--silent", "--show-error", "--fail", "--location", "--retry", "3",
           "--retry-all-errors", "--retry-delay", "1", "--max-time", "30"]
    if payload is not None:
        cmd += ["--header", "Content-Type: application/json", "--data-binary", json.dumps(payload)]
    if not body:
        cmd += ["--output", "/dev/null", "--write-out", "%{http_code}"]
    return subprocess.check_output(cmd + [url], stderr=subprocess.PIPE)

def check(url):
    try:
        parsed = urlsplit(url)
        if parsed.netloc == urlsplit(origin).netloc and parsed.path == "/proof/":
            if b"Diana proof index" not in read(url, True):
                raise ValueError("Expected the public Diana proof index")
        elif parsed.netloc == urlsplit(origin).netloc and parsed.path.startswith(("/assets/", "/proof/")):
            data = read(url, True)
            if not data or b"<!doctype html" in data[:100].lower():
                raise ValueError("Static file returned an empty response or an HTML fallback")
            if parsed.path.endswith(".pdf"):
                expected = (root / "docs/whitepaper/fhish-whitepaper.pdf").read_bytes()
                if not data.startswith(b"%PDF") or hashlib.sha256(data).digest() != hashlib.sha256(expected).digest():
                    raise ValueError("PDF differs from the published whitepaper")
            if parsed.path.endswith(".json"):
                json.loads(data)
        else:
            read(url)
        if parsed.hostname == "explore.qore.network" and parsed.path.startswith("/tx/"):
            txhash = parsed.path.split("/")[-1]
            if txhash.startswith("0x"):
                payload = {"jsonrpc":"2.0", "id":1, "method":"eth_getTransactionReceipt", "params":[txhash]}
                receipt = json.loads(read("https://evm-testnet.qore.host", True, payload)).get("result")
                if not receipt or receipt["transactionHash"].lower() != txhash.lower():
                    raise ValueError("EVM receipt hash differs")
            else:
                receipt = json.loads(read("https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/" + txhash, True))
                if receipt["tx_response"]["txhash"] != txhash.upper():
                    raise ValueError("Native receipt hash differs")
    except (subprocess.CalledProcessError, ValueError, KeyError) as error:
        return f"{url} — {getattr(error, 'stderr', b'').decode().strip() or error}"

# Fragment destinations in the reader are checked by Chromium. Request each resource once.
resources = sorted({url.split("#", 1)[0] for url in urls})
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    errors = [error for error in pool.map(check, resources) if error]
print(f"{len(resources)} HTTP resources, {len(urls)} URLs including fragments, {len(errors)} errors")
if errors:
    print("\n".join(errors))
    sys.exit(1)
