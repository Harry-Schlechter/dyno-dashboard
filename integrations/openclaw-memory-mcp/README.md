# OpenClaw ↔ Supabase memory MCP boundary

OpenClaw's native MCP client (documented in `/opt/homebrew/lib/node_modules/openclaw/docs/tools/mcp.md`) can consume tools from an external MCP server; OpenClaw's plugin API also supports native tools (`docs/tools/plugin.md`). Neither supplies a Supabase authenticated-user session. The existing dashboard RLS adapter deliberately requires an injected `UserTokenProvider`, so the missing prerequisite is credential/session provisioning, not a database credential.

This package is an adapter-facing tool facade only. A reviewed MCP server/plugin host can call `createMemoryTools(adapter)` for reads and `createMemoryWriteTool(writer)` for writes, then map the returned handlers to registered tool schemas. `memory_write` accepts bounded, validated source/claim data; its writer must use the existing user-scoped ingestion/database path. It does not start a server or register/configure anything in the live OpenClaw gateway. Host must inject only an authenticated user's session token provider and public anon key; never accept user_id or tokens as tool arguments. Supabase RLS is authoritative.

Tools: `memory_recent({limit?})`, `memory_search({query,limit?})`, and `memory_write({source_type,source_key,title,excerpt?,occurred_at?,claims})`. Reads/writes are capped and tokens are never tool arguments or outputs. The write facade validates shape and bounds; it does not itself establish identity, so connect it only to an authenticated writer that preserves RLS and ingestion idempotency. Before runtime install: provision a dedicated user session provider, verify reads and writes against nonproduction RLS, review plugin/tool authorization, then install/configure only with approval.

Build/test in repository: `CI=true npm test -- --watchAll=false --runInBand src/lib/memory/rlsAdapter.test.ts src/lib/memory/openclaw/tools.test.ts`

## Current native-plugin status

The adapter-only/RLS design above documents the earlier integration boundary; it
is not the implementation currently enabled in the Gateway. The current native
plugin is in `src/lib/memory/openclaw/`, exposes the three tools above, and uses
the fixed-owner Supabase service-role RPC path in migrations 036/037. It does not
use the user-token provider described above. The service-role key bypasses RLS;
fixed-owner RPCs constrain the normal plugin call path but are not a database
least-privilege boundary against compromised in-process plugin code or key
exposure. Keep the plugin trusted and the key in the trusted host environment.
The RLS adapter remains a separate, non-active option requiring a host-provided
authenticated user session.
