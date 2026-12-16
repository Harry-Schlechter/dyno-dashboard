#!/usr/bin/env python3
"""Hybrid memory search: local query embedding + keyword fusion (RPC memory_search_hybrid).
Usage: ~/.openclaw/embeddings/venv/bin/python scripts/memory/hybrid_search.py "who supports Sydney financially" [--limit 10] [--json]"""
import argparse, json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from embed_common import MODEL, rpc, get_model


def search(query, limit=10, model=None):
    model = model or get_model()
    emb = list(map(float, next(iter(model.query_embed([query])))))
    return rpc("memory_search_hybrid", {"p_query": query, "p_embedding": "[" + ",".join(f"{x:.6f}" for x in emb) + "]", "p_limit": limit, "p_model": MODEL})


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("query"); ap.add_argument("--limit", type=int, default=10); ap.add_argument("--json", action="store_true")
    a = ap.parse_args(); rows = search(a.query, a.limit)
    if a.json: print(json.dumps(rows, indent=1))
    else:
        for r in rows: print(f"{r['score']:.4f} [{r['via']}] {(r['occurred_at'] or '')[:10]} {r['claim'][:140]}")
