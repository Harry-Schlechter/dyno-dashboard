# Dyno memory interface

The least-coupled read/write interface is the app's existing authenticated
Supabase client and `src/lib/memory/{ingest,query}.ts`. Keep all calls under a
user session; do not pass a service-role client or expose its key to Dyno. RLS
on `memory_*` tables scopes rows to `auth.uid()`.

## Invocation contract

Within a trusted OpenClaw plugin/tool or server-side adapter that has obtained
the user's authenticated Supabase client, import `ingestMemory` and
`parseMemoryImport` for writes, and `searchMemory` / `recentMemory` for reads:

```ts
import { ingestMemory, parseMemoryImport } from './src/lib/memory/ingest';
import { searchMemory, recentMemory } from './src/lib/memory/query';
const rows = await searchMemory(authenticatedSupabase, 'wedding venue', 10);
const latest = await recentMemory(authenticatedSupabase, 10);
const result = await ingestMemory(authenticatedSupabase, parseMemoryImport(JSON.stringify({
  source_type: 'manual', source_key: 'dyno:example-001', title: 'Example',
  claims: [{ claim: 'Synthetic example only' }]
})));
```

This repo is a React dashboard; the browser auth session is not transferred
to the Gateway. A separately packaged native OpenClaw plugin now provides the
agent-facing adapter, using the configured fixed-owner service-role path. The
plugin was verified installed/enabled in the live OpenClaw registry on
2026-12-15; live `memory_write`, `memory_search`, and `memory_recent` calls
were exercised with one clearly marked synthetic test record. This does not
make the dashboard's browser session available to the Gateway, nor establish
that historical conversation data has been imported.

Search is lexical PostgreSQL full-text search on active claims; vector search
is not available until the pgvector migration is reviewed/applied and a safe
embedding pipeline exists. Source converters currently wrap each chosen file's
entire content as one claim; they preserve source provenance but do not extract
individual events or facts.

Synthetic tests: `CI=true npm test -- --watchAll=false --runInBand src/lib/memory`.



## Automatic conversation capture (opt-in, current-turn)

The native plugin can now register a `before_prompt_build` hook while constructing `memory_write`. On user-triggered turns, it injects short selection rules directly into the same active conversation; Dyno silently writes only durable, source-backed owner claims before replying. It does not export a transcript or require approval for every message. Claims attach to existing graph entities through `entity_name`; the current writer does not create typed relationship edges.

Capture is off unless `autoCaptureSessionKeys` contains exact private direct-session keys. This avoids recording group/other-user conversations by accident. Configure the allowlist for the intended owner-only sessions after plugin install approval; the manifest requests read-only conversation access. The source key combines session and native current-message ID, so retrying one admitted turn is idempotent. The hook skips turns without a stable ID or an allowlisted session. It is model-guided selection, not a deterministic classifier; verify its runtime behavior and tool policy before enabling.

Historical migration and daily review now share the same extraction contract and page-processing/write path. The approved design is a daily job for broad coverage of chats and selected documents, with live writes retained for important or explicitly requested memories. The live hook remains opt-in and turn-scoped; it is not the daily job. The backfill/daily worker is not yet scheduled, and no historical transcript batch was imported.

## Approved hybrid extraction and ingestion plan (2026-12-15)

`src/lib/memory/openclaw/extraction-contract.json` is the shared policy/schema: the live `autoCapture` context imports its durable-memory rules, and `scripts/memory-import-history-batch.py` renders the same rules plus a multi-turn evidence contract for history pages. Backfill and daily incremental processing use the same `prepare_page` validation, source-key generation, `memory_write` payloads, relationship preflight, and checkpoint format. The model receives verified speaker/message IDs and the full bounded conversation window for context; only owner-authored user turns may be evidence. Multi-turn claims cite each exact supporting user message, and the database source excerpt retains each quote with its message ID. The model is the extractor; the code verifies speaker provenance and exact excerpts, not claim semantics.

Source pagination uses the native `sessions_history` response. Historical mode continues with `olderCursor` (or `nextOffset` when a cursor is absent); daily mode uses `newerCursor`, falling back to a `messageId` anchor when the transcript UUID is available. `next_history_request` returns the next native-tool request. The Gateway agent must fetch that page and feed it through the same renderer/validator; no raw transcript-file scanning is used. Checkpoints are session- and mode-scoped and retain a bounded recent ID window; deterministic source keys and migration 039 payload fingerprints make exact replay safe beyond that window. A page checkpoint is accepted only after every claim and relationship RPC acknowledges. On a partial RPC failure, preserve and retry the same extraction/page; do not advance the cursor or change the payload for an existing source key.

