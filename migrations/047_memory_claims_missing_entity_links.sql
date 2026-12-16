-- Fixed-owner RPC: active claims with zero memory_claim_entities links, for
-- the entity-extraction enrichment cron (scripts/memory/entity_enrich.py).
-- SECURITY DEFINER with a locked owner, matching the other memory_* RPCs.

-- Includes the claim's own source_type/source_key so callers can write
-- relationships through memory_write_relationships against the claim's real
-- source, instead of inventing a synthetic one (that RPC requires an
-- existing memory_sources row keyed by source_type+source_key).
DROP FUNCTION IF EXISTS public.memory_claims_missing_entity_links(integer);
CREATE FUNCTION public.memory_claims_missing_entity_links(p_limit integer DEFAULT 25)
RETURNS TABLE(id uuid, claim text, created_at timestamptz, source_type text, source_key text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'pg_temp'
AS $$
  SELECT c.id, c.claim, c.created_at, s.source_type, s.source_key
  FROM public.memory_claims c
  JOIN public.memory_sources s ON s.user_id = c.user_id AND s.id = c.source_id
  WHERE c.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'
    AND c.status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM public.memory_claim_entities ce
      WHERE ce.user_id = c.user_id AND ce.claim_id = c.id
    )
  ORDER BY c.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100);
$$;

REVOKE ALL ON FUNCTION public.memory_claims_missing_entity_links(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.memory_claims_missing_entity_links(integer) TO service_role;
