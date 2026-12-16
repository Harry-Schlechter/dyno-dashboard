"""Shared helpers for the local embedding pipeline (model locked 2026-12-16: mixedbread-ai/mxbai-embed-large-v1, 1024-d, fastembed/ONNX, no API)."""
import json, os, urllib.request

MODEL = "mixedbread-ai/mxbai-embed-large-v1"
DIM = 1024
ENV_PATH = os.environ.get("OPENCLAW_ENV", "/Users/dyno/openclaw/.env")


def load_env():
    if not os.path.exists(ENV_PATH):
        return
    for line in open(ENV_PATH):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


def rpc(name, payload, timeout=120):
    """POST a PostgREST RPC with the service key. Never prints credentials; errors carry the server message only."""
    load_env()
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/rpc/" + name
    key = os.environ["SUPABASE_SERVICE_KEY"]
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), method="POST",
                                 headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=timeout))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"rpc {name} failed: HTTP {e.code} {e.read().decode()[:300]}") from None


def get_model():
    from fastembed import TextEmbedding
    return TextEmbedding(model_name=MODEL)
