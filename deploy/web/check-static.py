"""Read the public site as an HTML-only crawler. Usage: python3 check-static.py ORIGIN"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
import subprocess
import sys
from urllib.parse import urlsplit
from xml.etree.ElementTree import fromstring

origin = sys.argv[1].rstrip("/")
canonical_origin = "https://fhish-qorechain.vercel.app"


def fetch(path):
    response = subprocess.check_output(["curl", "--silent", "--show-error", "--fail", "--location",
                                        "--max-time", "45", "--retry", "2", "--write-out", "\n%{http_code}",
                                        origin + path])
    body, status = response.rsplit(b"\n", 1)
    assert status == b"200", (path, status)
    return body


class Page(HTMLParser):
    def __init__(self, body):
        super().__init__()
        self.links = []
        self.parts = []
        self.heading = []
        self.in_heading = False
        self.article = []
        self.in_article = False
        self.current_link = None
        self.description = self.canonical = None
        self.meta = {}
        self.scripts = 0
        self.feed(body.decode("utf-8"))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "a":
            self.links.append(a.get("href", ""))
            if a.get("aria-current") == "page":
                self.current_link = a["href"]
        if tag == "article":
            self.in_article = True
        if tag == "h1":
            self.in_heading = True
        if tag == "script":
            self.scripts += 1
        if tag == "meta":
            key = a.get("property") or a.get("name")
            if key and key.startswith(("og:", "twitter:")):
                assert key not in self.meta, key
                self.meta[key] = a["content"]
        if tag == "meta" and a.get("name") == "description":
            self.description = a["content"]
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a["href"]

    def handle_endtag(self, tag):
        if tag == "article":
            self.in_article = False
        if tag == "h1":
            self.in_heading = False

    def handle_data(self, data):
        self.parts.append(data)
        if self.in_article:
            self.article.append(data)
        if self.in_heading:
            self.heading.append(data)


def inspect(path):
    body = fetch(path)
    page = Page(body)
    assert page.heading and page.description and page.canonical == canonical_origin + path, path
    assert all(page.links), path
    return page, {"path": path, "http": 200, "bytes": len(body), "sha256": sha256(body).hexdigest(),
                  "heading": " ".join(" ".join(page.heading).split())}


sitemap = fromstring(fetch("/sitemap.xml"))
locations = [el.text for el in sitemap.findall("{*}url/{*}loc")]
assert all(url.startswith(canonical_origin + "/") for url in locations)
paths = [urlsplit(url).path for url in locations]
assert len(set(paths)) == len(paths) and {"/", "/docs/", "/docs/watchtower/", "/proof"} <= set(paths)
with ThreadPoolExecutor(max_workers=4) as pool:
    pages = dict(zip(paths, pool.map(inspect, paths)))
landing, docs, proof = (pages[path][0] for path in ("/", "/docs/", "/proof"))
proof_slash = Page(fetch("/proof/"))
for page in (landing, docs, proof, proof_slash):
    assert page.meta["og:title"] and page.meta["og:description"] == page.description
    assert page.meta["og:url"] == page.canonical and page.meta["og:image"] == canonical_origin + "/featured.jpg"
    assert page.meta["twitter:card"] == "summary_large_image"
assert proof_slash.meta == proof.meta
run = json.loads(fetch("/proof/latency-diana.json"))["measurement"]
for page in (landing, proof, proof_slash):
    text = "".join(page.parts)
    assert "No-wallet payment · Batch 89" in text
    for stamp in [run["clickedAt"], *(run[k]["time"] for k in ("order", "batch", "final", "privateRead")), run["decrypt"]["openedAt"]]:
        assert stamp[11:23] in text, stamp
    assert all(run[k]["explorer"] in page.links for k in ("order", "batch", "privateRead"))
    assert run["inputAdmission"]["inputs"][0]["soundness"] in text
    assert "126.987 s" in text and "/proof/latency-diana.json" in page.links
assert fetch("/featured.jpg").startswith(b"\xff\xd8\xff")
topics = {href for href in docs.links if href.startswith("/docs/") and "#" not in href}
doc_paths = {path for path in paths if path.startswith("/docs/")}
assert topics == doc_paths and len(doc_paths) > 1
assert all(pages[path][0].current_link == path and pages[path][0].article for path in doc_paths)
assert len({tuple(pages[path][0].article) for path in doc_paths}) == len(doc_paths)
notice = ("TFHE (LWE), ML-DSA-87 and ML-KEM-1024 are the post-quantum layers. "
          "Input proofs use classical pairings. One operator runs all three testnet committee nodes.")
for page in (landing, docs):
    assert " ".join(page.parts).count(notice) == 1
    assert "/proof/input-verifier-diana.json" in page.links and "/proof" in page.links
assert "How Fhish runs" in docs.parts and "/proof" in docs.links
assert proof.scripts == 0 and "/proof/input_proof.mjs" in proof.links
assert {"/api/fhish/watchtower/status", "/api/fhish/status", "/api/fhish/batch/88",
        "/proof/settlement-recovery-payment-diana.json", "/proof/dealer-transcript-diana.json"} <= set(proof.links)
assert "Batch 88 payment" in proof.parts and "Diana contract addresses" in proof.parts
assert "0x36ad90ac4563ba2a4fabe043a36c11b528e1f38372f385c253d1fc5cc6d645d3" in proof.parts
assert any("FBAFFA4F34507BD4" in href for href in proof.links)
assert any("F3E425D55453F058" in href for href in proof.links)
assert any("AB67090C917D1821" in href for href in proof.links)
published = json.loads(fetch("/proof/rdk-67-native-calldata.json"))
payload = fetch("/proof/rdk-67-payload.bin")
assert len(payload) == 736 and "0x" + sha256(payload).hexdigest() == published["payloadSha256"]
assert len(published["messages"]) == 2
assert "input proof: tfhe-rs compact-PKE (pairing, classical)" in "".join(Page(fetch("/payment/")).parts)
receipt = json.loads(fetch("/payment/transaction.json"))["publicSettlement"]
assert [i["seq"] for i in receipt["inputs"]] == [26, 33]
assert all(i["inputProof"] == "input proof: legacy ciphertext attestation only" for i in receipt["inputs"])
slashless = fetch("/docs")
assert sha256(slashless).hexdigest() == pages["/docs/"][1]["sha256"]
print(json.dumps({"result": "PASS", "origin": origin, "checkedAt": datetime.now(timezone.utc).isoformat(),
                  "transport": "curl GET, HTML parsed without JavaScript", "sitemapPages": len(paths),
                  "documentationPages": len(doc_paths), "proofPageScripts": proof.scripts,
                  "pages": [pages["/"][1], dict(pages["/docs/"][1], path="/docs"), pages["/proof"][1]]}, indent=2))
