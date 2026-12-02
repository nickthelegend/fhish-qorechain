# MIT · Copyright (c) 2026 Nivesh Gajengi
"""Check reader-facing links. Requires Python 3, markdown-it-py, pypdf and requests."""
import argparse
import concurrent.futures
import datetime
import json
from collections import defaultdict
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
from threading import BoundedSemaphore
import time
from urllib.parse import unquote, urlsplit

from markdown_it import MarkdownIt
from pypdf import PdfReader
import requests

ROOT = Path(__file__).resolve().parents[1]
MD = MarkdownIt().enable("table")
URL = re.compile(r"https?://[^\s<>\"\x60\[\]()]+")
LINE = re.compile(r"L(\d+)(?:-L?(\d+))?")
sources = defaultdict(set)


class Anchors(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = set()

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        for key in ("href", "src", "poster", "data-composition-src"):
            if attrs.get(key):
                self.links.append(attrs[key])
        self.ids.update(attrs[k] for k in ("id", "name") if attrs.get(k))


def links_in_file(path):
    if path.suffix == ".pdf":
        for page in PdfReader(path).pages:
            for annotation in page.get("/Annots", []):
                uri = annotation.get_object().get("/A", {}).get("/URI")
                if uri:
                    yield str(uri)
        return
    raw = path.read_text()
    if path.suffix == ".json":
        # Historical proof JSON contains URLs as data, including operator-local endpoints.
        def strings(obj):
            if isinstance(obj, str):
                yield obj
            elif isinstance(obj, (list, dict)):
                for item in obj.values() if isinstance(obj, dict) else obj:
                    yield from strings(item)
        yield from (s for s in strings(json.loads(raw)) if URL.fullmatch(s))
        return
    if path.suffix == ".txt":
        yield from (s.rstrip(".,;") for s in URL.findall(raw))
        return
    if path.suffix in (".svg", ".html"):
        parser = Anchors()
        parser.feed(raw)
        yield from parser.links
        yield from re.findall(r"""url\(["']?([^)"']+)["']?\)""", raw)
        return
    env = {}
    for token in MD.parse(raw, env):
        for child in [token, *(token.children or [])]:
            if child.type in ("link_open", "image"):
                yield child.attrGet("href") or child.attrGet("src")
            elif child.type in ("html_block", "html_inline"):
                parser = Anchors()
                parser.feed(child.content)
                yield from parser.links
            elif child.type == "text":
                yield from (s.rstrip(".,;") for s in URL.findall(child.content))
    for ref in env.get("references", {}).values():
        yield ref["href"]


@lru_cache(maxsize=None)
def heading_ids(path):
    raw = path.read_text()
    tokens = MD.parse(raw)
    ids = set()
    for i, token in enumerate(tokens):
        if token.type != "heading_open":
            continue
        title = "".join(t.content for t in tokens[i + 1].children if t.type in ("text", "code_inline"))
        base = re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")
        slug = base
        suffix = 1
        while slug in ids:
            slug = f"{base}-{suffix}"
            suffix += 1
        ids.add(slug)
    parser = Anchors()
    parser.feed(raw)
    return ids | parser.ids


def local_result(target):
    file, _, fragment = target.partition("#")
    path = ROOT / file
    if not path.exists():
        return "FAIL missing file"
    if fragment:
        lines = LINE.fullmatch(fragment)
        if lines:
            first = int(lines[1])
            last = int(lines[2] or first)
            if not 1 <= first <= last <= len(path.read_bytes().splitlines()):
                return "FAIL line range"
        elif path.suffix in (".md", ".mdx") and fragment not in heading_ids(path):
            return "FAIL heading"
    return "OK local"


REST = "https://api-testnet.qore.host"
RPC = "https://evm-testnet.qore.host"


def rpc_result(url, method, params):
    reply = requests.post(url, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, timeout=18)
    reply.raise_for_status()
    return reply.json().get("result")


@lru_cache(maxsize=None)
def explorer_record(path):
    kind, _, identifier = path.strip("/").partition("/")
    if kind == "tx" and identifier.startswith("0x"):
        receipt = rpc_result(RPC, "eth_getTransactionReceipt", [identifier])
        if receipt and receipt["transactionHash"].lower() == identifier.lower():
            return "EVM " + ("success" if receipt["status"] == "0x1" else "revert") + " at " + str(int(receipt["blockNumber"], 16))
    elif kind == "tx":
        response = requests.get(REST + "/cosmos/tx/v1beta1/txs/" + identifier, timeout=18)
        response.raise_for_status()
        receipt = response.json()["tx_response"]
        if receipt["txhash"].upper() == identifier.upper():
            return "native code " + str(receipt["code"]) + " at " + receipt["height"]
    elif kind == "address" and identifier.startswith("qor1"):
        response = requests.get(REST + "/cosmos/auth/v1beta1/accounts/" + identifier, timeout=18)
        response.raise_for_status()
        account = response.json()["account"]
        if account.get("address", account.get("base_account", {}).get("address")) == identifier:
            return "Diana account"
    raise ValueError("No matching Diana record for " + path)


def external_result(target, local):
    parts = urlsplit(target)
    if parts.hostname in ("127.0.0.1", "localhost", "coprocessor"):
        if not local:
            return "LOCAL-RUNTIME"
        try:
            if parts.port == 8645 and rpc_result(target, "eth_chainId", []) == hex(98000):
                return "OK local devchain 98000"
            if parts.port == 5190:
                page = requests.get(target, timeout=5)
                if page.ok and "<title>Fhish on QoreChain</title>" in page.text:
                    return "OK local Fhish dashboard"
        except requests.RequestException:
            pass
        return "FAIL local service unavailable"
    # These proof fields are API base URLs. Check a real resource under each base.
    base_probes = {
        "https://api-testnet.qore.host": "/cosmos/base/tendermint/v1beta1/blocks/latest",
        "https://fhish-api.201-18-198-162.sslip.io": "/status",
        "https://fhish-api.201-18-198-162.sslip.io/replay": "/evaluator",
    }
    resource = base_probes.get(target, "")
    suffix = " (base + " + resource + ")" if resource else ""
    for attempt in range(3):
        try:
            if parts.hostname == "evm-testnet.qore.host" and parts.path in ("", "/"):
                response = requests.post(target, json={"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}, timeout=20)
                if response.json().get("result") != hex(9800):
                    return "FAIL EVM chain ID"
            else:
                response = requests.get(target + resource, timeout=(8, 30), headers={"User-Agent":"Mozilla/5.0 (compatible; Fhish documentation link check)", "Cache-Control":"no-cache"}, stream=True)
            with response:
                if response.status_code == 429 or response.status_code >= 500:
                    raise RuntimeError(f"HTTP {response.status_code}")
                if not response.ok:
                    return f"FAIL HTTP {response.status_code}"
                if "vercel.com/login" in response.url or "accounts.google.com/ServiceLogin" in response.url:
                    return "FAIL sign-in redirect"
                if parts.fragment and not parts.fragment.startswith("/") and not LINE.fullmatch(parts.fragment):
                    parser = Anchors()
                    parser.feed(response.text)
                    if unquote(parts.fragment) not in parser.ids:
                        return "FAIL external anchor"
                if parts.hostname == "explore.qore.network" and parts.path.startswith(("/tx/", "/address/")):
                    suffix = " (" + explorer_record(parts.path) + ")"
                return f"OK HTTP {response.status_code}" + suffix
        except (requests.RequestException, ValueError, RuntimeError) as err:
            if attempt == 2:
                return "FAIL " + str(err).splitlines()[0][:220]
            time.sleep(2 * (attempt + 1))


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--local", action="store_true", help="also probe the dashboard on 5190 and devchain on 8645")
    local = args.parse_args().local
    files = [ROOT / name for name in ("README.md", "AI_USAGE.md", "HACKATHON_SUBMISSION_FORM.md", "TESTING.md", "NOTICE.md")]
    files.extend(sorted(p for p in (ROOT / "docs").rglob("*") if p.suffix in (".md", ".mdx", ".html", ".svg", ".pdf", ".txt", ".json") and p.name != "link-check.txt" and not any(s.startswith(".") for s in p.relative_to(ROOT).parts)))
    for path in files:
        for link in links_in_file(path):
            parts = urlsplit(link)
            if parts.scheme in ("http", "https"):
                target = link
            elif parts.scheme or parts.netloc:
                raise ValueError(f"Unsupported URL in {path.name}: {link}")
            else:
                file = path.parent / unquote(parts.path) if parts.path else path
                target = str(file.resolve().relative_to(ROOT)) + ("#" + unquote(parts.fragment) if parts.fragment else "")
            sources[target].add(str(path.relative_to(ROOT)))
    github = BoundedSemaphore(1)
    def check(target):
        if urlsplit(target).hostname == "github.com":
            # GitHub intermittently returns 503 when many source pages are fetched together.
            with github:
                result = external_result(target, local)
        elif target.startswith(("http:", "https:")):
            result = external_result(target, local)
        else:
            result = local_result(target)
        return (result, target)
    print("Fhish documentation links | " + datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"))
    print("Markdown (including references and tables), HTML/media, SVG, text logs and notices, PDF URI annotations, public URL fields in proof JSON.")
    print("GET follows redirects. Local files, line ranges and Markdown headings are checked against this checkout.")
    print("Explorer links also require the matching Diana record. Hash-routed app links share the app response.")
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(check, sorted(sources)))
    # Retry temporary service failures after the rest of the inventory has finished.
    # This gives a busy CDN more time than the short retries inside external_result.
    for index, (result, target) in enumerate(results):
        if not re.match(r"FAIL HTTP (429|5\d\d)\b", result):
            continue
        retry, _ = check(target)
        if retry.startswith("OK"):
            results[index] = (retry + " (rechecked after " + result[5:] + ")", target)
    for result, target in results:
        print(f"{result}\t{target}\t{', '.join(sorted(sources[target]))}")
    failures = sum(result.startswith("FAIL") for result, _ in results)
    local_runtime = sum(result == "LOCAL-RUNTIME" for result, _ in results)
    print(f"{len(files)} documents, {len(results)} distinct targets, {len(results)-failures-local_runtime} passed, {failures} failed, {local_runtime} local-runtime examples")
    return int(bool(failures))


if __name__ == "__main__":
    sys.exit(main())
