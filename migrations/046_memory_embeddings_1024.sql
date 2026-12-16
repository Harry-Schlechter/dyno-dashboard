-- 046: lock embeddings to mixedbread-ai/mxbai-embed-large-v1 (1024-d, local via fastembed). Decision 2026-12-16, bake-off on 28 hand-labelled
-- paraphrase queries over 414 claims: top-1 hit 0.96 / MRR 0.98 vs 0.86 / 0.90 for all-MiniLM-L6 (384-d), 0.89 / 0.94 for bge-base.
-- memory_embeddings was empty, so the dimension change is lossless. Refuses to run if rows exist.
DO $$ BEGIN
  IF (SELECT count(*) FROM public.memory_embeddings) > 0 THEN RAISE EXCEPTION 'memory_embeddings not empty; refusing dimension change'; END IF;
END $$;
DROP INDEX IF EXISTS public.memory_embeddings_cosine_hnsw;
DROP FUNCTION IF EXISTS public.search_memory_semantic(extensions.vector, integer);
ALTER TABLE public.memory_embeddings DROP COLUMN embedding;
ALTER TABLE public.memory_embeddings ADD COLUMN embedding extensions.vector(1024) NOT NULL;
CREATE INDEX memory_embeddings_cosine_hnsw ON public.memory_embeddings USING hnsw (embedding extensions.vector_cosine_ops);
CREATE INDEX IF NOT EXISTS memory_embeddings_claim_model ON public.memory_embeddings (user_id, claim_id, model);

