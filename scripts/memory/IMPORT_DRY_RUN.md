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

### Shared paginated history extraction (backfill + daily incremental)

The shared extraction policy/schema lives at `src/lib/memory/openclaw/extraction-contract.json`; live capture imports its common rules, and the batch runner uses it for historical and daily pages. The model reviews a bounded whole conversation window for context, but only verified owner-authored user messages can support claims. Multi-turn claims cite each exact source message ID and verbatim excerpt. Assistant turns may resolve references but are never evidence. The validator checks roles, IDs, cited messages, and exact excerpts; the model remains responsible for semantic restraint and preserving uncertainty.

1. Retrieve one complete page through OpenClaw `sessions_history` using `conversationOnly: true` and `limit` up to 64. Save only that page privately (not a full transcript export). The runner rejects truncated/dropped/oversized pages and caps the serialized page at 64 KiB.
2. Render the actual shared model request (no Supabase call):

   ```sh
   python3 scripts/memory-import-history-batch.py history-page.json \
     --mode historical-backfill --render-extraction-request \
     --output /private/path/extraction-request.json
   ```

   The Gateway agent uses this request packet and returns extraction JSON matching its `output_contract`; `--render-extraction-request` does not invoke a model. Do not infer extraction output from assistant text.
3. Validate/process that page offline, or opt into RPC writes with `--write` and the existing environment credentials. The evidence group source key is deterministic from session plus supporting message IDs; its excerpt retains each exact quote with its ID. Strict migration-039 payload fingerprints reject retries that reuse a source key with changed data.
4. Advance only from a committed output file (`--checkpoint previous-output.json`). Backfill uses `olderCursor`/`nextOffset`; daily mode uses `newerCursor` or the most recent message anchor plus the transcript UUID. The result includes `next_history_request`. If the UUID is missing, daily mode emits an explicit resolution marker rather than pretending the anchor request is usable. The private checkpoint keeps only a bounded 128-message dedup window; stable SQL source keys make older exact replays safe. Pages with no candidate memories still checkpoint their verified owner turns.

Claims and relationships are separate RPC transactions. The runner withholds the page checkpoint after any failed write, and the next attempt must reuse the exact page and extraction. When relationship edges are present, both the CLI and OpenClaw tool preflight the relationship RPC before writing claims. On 2026-12-15, migrations 040 and 041 were applied transactionally to the configured database, with PostgREST notified to reload its schema cache. A real SQL rollback test caught migration 040's ambiguous `source_id` reference on edge insert; migration 041 renamed the PL/pgSQL variable. The repeat test then inserted one edge, inserted zero on exact retry, and confirmed zero source, claim, relationship, or entity rows after rollback. The Supabase migration ledger has no entries for 0040/0041 (nor 0038/0039); I did not fabricate ledger rows. The SQL was applied through the authorized direct Postgres connection because the Supabase CLI is not installed in this workspace. Reconcile the database's migration history through the approved migration workflow before a future `db push`. A REST RPC probe also resolved the endpoint and returned the expected `relationship source not found` validation error for a nonexistent source (HTTP 400), not `PGRST202`; it made no writes. The `--write` path requires `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`; a failed process does not create a committed checkpoint.

Synthetic fixtures cover page mechanics and retry behavior. In a one-page synthetic run, the history worker called the actual claim and relationship RPCs in one PostgreSQL transaction, then forced rollback; no source remained and the worker did not save its checkpoint. A separate one-page simulated daily run completed with zero candidate writes and an in-memory-only checkpoint. Native `sessions_history` was also called directly for a small owner iMessage page; it returned owner-attributed messages without truncation. That page contained no suitable durable memory candidate, so no live history was imported. These checks show that database RPC testing and bounded history reads do not require plugin installation. The plugin is only needed to expose the repository's new adapter as an active plugin tool; autonomous scheduled daily execution remains unconfigured, and no full backfill or schedule has been started. Daily incremental requests require a usable newer cursor or a transcript UUID plus the last owner-message anchor; missing anchor metadata is a fail-closed condition.