`scripts/memory/gateway_worker.py` provides a tested injectable Python worker core. The newer `src/lib/memory/openclaw/gatewayAgentTurn.ts` adds the native agent-turn orchestration, documented host-model binding, RPC writer adapter, and persistent local checkpoint store described below. Neither component is installed as a scheduler or running as an autonomous history import; no daily run is active.

### Live Gateway adapter status (2026-12-15)

`src/lib/memory/openclaw/gatewayAgentTurn.ts` implements the page worker: `bindOpenClawAgentTurn` binds native history/model ports; `prepareGatewayHistoryPage` enforces owner-user/verbatim evidence and stable source keys; `bindMemoryRpcWriter` preflights `memory_write_relationships` before claims in an edge-bearing page; and `createFileCheckpointStore` stores only scoped cursor/message-ID metadata. The new `runGatewayHistoryDryRun` is a supported agent-tool bridge: the admitted agent first calls native `sessions_history`, then passes that bounded response to `memory_history_dry_run`; the tool uses plugin execution context `api.runtime.llm.complete`, rejects pages over 80 KiB, and returns planned source keys without invoking the DB writer or saving a checkpoint. Its writer/checkpoint adapters fail closed. The tool is now in the source plugin manifest, but the active Gateway still loads the previously installed archive from `~/.openclaw/extensions/dyno-memory`; runtime inspection shows only `memory_recent`, `memory_search`, and `memory_write`. Updating the installed plugin/accepted tool surface is required before a live Gateway agent can call it. No scheduler or recurring job was created.

Synthetic verification for the orchestration adapter: 7 CRA/Jest tests cover host-model port binding, the fail-closed history dry-run bridge, evidence-owner validation, no checkpoint on failed/partial writes, private checkpoint persistence/scope fencing, and RPC preflight-before-claim behavior. `npx tsc --noEmit` and `openclaw plugins build --root src/lib/memory/openclaw --check` pass. A native `sessions_history` read returned one bounded current-session row without truncation; contents were not printed or persisted. The live Gateway plugin is still the prior installed archive, so no end-to-end model invocation through the new tool has yet run.

The current CLI is a one-page processor/prompt renderer, not a scheduler or autonomous Gateway-history fetcher. A future native OpenClaw cron `agentTurn` should enumerate admitted owner sessions and explicitly selected documents, page through each source, call the shared extraction request, and persist one checkpoint per source. The document adapter, source selection UX, checkpoint store for multiple sessions/documents, and cron job configuration are not implemented. No daily run or schedule is claimed.

### Verification and live migration boundary

Synthetic runner tests cover multi-turn evidence groups, exact evidence rejection, assistant/non-owner exclusion, empty pages, overlapping/replayed pages, older/newer cursor requests, checkpoint mode/session fencing, and relationship partial-failure retry. An additional transient run used two genuine owner-authored turns from the current iMessage conversation plus the intervening assistant turn as context; the resulting two-message evidence group and in-memory checkpoint passed through the validator/fake RPC. No raw transcript was stored in the repository, and that run made no database request.

A live `memory_write` rollback probe for migration 039 returned a source ID under PostgREST `Prefer: tx=rollback`; a follow-up read found no source row, verifying the probe did not persist. Migration 040's `memory_write_relationships` RPC returned PostgREST `PGRST202` (not exposed in the current schema cache), so it is not currently usable. A repeat read-only PostgREST RPC preflight on 2026-12-15 returned HTTP 404 `PGRST202`: `public.memory_write_relationships` with named parameters `p_relationships, p_source_key, p_source_type` was not found in the schema cache. Local migration 040 defines the same function/argument names as the caller, so a local signature mismatch is not indicated. The service-role URL/key are available, but `DATABASE_URL` is absent and `psql` has no configured remote connection (it attempted the local `/tmp/.s.PGSQL.5432` socket and failed); therefore the remote migration ledger and `pg_proc` cannot be queried, and unapplied migration versus stale PostgREST schema cache remains unresolved. Do not attempt graph writes until the function is exposed. Both the CLI and live OpenClaw tool now preflight the relationship RPC before writing claims, so an unavailable migration fails before creating claim sources. Migration 040 remains a committed PR file, not an applied migration. No historical ingestion, document review, or cron run/schedule occurred.

