"""Validate /input bodies for the existing Diana ingress without restarting its containers."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json

SCHEME = "fhish-tfhe-zkv2-1"
LIMIT = 1024 * 1024


class Admission(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *_):
        pass  # Proofs and caller identifiers do not belong in access logs.

    def do_POST(self):
        if self.path != "/input":
            return self.reply(404, "Unknown route")
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, "Expected JSON")
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= LIMIT:
                return self.reply(413, "Invalid input size")
            body = json.loads(self.rfile.read(size))
        except (ValueError, RecursionError, TimeoutError):
            return self.reply(400, "Invalid input JSON")
        if not isinstance(body, dict) or body.get("scheme") != SCHEME:
            return self.reply(400, "Expected input proof scheme " + SCHEME)
        self.reply(200)

    def reply(self, status, error=None):
        body = json.dumps({"error": error}).encode() if error else b""
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "https://fhish-qorechain.vercel.app")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("address")
    parser.add_argument("port", type=int)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.address, args.port), Admission) as server:
        print(server.server_port, flush=True)
        server.serve_forever()
