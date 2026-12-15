# Memory import dry-run groundwork

These scripts do not connect to Supabase and do not import memory.

## Inventory

`python3 scripts/memory-import-dry-run.py ARCHIVE_DIR --output /tmp/archive-inventory.json` emits relative-path source keys, file URIs, byte counts, SHA-256 fingerprints, and exact-byte duplicate *candidates*. It does not print or parse transcript text. Identical hashes are a review signal, not an instruction to merge: separate conversations can contain identical bytes. Semantic deduplication is intentionally not attempted.

## One-turn candidate preview

`python3 scripts/memory-import-extract-dry-run.py SOURCE.jsonl --line N --label 'SAMPLE ONLY' --claim '...' --uncertainty '...'` previews exactly one user-authored JSONL record. Candidate wording is explicitly supplied by a human; the script anchors it to the source message ID, line, timestamp, file hash, excerpt hash, and verbatim evidence. The output always sets `import_eligible: false`, `write_payload: null`, and zero writes. Questions/presuppositions must not be elevated to facts without corroboration.

The SQL schema has `memory_claims.confidence real` (nullable, 0–1), but the current `MemoryImport`/`ingestMemory` adapter and `memory_write` RPC do not accept or write confidence; there is no textual uncertainty field. Do not adapt or send this preview to those writers by dropping review fields. A future approved writer needs an explicit policy for numeric confidence and retained uncertainty/evidence notes.

The archive inventory is partial (20 Markdown exports; a separate legacy import archive contains 31 JSONL and 16 JSON files). Counts/hashes do not prove coverage, semantic duplication, or eligibility. No bulk transcript copying, semantic extraction, database write, or schema change is included here.
