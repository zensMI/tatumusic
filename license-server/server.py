#!/usr/bin/env python3
"""Minimal license validation server for TatuMusic Pro (local development only).

Stdlib only. Run: python3 server.py
Keys are read from keys.json ({"keys": ["TM-..."]}).
Validation uses POST /validate with JSON body {"key": "TM-..."}; the key is never
placed in the URL. This server listens on 127.0.0.1 without TLS and has only a
basic in-memory rate limit. Do not expose it to the network.
"""
import json
import os
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

PORT = int(os.environ.get("PORT", "8080"))
KEYS_FILE = os.environ.get("KEYS_FILE", "keys.json")
MAX_BODY = 4096
RATE_WINDOW_SEC = 60
RATE_MAX = 30
_recent = defaultdict(deque)


def load_keys():
    if not os.path.exists(KEYS_FILE):
        return set()
    with open(KEYS_FILE) as f:
        data = json.load(f)
    return set(str(k).strip() for k in data.get("keys", []) if str(k).strip())


def rate_limited(ip):
    now = time.monotonic()
    q = _recent[ip]
    while q and now - q[0] > RATE_WINDOW_SEC:
        q.popleft()
    if len(q) >= RATE_MAX:
        return True
    q.append(now)
    return False


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload, extra_headers=None):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def _invalid(self):
        self._send(
            200,
            {
                "valid": False,
                "edition": "core",
                "message": "Licença rejeitada pelo servidor. Modo Core.",
            },
        )

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self._send(200, {"ok": True})
            return
        if parsed.path == "/validate":
            self._send(405, {"error": "use POST /validate with JSON body"}, {"Allow": "POST"})
            return
        self._send(404, {"error": "not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/validate":
            self._send(404, {"error": "not found"})
            return
        client_ip = self.client_address[0]
        if rate_limited(client_ip):
            self._send(429, {"error": "too many requests"}, {"Retry-After": "60"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            self._send(413, {"error": "payload too large"})
            return
        try:
            body = self.rfile.read(length)
            data = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send(400, {"error": "invalid json"})
            return
        key = data.get("key") if isinstance(data, dict) else None
        key = key.strip() if isinstance(key, str) else ""
        if not key or len(key) > 128:
            self._invalid()
            return
        if key in load_keys():
            self._send(
                200,
                {"valid": True, "edition": "pro", "message": "Licença Pro ativa."},
            )
        else:
            self._invalid()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    httpd = HTTPServer(("127.0.0.1", PORT), Handler)
    print(f"License server listening on http://127.0.0.1:{PORT}")
    httpd.serve_forever()