-- Dashboard/RLS version (authenticated; caller supplies a locally computed 1024-d query embedding).
CREATE OR REPLACE FUNCTION public.search_memory_semantic(query_embedding extensions.vector(1024), match_count integer DEFAULT 20)
RETURNS TABLE(claim_id uuid, claim text, entity_id uuid, source_id uuid, occurred_at timestamptz, similarity real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, extensions AS $$
  SELECT c.id, c.claim, c.entity_id, c.source_id, c.occurred_at, (1 - (e.embedding <=> query_embedding))::real
  FROM public.memory_embeddings e JOIN public.memory_claims c ON c.id = e.claim_id AND c.user_id = e.user_id
  WHERE e.user_id = auth.uid() AND c.status = 'active'
  ORDER BY e.embedding <=> query_embedding
  LIMIT greatest(1, least(coalesce(match_count, 20), 100))
$$;
REVOKE ALL ON FUNCTION public.search_memory_semantic(extensions.vector, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_memory_semantic(extensions.vector, integer) TO authenticated;

-- Which active claims still need an embedding for p_model (missing, or claim text changed since embedded).
CREATE OR REPLACE FUNCTION public.memory_claims_needing_embeddings(p_model text, p_limit integer DEFAULT 200)
RETURNS TABLE(claim_id uuid, claim text, content_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.id, c.claim, encode(sha256(convert_to(c.claim, 'UTF8')), 'hex')
  FROM public.memory_claims c
  WHERE c.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND c.status = 'active'
    AND NOT EXISTS (SELECT 1 FROM public.memory_embeddings e WHERE e.user_id = c.user_id AND e.claim_id = c.id AND e.model = p_model
                    AND e.content_hash = encode(sha256(convert_to(c.claim, 'UTF8')), 'hex'))
  ORDER BY c.created_at, c.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000)
$$;

-- Store embeddings. p_items: [{claim_id, model, content_hash, embedding:[1024 floats]}]. Replaces stale rows for the same claim+model.
CREATE OR REPLACE FUNCTION public.memory_upsert_embeddings(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  it jsonb; v_emb extensions.vector(1024); n integer; total integer := 0;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 200 THEN RAISE EXCEPTION 'invalid embeddings payload'; END IF;
  FOR it IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(it->'embedding') <> 'array' OR jsonb_array_length(it->'embedding') <> 1024 THEN RAISE EXCEPTION 'embedding must have 1024 values'; END IF;
    PERFORM 1 FROM public.memory_claims WHERE user_id = owner_id AND id = (it->>'claim_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'claim not found'; END IF;
    v_emb := ((it->'embedding')::text)::extensions.vector(1024);
    DELETE FROM public.memory_embeddings WHERE user_id = owner_id AND claim_id = (it->>'claim_id')::uuid AND model = it->>'model' AND content_hash <> it->>'content_hash';
    INSERT INTO public.memory_embeddings(user_id, claim_id, model, content_hash, embedding)
      VALUES (owner_id, (it->>'claim_id')::uuid, it->>'model', it->>'content_hash', v_emb)
      ON CONFLICT (user_id, claim_id, model, content_hash) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  END LOOP;
  RETURN jsonb_build_object('inserted', total);
END; $$;

-- Hybrid search for agents: vector ranking fused (RRF, k=60) with strict all-terms keyword matches, so exact tokens/IDs/names get a boost
-- while paraphrase questions are carried by the embedding. Falls back to keyword-only when no embedding is supplied.
CREATE OR REPLACE FUNCTION public.memory_search_hybrid(p_query text, p_embedding extensions.vector(1024) DEFAULT NULL, p_limit integer DEFAULT 20,
                                                       p_model text DEFAULT 'mixedbread-ai/mxbai-embed-large-v1')
RETURNS TABLE(claim_id uuid, claim text, occurred_at timestamptz, entity_id uuid, source_id uuid, score real, via text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, extensions AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  v_norm text := regexp_replace(coalesce(p_query, ''), '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g');
  v_all tsquery := plainto_tsquery('english', v_norm);
  v_n integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
BEGIN
  RETURN QUERY
  WITH vec AS (
    SELECT e.claim_id AS id, row_number() OVER (ORDER BY e.embedding <=> p_embedding) AS rk
    FROM public.memory_embeddings e JOIN public.memory_claims c ON c.user_id = e.user_id AND c.id = e.claim_id
    WHERE p_embedding IS NOT NULL AND e.user_id = owner_id AND e.model = p_model AND c.status = 'active'
    ORDER BY e.embedding <=> p_embedding LIMIT 50
  ), kw AS (
    SELECT c.id, row_number() OVER (ORDER BY ts_rank_cd(to_tsvector('english'::regconfig, regexp_replace(c.claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g')), v_all, 32) DESC, c.occurred_at DESC NULLS LAST) AS rk
    FROM public.memory_claims c
    WHERE numnode(v_all) > 0 AND c.user_id = owner_id AND c.status = 'active'
      AND to_tsvector('english'::regconfig, regexp_replace(c.claim, '(\d{4})-(\d{2})-(\d{2})', '\1 \2 \3', 'g')) @@ v_all
    LIMIT 50
  ), kw_fallback AS (   -- only used when there is no embedding: OR semantics like memory_search v2
    SELECT m.id, row_number() OVER () AS rk FROM public.memory_search(p_query, 50) m WHERE p_embedding IS NULL
  ), fused AS (
    SELECT id, sum(sc) AS s, string_agg(src, '+' ORDER BY src) AS via FROM (
      SELECT id, 1.0 / (60 + rk) AS sc, 'vector' AS src FROM vec
      UNION ALL SELECT id, 1.0 / (60 + rk), 'keyword' FROM kw
      UNION ALL SELECT id, 1.0 / (60 + rk), 'keyword_or' FROM kw_fallback
    ) u GROUP BY id
  )
  SELECT c.id, c.claim, c.occurred_at, c.entity_id, c.source_id, f.s::real, f.via
  FROM fused f JOIN public.memory_claims c ON c.id = f.id
  ORDER BY f.s DESC, c.occurred_at DESC NULLS LAST LIMIT v_n;
END; $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.memory_claims_needing_embeddings(text,integer)','public.memory_upsert_embeddings(jsonb)',
    'public.memory_search_hybrid(text,extensions.vector,integer,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
