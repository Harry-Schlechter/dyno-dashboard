"""Tiny persistent local embedding server for the live memory-search tool.

Loads mxbai-embed-large-v1 once at startup, then serves single-query
embeddings over localhost HTTP so Node/TypeScript callers (the dyno-memory
plugin) avoid the multi-second cold-start cost of loading the ONNX model on
every search call. Not exposed outside localhost; no auth needed for a
loopback-only dev tool used by a same-machine process.
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from embed_common import MODEL, DIM, get_model  # noqa: E402

PORT = 8711
model = get_model()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # keep stdout quiet; this runs as a long-lived background daemon

    def _json(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"status": "ok", "model": MODEL, "dim": DIM})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/embed":
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length) or b"{}")
            text = body.get("text")
            if not isinstance(text, str) or not text.strip():
                self._json(400, {"error": "text must be a non-empty string"})
                return
            vector = list(next(iter(model.embed([text.strip()]))))
            self._json(200, {"embedding": [float(x) for x in vector], "model": MODEL, "dim": DIM})
        except Exception as exc:  # noqa: BLE001 - report to caller, keep server alive
            self._json(500, {"error": str(exc)})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"embedding server ready on 127.0.0.1:{PORT} (model={MODEL}, dim={DIM})", flush=True)
    server.serve_forever()
