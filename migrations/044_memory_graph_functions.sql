-- 044: graph functions. Fixed-owner SECURITY DEFINER, service_role only (same model as 036/040).
-- memory_write and memory_write_relationships keep their signatures; new payload fields are optional.

-- Resolve a name or alias to the final (canonical, active) entity. Returns >1 row when ambiguous.
CREATE OR REPLACE FUNCTION public.memory_resolve_entity(p_name text, p_type text DEFAULT NULL)
RETURNS TABLE(entity_id uuid, name text, entity_type text, match_kind text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH hits AS (
    SELECT e.id AS src_id, 'exact'::text AS kind, 1 AS pri
      FROM public.memory_entities e
     WHERE e.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
       AND lower(btrim(e.name)) = lower(btrim(p_name)) AND (p_type IS NULL OR e.entity_type = p_type)
    UNION ALL
    SELECT a.entity_id, 'alias', 2
      FROM public.memory_entity_aliases a
      JOIN public.memory_entities e0 ON e0.user_id = a.user_id AND e0.id = a.entity_id
     WHERE a.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid
       AND a.alias_norm = lower(btrim(p_name)) AND (p_type IS NULL OR e0.entity_type = p_type)
  ), final AS (
    SELECT DISTINCT ON (f.id) f.id, f.name, f.entity_type, h.kind, h.pri, f.created_at
      FROM hits h
      JOIN public.memory_entities s ON s.user_id = 'ea8f4579-3ac6-4945-b64d-9daedeb63870'::uuid AND s.id = h.src_id
      JOIN public.memory_entities f ON f.user_id = s.user_id AND f.id = COALESCE(s.canonical_id, s.id) AND f.status = 'active'
     ORDER BY f.id, h.pri
  )
  SELECT id, name, entity_type, kind FROM final ORDER BY pri, created_at
$$;

-- Find-or-create. Untyped lookups match across types so "Sydney" does not spawn a second node.
CREATE OR REPLACE FUNCTION public.memory_upsert_entity(p_name text, p_type text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  v_name text := btrim(p_name); v_type text := NULLIF(btrim(p_type), ''); v_id uuid;
BEGIN
  IF v_name IS NULL OR v_name = '' OR length(v_name) > 200 OR (v_type IS NOT NULL AND length(v_type) > 50) THEN
    RAISE EXCEPTION 'invalid entity';
  END IF;
  SELECT r.entity_id INTO v_id FROM public.memory_resolve_entity(v_name, v_type) r LIMIT 1;
  IF v_id IS NOT NULL THEN
    UPDATE public.memory_entities SET updated_at = now() WHERE user_id = owner_id AND id = v_id;
    RETURN v_id;
  END IF;
  INSERT INTO public.memory_entities(user_id, entity_type, name) VALUES (owner_id, COALESCE(v_type, 'topic'), v_name)
    ON CONFLICT (user_id, entity_type, name) DO UPDATE SET updated_at = now() RETURNING id INTO v_id;
  RETURN v_id;
END; $$;

-- Map a free-text relation label to a controlled code (code, alias, with spaces/hyphens normalised). Falls back to related_to.
CREATE OR REPLACE FUNCTION public.memory_relation_code(p_label text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH n AS (SELECT regexp_replace(lower(btrim(coalesce(p_label,''))), '[\s\-]+', '_', 'g') AS k)
  SELECT COALESCE(
    (SELECT t.code FROM public.memory_relation_types t, n WHERE t.code = n.k),
    (SELECT t.code FROM public.memory_relation_types t, n WHERE n.k = ANY (t.aliases) LIMIT 1),
    'related_to')
$$;

-- Merge p_merge into p_keep (e.g. "Sydney Gilmore" into "Sydney"). Reversible by hand from memory_entity_merge_log.
CREATE OR REPLACE FUNCTION public.memory_merge_entities(p_keep uuid, p_merge uuid, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  k public.memory_entities; m public.memory_entities; snap jsonb;
  n_links integer; n_selfloop integer; n_dupes integer; n_rels integer;
BEGIN
  IF p_keep IS NULL OR p_merge IS NULL OR p_keep = p_merge THEN RAISE EXCEPTION 'invalid merge arguments'; END IF;
  SELECT * INTO k FROM public.memory_entities WHERE user_id = owner_id AND id = p_keep  AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'keep entity not found or not active'; END IF;
  SELECT * INTO m FROM public.memory_entities WHERE user_id = owner_id AND id = p_merge AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'merge entity not found or not active'; END IF;

  snap := jsonb_build_object('entity', to_jsonb(m),
    'aliases', COALESCE((SELECT jsonb_agg(to_jsonb(a)) FROM public.memory_entity_aliases a WHERE a.user_id = owner_id AND a.entity_id = p_merge), '[]'::jsonb),
    'claim_links', COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM public.memory_claim_entities c WHERE c.user_id = owner_id AND c.entity_id = p_merge), '[]'::jsonb),
    'primary_claim_ids', COALESCE((SELECT jsonb_agg(c.id) FROM public.memory_claims c WHERE c.user_id = owner_id AND c.entity_id = p_merge), '[]'::jsonb),
    'relationships', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM public.memory_relationships r WHERE r.user_id = owner_id AND (r.from_entity_id = p_merge OR r.to_entity_id = p_merge)), '[]'::jsonb));

  -- names become aliases of the keeper
  INSERT INTO public.memory_entity_aliases(user_id, entity_id, alias, source) VALUES (owner_id, p_keep, m.name, 'merge') ON CONFLICT DO NOTHING;
  INSERT INTO public.memory_entity_aliases(user_id, entity_id, alias, source)
    SELECT owner_id, p_keep, a.alias, 'merge' FROM public.memory_entity_aliases a WHERE a.user_id = owner_id AND a.entity_id = p_merge
    ON CONFLICT DO NOTHING;
  DELETE FROM public.memory_entity_aliases WHERE user_id = owner_id AND entity_id = p_merge;

  -- claims
  INSERT INTO public.memory_claim_entities(user_id, claim_id, entity_id, role)
    SELECT owner_id, claim_id, p_keep, role FROM public.memory_claim_entities WHERE user_id = owner_id AND entity_id = p_merge
    ON CONFLICT (claim_id, entity_id) DO NOTHING;
  GET DIAGNOSTICS n_links = ROW_COUNT;
  DELETE FROM public.memory_claim_entities WHERE user_id = owner_id AND entity_id = p_merge;
  UPDATE public.memory_claims SET entity_id = p_keep WHERE user_id = owner_id AND entity_id = p_merge;

  -- edges: drop would-be self loops, drop would-be duplicates, repoint the rest
  DELETE FROM public.memory_relationships WHERE user_id = owner_id
    AND ((from_entity_id = p_merge AND to_entity_id = p_keep) OR (from_entity_id = p_keep AND to_entity_id = p_merge));
  GET DIAGNOSTICS n_selfloop = ROW_COUNT;
  DELETE FROM public.memory_relationships r WHERE r.user_id = owner_id AND (r.from_entity_id = p_merge OR r.to_entity_id = p_merge)
    AND EXISTS (SELECT 1 FROM public.memory_relationships t WHERE t.user_id = owner_id AND t.id <> r.id
      AND t.from_entity_id = CASE WHEN r.from_entity_id = p_merge THEN p_keep ELSE r.from_entity_id END
      AND t.to_entity_id   = CASE WHEN r.to_entity_id   = p_merge THEN p_keep ELSE r.to_entity_id   END
      AND t.relation = r.relation AND t.source_id IS NOT DISTINCT FROM r.source_id);
  GET DIAGNOSTICS n_dupes = ROW_COUNT;
  UPDATE public.memory_relationships SET from_entity_id = p_keep, updated_at = now() WHERE user_id = owner_id AND from_entity_id = p_merge;
  GET DIAGNOSTICS n_rels = ROW_COUNT;
  UPDATE public.memory_relationships SET to_entity_id = p_keep, updated_at = now() WHERE user_id = owner_id AND to_entity_id = p_merge;

  UPDATE public.memory_entities SET canonical_id = p_keep WHERE user_id = owner_id AND canonical_id = p_merge;
  UPDATE public.memory_entities SET description = COALESCE(description, m.description), updated_at = now() WHERE user_id = owner_id AND id = p_keep;
  UPDATE public.memory_entities SET status = 'merged', canonical_id = p_keep, merged_at = now(), updated_at = now() WHERE user_id = owner_id AND id = p_merge;
  INSERT INTO public.memory_entity_merge_log(user_id, kept_id, merged_id, merged_snapshot, reason) VALUES (owner_id, p_keep, p_merge, snap, p_reason);
  RETURN jsonb_build_object('kept', p_keep, 'merged', p_merge, 'claim_links_moved', n_links,
    'edges_repointed', n_rels, 'edges_dropped_self_loop', n_selfloop, 'edges_dropped_duplicate', n_dupes);
