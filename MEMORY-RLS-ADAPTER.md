# RLS authenticated adapter

This local adapter calls Supabase PostgREST directly and always sets
tagged JWT Authorization to an injected *user access token*. Only the public anon
key is accepted as apikey. JWT payload is checked for subject, expiry and
authenticated role, but signature trust comes from the configured token
provider/session; never accept arbitrary caller-supplied JWTs. RLS on
memory_claims and memory_sources remains authoritative. Do not use this from a
browser-facing route or provision service-role access to OpenClaw. The adapter
only sends credentials to HTTPS `*.supabase.co` project hosts (or HTTP loopback
for local development), rejects URL credentials/path/query/fragment, and
rejects apparent service-role keys. These local checks are defense in depth,
not proof of JWT authenticity; the Supabase server validates the signature.

## Deployment / credential steps (not performed)

1. Review/apply the repository's memory migrations in the intended Supabase
   project; verify RLS is enabled and authenticated policies constrain user_id
   to auth.uid(). Do not run against production as part of this implementation.
2. In a separately reviewed OpenClaw native plugin/tool host, inject a
   UserTokenProvider backed by a dedicated authenticated Supabase session for
   the intended user. Its getAccessToken returns the session access token;
   refreshAccessToken uses that same user's refresh token and returns the new
   access token. Keep both tokens in the host's approved secret/session store;
   never log, persist in source, or return them to tool callers.
3. Inject Supabase project URL and the public anon key only. Instantiate
   createRlsMemoryAdapter({url, anonKey, tokenProvider}); the adapter rejects
   absent/expired/malformed tokens and credentials that appear service-role.
   Verify test calls under an authenticated user and confirm PostgREST sees
   auth.uid() for that user and RLS denies another user's rows.
4. Register tools with narrow input/output schemas, validate write payloads
   (including user_id from the authenticated session, not tool arguments),
   limit outputs, and protect token refresh and tool invocation with host
   authorization. Deploy/configure only after review and explicit credential
   provisioning. This change installs/enables no plugin and contains no keys.

Tests use synthetic JWTs and mocked fetch only: CI=true npm test -- --watchAll=false --runInBand src/lib/memory/rlsAdapter.test.ts
