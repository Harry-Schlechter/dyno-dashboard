-- Additive second-brain ingestion and semantic retrieval foundation.
-- Apply only after reviewing in the target environment; this migration is not
-- applied by the dashboard and deliberately does not backfill or call an API.
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- A stable source key plus request idempotency prevents retries creating
-- duplicate provenance rows. Existing NULL keys remain unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS memory_sources_source_key_unique
  ON public.memory_sources(user_id, source_type, source_key)
  WHERE source_key IS NOT NULL;

ALTER TABLE public.memory_claims
  ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS memory_claims_source_idempotency_unique
  ON public.memory_claims(user_id, source_id, idempotency_key)
  WHERE source_id IS NOT NULL AND idempotency_key IS NOT NULL;

-- Explicitly sized for locally generated all-MiniLM-L6-v2 embeddings (384d).
-- Embeddings are optional: lexical retrieval and graph use remain available.
CREATE TABLE IF NOT EXISTS public.memory_embeddings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_id uuid NOT NULL,
  model text NOT NULL CHECK (length(model) BETWEEN 1 AND 120),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  embedding extensions.vector(384) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, claim_id, model, content_hash),
  FOREIGN KEY (user_id, claim_id) REFERENCES public.memory_claims(user_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS memory_embeddings_cosine_hnsw
  ON public.memory_embeddings USING hnsw (embedding extensions.vector_cosine_ops);
ALTER TABLE public.memory_embeddings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_memory_embeddings ON public.memory_embeddings;
CREATE POLICY own_memory_embeddings ON public.memory_embeddings
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Retrieval honors caller RLS and active-claim status; caller must supply a
-- locally computed query embedding. No service-role bypass or external API.
CREATE OR REPLACE FUNCTION public.search_memory_semantic(
  query_embedding extensions.vector(384), match_count integer DEFAULT 20
) RETURNS TABLE(claim_id uuid, claim text, entity_id uuid, source_id uuid,
  occurred_at timestamptz, similarity real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, extensions AS $$
  SELECT c.id, c.claim, c.entity_id, c.source_id, c.occurred_at,
         (1 - (e.embedding <=> query_embedding))::real
  FROM public.memory_embeddings e
  JOIN public.memory_claims c ON c.id=e.claim_id AND c.user_id=e.user_id
  WHERE e.user_id=auth.uid() AND c.status='active'
  ORDER BY e.embedding <=> query_embedding
  LIMIT greatest(1, least(coalesce(match_count,20),100))
$$;
REVOKE ALL ON FUNCTION public.search_memory_semantic(extensions.vector, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_memory_semantic(extensions.vector, integer) TO authenticated;
