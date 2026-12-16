-- Fixed-owner read surface for the trusted OpenClaw memory adapter.
-- Applied to the connected LifeOS database on 2026-12-15; preserve the exact
-- source here and do not reapply manually. Normal migration-ledger checks apply.
CREATE OR REPLACE FUNCTION public.memory_recent(p_limit integer DEFAULT 20)
RETURNS SETOF public.memory_claims
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.* FROM public.memory_claims AS c
  WHERE c.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
    AND c.status = 'active'
  ORDER BY c.occurred_at DESC NULLS LAST, c.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$$;

CREATE OR REPLACE FUNCTION public.memory_search(p_query text, p_limit integer DEFAULT 20)
RETURNS SETOF public.memory_claims
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT c.* FROM public.memory_claims AS c
  WHERE c.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
    AND c.status = 'active'
    AND to_tsvector('english', c.claim) @@ websearch_to_tsquery('english', COALESCE(p_query, ''))
  ORDER BY c.occurred_at DESC NULLS LAST, c.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.memory_recent(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.memory_search(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.memory_recent(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.memory_search(text, integer) TO service_role;
