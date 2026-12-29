#!/usr/bin/env python3
"""Minimal license validation server for TatuMusic Pro.

Stdlib only. Run: python3 server.py
Keys are read from keys.json ({"keys": ["TM-..."]}).
"""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

PORT = int(os.environ.get("PORT", "8080"))
KEYS_FILE = os.environ.get("KEYS_FILE", "keys.json")


def load_keys():
    if not os.path.exists(KEYS_FILE):
        return set()
    with open(KEYS_FILE) as f:
        data = json.load(f)
    return set(data.get("keys", []))


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/validate":
            qs = parse_qs(parsed.query)
            key = (qs.get("key") or [""])[0].strip()
            keys = load_keys()
            if key and key in keys:
                self._send(200, {"valid": True, "edition": "pro", "message": "Licença Pro ativa."})
            else:
                self._send(200, {"valid": False, "edition": "core", "message": "Licença rejeitada pelo servidor. Modo Core."})
            return
        if parsed.path == "/health":
            self._send(200, {"ok": True})
            return
        self._send(404, {"error": "not found"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    httpd = HTTPServer(("127.0.0.1", PORT), Handler)
    print(f"License server listening on http://127.0.0.1:{PORT}")
    httpd.serve_forever()