END; $$;

-- memory_write: same contract as 039, plus optional per-claim "entities":[{name,type,role}] (many-to-many).
-- Legacy entity_name/entity_type still works and is linked as role 'subject'. Entities resolve through names/aliases.
CREATE OR REPLACE FUNCTION public.memory_write(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  source_row public.memory_sources; claim_item jsonb; ent jsonb; claim_id uuid; primary_entity uuid; ent_id uuid;
  entity_name text; v_entity_type text; claim_index integer := 0; claim_key text; result_ids jsonb := '[]'::jsonb; v_role text;
BEGIN
  IF jsonb_typeof(payload) <> 'object' OR payload->>'source_type' NOT IN ('conversation','journal','note','import','manual')
    OR NULLIF(btrim(payload->>'source_key'),'') IS NULL OR length(payload->>'source_key') > 300
    OR NULLIF(btrim(payload->>'title'),'') IS NULL OR length(payload->>'title') > 300
    OR jsonb_typeof(payload->'claims') <> 'array'
    OR jsonb_array_length(payload->'claims') NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'invalid memory write payload';
  END IF;
  INSERT INTO public.memory_sources(user_id,source_type,source_key,title,excerpt,occurred_at,idempotency_key)
  VALUES(owner_id,payload->>'source_type',payload->>'source_key',payload->>'title',payload->>'excerpt',
    NULLIF(payload->>'occurred_at','')::timestamptz,(payload->>'source_type') || ':' || (payload->>'source_key'))
  ON CONFLICT(user_id,idempotency_key) DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING * INTO source_row;
  FOR claim_item IN SELECT value FROM jsonb_array_elements(payload->'claims') LOOP
    IF jsonb_typeof(claim_item) <> 'object' OR NULLIF(btrim(claim_item->>'claim'),'') IS NULL OR length(claim_item->>'claim') > 2000 THEN
      RAISE EXCEPTION 'invalid memory claim';
    END IF;
    primary_entity := NULL; entity_name := NULLIF(btrim(claim_item->>'entity_name'),''); v_entity_type := NULLIF(btrim(claim_item->>'entity_type'),'');
    IF entity_name IS NOT NULL THEN primary_entity := public.memory_upsert_entity(entity_name, v_entity_type); END IF;
    claim_key := claim_index::text;
    INSERT INTO public.memory_claims(user_id,entity_id,source_id,claim,occurred_at,idempotency_key)
    VALUES(owner_id,primary_entity,source_row.id,claim_item->>'claim',NULLIF(claim_item->>'occurred_at','')::timestamptz,claim_key)
    ON CONFLICT(user_id,source_id,idempotency_key) WHERE source_id IS NOT NULL AND idempotency_key IS NOT NULL
    DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING id INTO claim_id;
    IF primary_entity IS NOT NULL THEN
      INSERT INTO public.memory_claim_entities(user_id,claim_id,entity_id,role) VALUES (owner_id,claim_id,primary_entity,'subject') ON CONFLICT DO NOTHING;
    END IF;
    IF jsonb_typeof(claim_item->'entities') = 'array' THEN
      IF jsonb_array_length(claim_item->'entities') > 20 THEN RAISE EXCEPTION 'too many entities on claim'; END IF;
      FOR ent IN SELECT value FROM jsonb_array_elements(claim_item->'entities') LOOP
        IF jsonb_typeof(ent) <> 'object' OR NULLIF(btrim(ent->>'name'),'') IS NULL THEN RAISE EXCEPTION 'invalid claim entity'; END IF;
        v_role := COALESCE(NULLIF(ent->>'role',''), 'mentioned');
        IF v_role NOT IN ('subject','object','mentioned') THEN RAISE EXCEPTION 'invalid entity role'; END IF;
        ent_id := public.memory_upsert_entity(ent->>'name', ent->>'type');
        INSERT INTO public.memory_claim_entities(user_id,claim_id,entity_id,role) VALUES (owner_id,claim_id,ent_id,v_role) ON CONFLICT DO NOTHING;
      END LOOP;
    END IF;
    result_ids := result_ids || jsonb_build_array(claim_id);
    claim_index := claim_index + 1;
  END LOOP;
  RETURN jsonb_build_object('source_id',source_row.id,'claim_ids',result_ids);
END; $$;

-- memory_write_relationships: same signature as 041. Edge fields (all optional except names + relation):
--   relation (label), relation_type (controlled code), confidence 0..1, valid_from/valid_to (dates), claim_index (index of a claim in the same source).
CREATE OR REPLACE FUNCTION public.memory_write_relationships(p_source_type text, p_source_key text, p_relationships jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  v_source_id uuid; edge jsonb; from_id uuid; to_id uuid; tmp uuid; v_code text; v_sym boolean; v_claim uuid;
  v_conf real; v_vf date; v_vt date; edge_count integer := 0; inserted_count integer := 0;
BEGIN
  IF p_source_type NOT IN ('conversation','journal','note','import','manual') OR NULLIF(btrim(p_source_key),'') IS NULL OR length(p_source_key) > 300
    OR jsonb_typeof(p_relationships) <> 'array' OR jsonb_array_length(p_relationships) > 50 THEN
    RAISE EXCEPTION 'invalid relationship write payload';
  END IF;
  SELECT id INTO v_source_id FROM public.memory_sources WHERE user_id = owner_id AND source_type = p_source_type AND source_key = p_source_key;
  IF v_source_id IS NULL THEN RAISE EXCEPTION 'relationship source not found'; END IF;
  FOR edge IN SELECT value FROM jsonb_array_elements(p_relationships) LOOP
    IF jsonb_typeof(edge) <> 'object' OR NULLIF(btrim(edge->>'from_entity_name'),'') IS NULL OR NULLIF(btrim(edge->>'to_entity_name'),'') IS NULL
      OR NULLIF(btrim(edge->>'relation'),'') IS NULL OR length(edge->>'relation') > 100 THEN RAISE EXCEPTION 'invalid relationship edge'; END IF;
    from_id := public.memory_upsert_entity(edge->>'from_entity_name', edge->>'from_entity_type');
    to_id   := public.memory_upsert_entity(edge->>'to_entity_name',   edge->>'to_entity_type');
    IF from_id = to_id THEN RAISE EXCEPTION 'self relationship is not allowed'; END IF;
    v_code := COALESCE(NULLIF(btrim(edge->>'relation_type'),''), public.memory_relation_code(edge->>'relation'));
    SELECT is_symmetric INTO v_sym FROM public.memory_relation_types WHERE code = v_code;
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown relation_type %', v_code; END IF;
    IF v_sym AND from_id::text > to_id::text THEN tmp := from_id; from_id := to_id; to_id := tmp; END IF;
    v_conf := NULLIF(edge->>'confidence','')::real; v_vf := NULLIF(edge->>'valid_from','')::date; v_vt := NULLIF(edge->>'valid_to','')::date;
    v_claim := NULL;
    IF NULLIF(edge->>'claim_index','') IS NOT NULL THEN
      SELECT c.id INTO v_claim FROM public.memory_claims c WHERE c.user_id = owner_id AND c.source_id = v_source_id AND c.idempotency_key = (edge->>'claim_index');
    END IF;
    INSERT INTO public.memory_relationships(user_id,from_entity_id,to_entity_id,relation,relation_type,source_id,claim_id,confidence,valid_from,valid_to)
      VALUES(owner_id,from_id,to_id,btrim(edge->>'relation'),v_code,v_source_id,v_claim,v_conf,v_vf,v_vt)
      ON CONFLICT(user_id,from_entity_id,to_entity_id,relation,source_id) DO UPDATE SET
        relation_type = EXCLUDED.relation_type,
        claim_id   = COALESCE(public.memory_relationships.claim_id, EXCLUDED.claim_id),
        confidence = COALESCE(EXCLUDED.confidence, public.memory_relationships.confidence),
        valid_from = COALESCE(EXCLUDED.valid_from, public.memory_relationships.valid_from),
        valid_to   = COALESCE(EXCLUDED.valid_to,   public.memory_relationships.valid_to),
        updated_at = now();
    GET DIAGNOSTICS edge_count = ROW_COUNT; inserted_count := inserted_count + edge_count;
  END LOOP;
  RETURN jsonb_build_object('source_id', v_source_id, 'inserted', inserted_count);
END; $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.memory_resolve_entity(text,text)','public.memory_upsert_entity(text,text)','public.memory_relation_code(text)',
    'public.memory_merge_entities(uuid,uuid,text)','public.memory_write(jsonb)','public.memory_write_relationships(text,text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
