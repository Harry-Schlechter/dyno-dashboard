#!/usr/bin/env python3
"""Embed every active memory claim that lacks an up-to-date embedding (idempotent, resumable; safe to run daily).
Run with the venv: ~/.openclaw/embeddings/venv/bin/python scripts/memory/embed_sync.py [--limit N] [--batch 64]
Claims whose text changed get re-embedded (content_hash mismatch) and the stale row is replaced."""
import argparse, sys, time
sys.path.insert(0, __import__("os").path.dirname(__file__))
from embed_common import MODEL, DIM, rpc, get_model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=100000, help="max claims to embed this run")
    ap.add_argument("--batch", type=int, default=64)
    a = ap.parse_args()
    model, done, t0 = None, 0, time.time()
    while done < a.limit:
        rows = rpc("memory_claims_needing_embeddings", {"p_model": MODEL, "p_limit": min(a.batch, a.limit - done)})
        if not rows:
            break
        model = model or get_model()
        vecs = [list(map(float, v)) for v in model.passage_embed([r["claim"] for r in rows])]
        assert all(len(v) == DIM for v in vecs), "unexpected embedding dimension"
        items = [{"claim_id": r["claim_id"], "model": MODEL, "content_hash": r["content_hash"], "embedding": v} for r, v in zip(rows, vecs)]
        out = rpc("memory_upsert_embeddings", {"p_items": items})
        done += len(rows)
        print(f"embedded {done} (inserted {out['inserted']}) in {time.time()-t0:.0f}s", flush=True)
        if out["inserted"] == 0:
            print("no rows inserted; stopping to avoid a loop", file=sys.stderr); sys.exit(2)
    left = rpc("memory_claims_needing_embeddings", {"p_model": MODEL, "p_limit": 1000})
    print(f"done: {done} embedded this run, {len(left)}{'+' if len(left) == 1000 else ''} still pending")


if __name__ == "__main__":
    main()
