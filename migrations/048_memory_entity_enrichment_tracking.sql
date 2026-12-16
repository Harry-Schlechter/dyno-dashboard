-- Tracks which claims the entity-enrichment cron has already checked, even
-- when the model found nothing extractable, so memory_claims_missing_entity_links
-- doesn't keep re-fetching (and re-billing Groq for) the same no-entity claims
-- forever. Separate from memory_claim_entities, which only records real links.

CREATE TABLE IF NOT EXISTS public.memory_entity_enrichment_checked (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_id uuid NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, claim_id),
  FOREIGN KEY (user_id, claim_id) REFERENCES public.memory_claims(user_id, id) ON DELETE CASCADE
);

ALTER TABLE public.memory_entity_enrichment_checked ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_memory_entity_enrichment_checked ON public.memory_entity_enrichment_checked
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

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
    AND NOT EXISTS (
      SELECT 1 FROM public.memory_entity_enrichment_checked chk
      WHERE chk.user_id = c.user_id AND chk.claim_id = c.id
    )
  ORDER BY c.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100);
$$;

REVOKE ALL ON FUNCTION public.memory_claims_missing_entity_links(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.memory_claims_missing_entity_links(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.memory_mark_entity_enrichment_checked(p_claim_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'pg_temp'
AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
BEGIN
  PERFORM 1 FROM public.memory_claims WHERE user_id = owner_id AND id = p_claim_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'claim not found'; END IF;
  INSERT INTO public.memory_entity_enrichment_checked(user_id, claim_id)
  VALUES (owner_id, p_claim_id)
  ON CONFLICT (user_id, claim_id) DO UPDATE SET checked_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.memory_mark_entity_enrichment_checked(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.memory_mark_entity_enrichment_checked(uuid) TO service_role;
