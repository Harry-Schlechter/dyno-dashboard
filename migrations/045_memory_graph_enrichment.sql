-- 045: enrichment RPCs for already-written claims (entity extraction / graph backfill). service_role only, fixed owner.

-- Attach entities to an existing claim. p_entities: [{name,type,role}] (role: subject|object|mentioned).
-- Sets memory_claims.entity_id to the first 'subject' entity when it is still NULL (backward compat).
CREATE OR REPLACE FUNCTION public.memory_link_claim_entities(p_claim_id uuid, p_entities jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  ent jsonb; ent_id uuid; v_role text; n integer := 0; first_subject uuid;
BEGIN
  IF jsonb_typeof(p_entities) <> 'array' OR jsonb_array_length(p_entities) > 20 THEN RAISE EXCEPTION 'invalid entities payload'; END IF;
  PERFORM 1 FROM public.memory_claims WHERE user_id = owner_id AND id = p_claim_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'claim not found'; END IF;
  FOR ent IN SELECT value FROM jsonb_array_elements(p_entities) LOOP
    IF jsonb_typeof(ent) <> 'object' OR NULLIF(btrim(ent->>'name'),'') IS NULL THEN RAISE EXCEPTION 'invalid entity'; END IF;
    v_role := COALESCE(NULLIF(ent->>'role',''), 'mentioned');
    IF v_role NOT IN ('subject','object','mentioned') THEN RAISE EXCEPTION 'invalid entity role'; END IF;
    ent_id := public.memory_upsert_entity(ent->>'name', ent->>'type');
    INSERT INTO public.memory_claim_entities(user_id,claim_id,entity_id,role) VALUES (owner_id,p_claim_id,ent_id,v_role) ON CONFLICT DO NOTHING;
    IF FOUND THEN n := n + 1; END IF;
    IF v_role = 'subject' AND first_subject IS NULL THEN first_subject := ent_id; END IF;
  END LOOP;
  IF first_subject IS NOT NULL THEN
    UPDATE public.memory_claims SET entity_id = first_subject WHERE user_id = owner_id AND id = p_claim_id AND entity_id IS NULL;
  END IF;
  RETURN jsonb_build_object('claim_id', p_claim_id, 'links_added', n);
END; $$;

-- Add an alias to an entity (found by id or by name).
CREATE OR REPLACE FUNCTION public.memory_add_entity_alias(p_entity uuid, p_alias text, p_source text DEFAULT 'manual')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870'; n integer;
BEGIN
  PERFORM 1 FROM public.memory_entities WHERE user_id = owner_id AND id = p_entity AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'entity not found or not active'; END IF;
  INSERT INTO public.memory_entity_aliases(user_id, entity_id, alias, source) VALUES (owner_id, p_entity, p_alias, COALESCE(p_source,'manual')) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('entity_id', p_entity, 'alias_added', n);
END; $$;

-- Write edges that are supported by existing claims. p_edges: [{claim_id, from_entity_name, from_entity_type?, to_entity_name, to_entity_type?,
--   relation, relation_type?, confidence?, valid_from?, valid_to?}]. source_id is taken from the claim. Retry-safe.
CREATE OR REPLACE FUNCTION public.memory_write_claim_edges(p_edges jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  edge jsonb; v_claim public.memory_claims; from_id uuid; to_id uuid; tmp uuid; v_code text; v_sym boolean; n integer; total integer := 0;
BEGIN
  IF jsonb_typeof(p_edges) <> 'array' OR jsonb_array_length(p_edges) > 100 THEN RAISE EXCEPTION 'invalid edges payload'; END IF;
  FOR edge IN SELECT value FROM jsonb_array_elements(p_edges) LOOP
    IF jsonb_typeof(edge) <> 'object' OR NULLIF(btrim(edge->>'from_entity_name'),'') IS NULL OR NULLIF(btrim(edge->>'to_entity_name'),'') IS NULL
      OR NULLIF(btrim(edge->>'relation'),'') IS NULL OR length(edge->>'relation') > 100 THEN RAISE EXCEPTION 'invalid edge'; END IF;
    SELECT * INTO v_claim FROM public.memory_claims WHERE user_id = owner_id AND id = NULLIF(edge->>'claim_id','')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'claim not found for edge'; END IF;
    from_id := public.memory_upsert_entity(edge->>'from_entity_name', edge->>'from_entity_type');
    to_id   := public.memory_upsert_entity(edge->>'to_entity_name',   edge->>'to_entity_type');
    IF from_id = to_id THEN RAISE EXCEPTION 'self relationship is not allowed'; END IF;
    v_code := COALESCE(NULLIF(btrim(edge->>'relation_type'),''), public.memory_relation_code(edge->>'relation'));
    SELECT is_symmetric INTO v_sym FROM public.memory_relation_types WHERE code = v_code;
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown relation_type %', v_code; END IF;
    IF v_sym AND from_id::text > to_id::text THEN tmp := from_id; from_id := to_id; to_id := tmp; END IF;
    -- an edge implies both ends are mentioned by its supporting claim
    INSERT INTO public.memory_claim_entities(user_id,claim_id,entity_id,role) VALUES (owner_id, v_claim.id, from_id, 'mentioned'), (owner_id, v_claim.id, to_id, 'mentioned') ON CONFLICT DO NOTHING;
    INSERT INTO public.memory_relationships(user_id,from_entity_id,to_entity_id,relation,relation_type,source_id,claim_id,confidence,valid_from,valid_to)
      VALUES (owner_id,from_id,to_id,btrim(edge->>'relation'),v_code,v_claim.source_id,v_claim.id,
              NULLIF(edge->>'confidence','')::real, NULLIF(edge->>'valid_from','')::date, NULLIF(edge->>'valid_to','')::date)
      ON CONFLICT(user_id,from_entity_id,to_entity_id,relation,source_id) DO UPDATE SET
        relation_type = EXCLUDED.relation_type, claim_id = COALESCE(public.memory_relationships.claim_id, EXCLUDED.claim_id),
        confidence = COALESCE(EXCLUDED.confidence, public.memory_relationships.confidence),
        valid_from = COALESCE(EXCLUDED.valid_from, public.memory_relationships.valid_from),
        valid_to = COALESCE(EXCLUDED.valid_to, public.memory_relationships.valid_to), updated_at = now();
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
  END LOOP;
  RETURN jsonb_build_object('edges_written', total);
END; $$;

-- Read helper for the graph UI / agents: one entity with aliases, linked claims and edges (both directions, with inverse type).
CREATE OR REPLACE FUNCTION public.memory_entity_overview(p_entity uuid, p_claim_limit integer DEFAULT 25)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'entity', (SELECT to_jsonb(e) FROM public.memory_entities e WHERE e.user_id='ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND e.id=p_entity),
    'aliases', COALESCE((SELECT jsonb_agg(a.alias ORDER BY a.alias) FROM public.memory_entity_aliases a WHERE a.user_id='ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND a.entity_id=p_entity), '[]'::jsonb),
    'claims', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'occurred_at' DESC NULLS LAST) FROM (
        SELECT jsonb_build_object('id',c.id,'claim',c.claim,'occurred_at',c.occurred_at,'role',ce.role) x
        FROM public.memory_claim_entities ce JOIN public.memory_claims c ON c.user_id=ce.user_id AND c.id=ce.claim_id
        WHERE ce.user_id='ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND ce.entity_id=p_entity AND c.status='active'
        ORDER BY c.occurred_at DESC NULLS LAST LIMIT LEAST(GREATEST(COALESCE(p_claim_limit,25),1),100)) s), '[]'::jsonb),
    'edges', COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'type',r.relation_type,'label',r.relation,'direction',CASE WHEN r.from_entity_id=p_entity THEN 'out' ELSE 'in' END,
        'other_id',CASE WHEN r.from_entity_id=p_entity THEN r.to_entity_id ELSE r.from_entity_id END,'confidence',r.confidence,'valid_from',r.valid_from,'valid_to',r.valid_to,'claim_id',r.claim_id))
        FROM public.memory_relationships r WHERE r.user_id='ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND r.status='active' AND (r.from_entity_id=p_entity OR r.to_entity_id=p_entity)), '[]'::jsonb))
$$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.memory_link_claim_entities(uuid,jsonb)','public.memory_add_entity_alias(uuid,text,text)',
    'public.memory_write_claim_edges(jsonb)','public.memory_entity_overview(uuid,integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
