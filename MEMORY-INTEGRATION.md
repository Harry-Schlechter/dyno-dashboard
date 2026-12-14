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

This repo is a React dashboard and does not contain a Gateway plugin, native
OpenClaw MCP server, or secure mechanism to transfer its browser auth session
to the Gateway. Therefore these helpers are the complete interface contract,
not a live OpenClaw tool registration; plugging them into Gateway requires a
separately reviewed authenticated adapter. No plugin was installed/enabled, no
production migration was run, and no real history was uploaded.

Search is lexical PostgreSQL full-text search on active claims; vector search
is not available until the pgvector migration is reviewed/applied and a safe
embedding pipeline exists. Source converters currently wrap each chosen file's
entire content as one claim; they preserve source provenance but do not extract
individual events or facts.

Synthetic tests: `CI=true npm test -- --watchAll=false --runInBand src/lib/memory`.
