# Memory import dry-run groundwork

The inventory and preview scripts are offline. The bounded history batch runner below can prepare a page offline or execute approved-by-owner backfill writes when explicitly invoked with `--write`; no scheduled job is part of this workflow.

## Inventory

`python3 scripts/memory-import-dry-run.py ARCHIVE_DIR --output /tmp/archive-inventory.json` emits relative-path source keys, file URIs, byte counts, SHA-256 fingerprints, and exact-byte duplicate *candidates*. It does not print or parse transcript text. Identical hashes are a review signal, not an instruction to merge: separate conversations can contain identical bytes. Semantic deduplication is intentionally not attempted.

## One-turn candidate preview

`python3 scripts/memory-import-extract-dry-run.py SOURCE.jsonl --line N --label 'SAMPLE ONLY' --claim '...' --uncertainty '...'` previews exactly one user-authored JSONL record. Candidate wording is explicitly supplied by a human; the script anchors it to the source message ID, line, timestamp, file hash, excerpt hash, and verbatim evidence. The output always sets `import_eligible: false`, `write_payload: null`, and zero writes. Questions/presuppositions must not be elevated to facts without corroboration.

The SQL schema has `memory_claims.confidence real` (nullable, 0–1), but the current `MemoryImport`/`ingestMemory` adapter and `memory_write` RPC do not accept or write confidence; there is no textual uncertainty field. Do not adapt or send this preview to those writers by dropping review fields. A future approved writer needs an explicit policy for numeric confidence and retained uncertainty/evidence notes.

## Coverage reconciliation (2026-12-15)

The legacy archive currently located at `domains/maintenance/archive/legacy-main-agent/old-sessions` contains 115 regular files: 107 JSONL, 2 JSON, 3 `.395z`, 1 `.852z`, and 2 `.tmp`. Its sibling `old-agent-config` directory has 2 JSON files. These are a filesystem census, not proof that all conversations are represented or readable. The previously noted counts (20 Markdown exports and a separate archive of 31 JSONL + 16 JSON) describe other/partial inputs and do not match this legacy directory; keep these sources separate during reconciliation. The inventory script walks regular files irrespective of extension, so compressed/temp artifacts are fingerprinted as opaque bytes, not parsed.

A bounded initial sample of user-role records in the legacy session archive surfaced cron/reminder prompts, not a clear human direct-chat exchange. Therefore this archive is not yet a suitable source for the requested grounded direct-chat extraction sample. Locate and identify the intended direct-chat export before selecting a candidate; do not broaden into transcript bulk import. The present work remains preview-only: no claims extracted, database writes, or schema changes.

## OpenClaw direct-chat history source

The live OpenClaw session index/history APIs are a separate source from the legacy maintenance archive. `sessions_search` located the owner’s direct iMessage session (`agent:general:imessage:direct:+15168169670`); `sessions_history` returned 224 messages for that session and exposed stable message IDs, channel transport IDs, timestamps, sender ownership, and transcript positions. Search reports one archived chat excluded from its results. A directory census of the general agent's `sessions` folder found 154 regular files, including 130 deleted/compressed transcript artifacts and one reset JSONL; this folder count is not equivalent to searchable-history coverage.

`preview_history_message` now previews exactly one message returned by session history and preserves the session key/ID, message and transport IDs, timestamp, channel, transcript source/position, and excerpt hash. It requires a user role and positive `senderIsOwner: true` attribution, caps the evidence at 4,000 characters, and always returns `import_eligible: false` with no write payload. Tests cover provenance, owner-attribution rejection, approval binding, and dedup review. A reviewed private sample was an owner-authored iMessage turn on 2026-12-10 UTC; adjacent user text conflicted on the cancellation date, so the candidate keeps that discrepancy and missing year/time-zone explicit. It is only a dry-run candidate, not an imported memory.


Three genuine direct-chat records were manually reviewed (two interface/notification preferences and one booking update). Candidate claims were limited to the owner-authored requests/reports; assistant statements were not treated as user evidence. The booking sample stays unapproved because adjacent user turns conflict on the cancellation cutoff. These reviews were ephemeral, not transcript exports or persisted candidates.

### Explicit review to writer-payload flow

1. Use OpenClaw history to retrieve exactly one user message; save that one message JSON privately. Do not export a full session.
2. Create a preview (private output, exclusive create, mode 0600):

   ```sh
   python3 scripts/memory-import-history-preview.py one-message.json \
     --session-key 'agent:general:imessage:direct:…' --session-id SESSION_ID \
     --claim 'Human-authored candidate wording' --uncertainty 'Known limits' \
     --label 'SAMPLE ONLY' --output /private/path/preview.json
   ```

3. A reviewer prepares approval JSON containing exactly `decision: "approve"`, that preview's `source.source_key`, `source.excerpt_sha256`, and the unchanged `candidate.claim` as `approved_claim`. Any edit requires a fresh review. Do not approve if uncertainty cannot be expressed safely in the claim: the current writer has no uncertainty/confidence columns.
4. Build the writer-compatible payload without contacting Supabase:

   ```sh
   python3 scripts/memory-import-review.py /private/path/preview.json \
     --approval /private/path/approval.json --output /private/path/memory-write.json
   ```

The output matches the existing `memory_write` payload contract (source type `import`, stable source key, verbatim excerpt, occurred_at when available, one claim). Output is private, mode 0600, and cannot overwrite an existing file. Exact source-key and excerpt-hash duplicates are flagged for review only; no semantic deduplication or automatic merge/drop occurs. This is payload preparation only: no database connection, RPC invocation, transaction, or rollback is implemented or exercised. Applying a payload still requires a separately authorized ingestion step.

### Bounded paginated history backfill

`scripts/memory-import-history-batch.py` processes one complete OpenClaw `sessions_history` response at a time (maximum 64 messages / 64 KiB) plus a separate JSON extraction array. The extraction array has one item per message ID and one or more candidate claims, each carrying a verbatim `evidence_excerpt`; unverified owners, non-user turns, absent message IDs, evidence not present in the exact source turn, and incomplete/truncated pages are rejected. This verifies provenance and exact quotation, not the semantic truth of a model-generated claim; extraction must stay conservative and preserve uncertainty in claim wording because the memory schema has no uncertainty field.

Use stable message IDs and the returned `checkpoint_proposal`/`olderCursor` to continue page by page. A checkpoint is committed only after every source’s claim RPC and any relationship RPC return successfully. The write path is opt-in (`--write`) and requires `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`; otherwise output is dry-run only. The source key is deterministic per session/message, so replaying an uncheckpointed page after a partial failure relies on `memory_write` strict source-payload idempotency and the relationship writer’s unique source-edge index. Claims and relationships are separate RPC transactions: an edge failure can leave its source/claims committed, but the checkpoint remains withheld and retry is safe only with the exact same claim payload. A changed payload for the same source key is rejected by the strict fingerprint.

Synthetic tests cover multi-message pages, overlapping/replayed messages, strict quote/owner checks, and claim-success/edge-failure retry with checkpoint withholding. They exercise runner behavior using a fake RPC, not a live Postgres transaction or database rollback. A live rollback test requires a reachable isolated Supabase/Postgres test database and the migrations applied; none is performed by the default test suite. The runner processes supplied history pages and extractions; it does not call `sessions_history`, run an LLM, or schedule a daily job.
