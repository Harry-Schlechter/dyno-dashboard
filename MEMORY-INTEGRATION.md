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

Historical migration is separate and remains unimplemented as an automated backfill. Existing one-message preview/review tools remain safe and narrow, but the target architecture is a one-time bounded migration of selected historical user-authored messages, followed by this direct in-turn capture for new conversations—not an ongoing after-the-fact transcript pipeline. Backfill still needs a session-history reader, bounded extraction/batching, source-linked entity reconciliation, and resumable reporting; no historical claims were imported by this change.

## Native plugin and session-provider progress

The repository includes an OpenClaw native plugin entry at `src/lib/memory/openclaw/plugin.ts` using the host `defineToolPlugin` API, TypeBox schemas, and a source entry declared in the package metadata. It registers `memory_recent`, `memory_search`, and `memory_write`. This plugin currently uses the existing Supabase service-role credential and hard-codes the single owner; reads and writes do not accept an owner argument. Migration `037_memory_owner_read_rpc.sql` moves reads to fixed-owner database functions. Read-only inspection of the connected Supabase migration ledger on 2026-12-15 confirmed versions `0036 second_brain_write_rpc` and `0037 memory_owner_read_rpc` are applied.

**Important residual risk:** OpenClaw documents that native plugins run in-process and are not sandboxed; tool allowlists limit which agent can invoke a tool, but do not isolate plugin credentials from other trusted in-process code. Supabase `service_role` bypasses RLS and retains broad project privileges, so the fixed-owner RPCs are defense-in-depth for this plugin's normal call path, NOT database-enforced limits against a compromised plugin or leaked service key. Keep this plugin trusted, use a private single-owner Gateway and strict tool policy, and store the service key only in the trusted host environment. A true DB-side least-privilege guarantee requires using a signed authenticated user's JWT plus anon key and `auth.uid()` RLS (the existing RLS adapter supports this), with an operator-provisioned user session. No supported OpenClaw-owned Supabase session binding/token was available here. Do not claim the service-key configuration has RLS isolation.

`src/lib/memory/openclaw/session.ts` implements refresh-token rotation and the secret-store interface with single-flight refresh, but does not itself persist tokens. `src/lib/memory/rlsAdapter.ts` is a PostgREST adapter that enforces user JWT shape and uses the public anon key, leaving authorization to Supabase RLS. These pieces are covered by synthetic tests, but there is no supported OpenClaw secret-store binding, interactive sign-in/bootstrap, or composition that supplies a real user-scoped writer. No token is present in repo config/environment, so end-to-end auth cannot be activated without inventing a credential flow.

The adapter's automated tests use synthetic tokens and mocked fetch/host registration; they do not contact Supabase or provision a session. Separate live verification on 2026-12-15 wrote one explicitly synthetic test claim through `memory_write`, found it through `memory_search` and `memory_recent`, and confirmed the claim/source rows by ID using a read-only Supabase query. That test record remains in the database; no cleanup was attempted. The production `/memory` route redirects unauthenticated requests to `/login`; this runtime had no browser automation tool to inspect an existing authenticated session, and no local dashboard server was running. Source inspection confirms the page has a lexical entity/claim search, relationship traversal (1–4 hops), drag/zoom graph, and a manual JSON import form. The correction UI is now implemented locally with an authenticated RPC client and an atomic migration `038_memory_claim_correction.sql`; it preserves the prior claim as superseded and keeps the replacement source-backed. The migration is not applied, and authenticated dashboard end-to-end behavior remains unverified. Current live data has one synthetic entity/claim and zero relationships. Historical import is not implemented as a pipeline: the UI accepts user-supplied JSON only; no historical conversation data was imported.