Additional local tooling check on 2026-12-15: the Supabase CLI is not installed (`command -v supabase` returned no executable), there is no `supabase/` project/link directory in this checkout, `DATABASE_URL` and CLI `SUPABASE_ACCESS_TOKEN` are absent, and no CLI access-token/profile files were present. The existing shell environment does have `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` configured (values were not displayed). The active plugin's read-only `memory_recent(limit: 1)` tool also returned successfully; the result contents were intentionally not captured. This confirms application RPC read access but does not provide a SQL/migration-ledger interface. Using the existing history-batch RPC client, a **read-only sentinel preflight** called `memory_write_relationships` with a nonexistent sentinel source key and an empty edge list; it returned HTTP 404 `PGRST202`, saying the function signature is absent from the PostgREST schema cache. Per migration 040, the sentinel raises `relationship source not found` before any insert when installed; this observed schema-cache error prevented entering the function. No claim/relationship import or persistent database change was attempted. The CLI still cannot report project-link identity or migration ledger; unapplied migration versus schema-cache lag remains unresolved.

## Native plugin and session-provider progress

The repository includes an OpenClaw native plugin entry at `src/lib/memory/openclaw/plugin.ts` using the host `defineToolPlugin` API, TypeBox schemas, and a source entry declared in the package metadata. It registers `memory_recent`, `memory_search`, `memory_write`, and the new dry-run-only `memory_history_dry_run` agent bridge. The active installed archive still exposes only the original three tools until the updated plugin surface is accepted and loaded. This plugin currently uses the existing Supabase service-role credential and hard-codes the single owner; reads and writes do not accept an owner argument. Migration `037_memory_owner_read_rpc.sql` moves reads to fixed-owner database functions. Read-only inspection of the connected Supabase migration ledger on 2026-12-15 confirmed versions `0036 second_brain_write_rpc` and `0037 memory_owner_read_rpc` are applied.

**Important residual risk:** OpenClaw documents that native plugins run in-process and are not sandboxed; tool allowlists limit which agent can invoke a tool, but do not isolate plugin credentials from other trusted in-process code. Supabase `service_role` bypasses RLS and retains broad project privileges, so the fixed-owner RPCs are defense-in-depth for this plugin's normal call path, NOT database-enforced limits against a compromised plugin or leaked service key. Keep this plugin trusted, use a private single-owner Gateway and strict tool policy, and store the service key only in the trusted host environment. A true DB-side least-privilege guarantee requires using a signed authenticated user's JWT plus anon key and `auth.uid()` RLS (the existing RLS adapter supports this), with an operator-provisioned user session. No supported OpenClaw-owned Supabase session binding/token was available here. Do not claim the service-key configuration has RLS isolation.

`src/lib/memory/openclaw/session.ts` implements refresh-token rotation and the secret-store interface with single-flight refresh, but does not itself persist tokens. `src/lib/memory/rlsAdapter.ts` is a PostgREST adapter that enforces user JWT shape and uses the public anon key, leaving authorization to Supabase RLS. These pieces are covered by synthetic tests, but there is no supported OpenClaw secret-store binding, interactive sign-in/bootstrap, or composition that supplies a real user-scoped writer. No token is present in repo config/environment, so end-to-end auth cannot be activated without inventing a credential flow.

The adapter's automated tests use synthetic tokens and mocked fetch/host registration; they do not contact Supabase or provision a session. Separate live verification on 2026-12-15 wrote one explicitly synthetic test claim through `memory_write`, found it through `memory_search` and `memory_recent`, and confirmed the claim/source rows by ID using a read-only Supabase query. That test record remains in the database; no cleanup was attempted. The production `/memory` route redirects unauthenticated requests to `/login`; this runtime had no browser automation tool to inspect an existing authenticated session, and no local dashboard server was running. Source inspection confirms the page has a lexical entity/claim search, relationship traversal (1–4 hops), drag/zoom graph, and a manual JSON import form. The correction UI is now implemented locally with an authenticated RPC client and an atomic migration `038_memory_claim_correction.sql`; it preserves the prior claim as superseded and keeps the replacement source-backed. The migration is not applied, and authenticated dashboard end-to-end behavior remains unverified. Current live data has one synthetic entity/claim and zero relationships. Historical import is not implemented as a pipeline: the UI accepts user-supplied JSON only; no historical conversation data was imported.
