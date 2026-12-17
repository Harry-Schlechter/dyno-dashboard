#!/usr/bin/env python3
"""
Tailnet-only static file server for agent-generated artifacts.

Serves self-contained HTML files from ~/.openclaw/artifacts/ at
http://<tailnet-ip>:8712/<filename>.html — reachable only from devices on
the Tailscale tailnet, since the server binds only to the mini’s tailnet IPv4 address. The agent writes/overwrites files in that directory directly
(no filesystem sandbox restricts this); this server's only job is to serve
them, plus a tiny JSON index at /index so a gallery page (or you) can list
what's there without reading the directory over SSH.

No write endpoint by design — writing is the agent's own file-write tool,
this process is read-only and dumb on purpose.
"""
import http.server
import json
import os
import socketserver
from datetime import datetime, timezone
from pathlib import Path

ARTIFACTS_DIR = Path(os.path.expanduser("~/.openclaw/artifacts"))
PORT = 8712
BIND_ADDRESS = "100.102.2.62"

ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)


class ArtifactHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ARTIFACTS_DIR), **kwargs)

    def do_GET(self):
        if self.path == "/index" or self.path == "/index/":
            self._serve_index()
            return
        super().do_GET()

    def _serve_index(self):
        entries = []
        for f in sorted(ARTIFACTS_DIR.glob("*.html")):
            stat = f.stat()
            entries.append({
                "id": f.stem,
                "filename": f.name,
                "size_bytes": stat.st_size,
                "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            })
        body = json.dumps({"artifacts": entries}, indent=2).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        pass  # keep launchd log quiet; nothing here is sensitive enough to need per-request logs


if __name__ == "__main__":
    with socketserver.TCPServer((BIND_ADDRESS, PORT), ArtifactHandler) as httpd:
        print(f"Serving {ARTIFACTS_DIR} on {BIND_ADDRESS}:{PORT}")
        httpd.serve_forever()
