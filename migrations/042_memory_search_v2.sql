-- 042: memory_search v2. Fixes recall misses found 2026-12-16:
--  (1) websearch_to_tsquery ANDed every term, so one paraphrased word returned 0 rows;
--  (2) ISO dates (2026-03-26) tokenize as '2026','-03','-26' and never matched "2026 03 26";
--  (3) results were ordered by recency and capped, not ranked by relevance.
-- Same name/signature/return type as the live function, so the plugin needs no change.
-- Strategy: OR over query terms to get candidates; rank rows that contain ALL terms first,
-- then ts_rank_cd, then recency. ISO dates are split into 'YYYY MM DD' on both sides.
CREATE INDEX IF NOT EXISTS memory_claims_search_v2
  ON public.memory_claims USING gin (
    to_tsvector('english'::regconfig, regexp_replace(claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g'))
  );

CREATE OR REPLACE FUNCTION public.memory_search(p_query text, p_limit integer DEFAULT 20)
RETURNS SETOF public.memory_claims
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  v_norm text := regexp_replace(coalesce(p_query, ''), '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g');
  v_all  tsquery := plainto_tsquery('english', v_norm);
  v_or   tsquery;
BEGIN
  IF numnode(v_all) = 0 THEN RETURN; END IF;
  v_or := to_tsquery('english', replace(v_all::text, ' & ', ' | '));
  RETURN QUERY
  WITH hits AS (
    SELECT m.id,
           to_tsvector('english'::regconfig, regexp_replace(m.claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g')) @@ v_all AS all_terms,
           ts_rank_cd(to_tsvector('english'::regconfig, regexp_replace(m.claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g')), v_or, 32) AS rnk
    FROM public.memory_claims m
    WHERE m.user_id = owner_id AND m.status = 'active'
      AND to_tsvector('english'::regconfig, regexp_replace(m.claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g')) @@ v_or
  )
  SELECT c.* FROM hits h JOIN public.memory_claims c ON c.id = h.id
  ORDER BY h.all_terms DESC, h.rnk DESC, c.occurred_at DESC NULLS LAST, c.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
END; $$;
REVOKE ALL ON FUNCTION public.memory_search(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.memory_search(text, integer) TO service_role;
