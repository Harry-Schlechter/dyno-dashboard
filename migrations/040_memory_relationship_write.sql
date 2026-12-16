-- Source-backed, retry-safe relationship edge writer. Apply through the normal reviewed migration process.
CREATE UNIQUE INDEX IF NOT EXISTS memory_relationships_source_edge_unique
  ON public.memory_relationships(user_id, from_entity_id, to_entity_id, relation, source_id);

CREATE OR REPLACE FUNCTION public.memory_write_relationships(p_source_type text, p_source_key text, p_relationships jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  source_id uuid; edge jsonb; from_id uuid; to_id uuid; edge_count integer := 0; inserted_count integer := 0;
BEGIN
  IF p_source_type NOT IN ('conversation','journal','note','import','manual') OR NULLIF(btrim(p_source_key),'') IS NULL OR length(p_source_key)>300
    OR jsonb_typeof(p_relationships)<>'array' OR jsonb_array_length(p_relationships)>50 THEN
    RAISE EXCEPTION 'invalid relationship write payload';
  END IF;
  SELECT id INTO source_id FROM public.memory_sources
    WHERE user_id=owner_id AND source_type=p_source_type AND source_key=p_source_key;
  IF source_id IS NULL THEN RAISE EXCEPTION 'relationship source not found'; END IF;
  FOR edge IN SELECT value FROM jsonb_array_elements(p_relationships) LOOP
    IF jsonb_typeof(edge)<>'object' OR NULLIF(btrim(edge->>'from_entity_name'),'') IS NULL OR NULLIF(btrim(edge->>'to_entity_name'),'') IS NULL
      OR NULLIF(btrim(edge->>'relation'),'') IS NULL OR length(edge->>'from_entity_name')>200 OR length(edge->>'to_entity_name')>200
      OR length(edge->>'relation')>100 THEN RAISE EXCEPTION 'invalid relationship edge'; END IF;
    INSERT INTO public.memory_entities(user_id,entity_type,name) VALUES(owner_id,COALESCE(NULLIF(edge->>'from_entity_type',''),'topic'),btrim(edge->>'from_entity_name'))
      ON CONFLICT(user_id,entity_type,name) DO UPDATE SET updated_at=pg_catalog.now() RETURNING id INTO from_id;
    INSERT INTO public.memory_entities(user_id,entity_type,name) VALUES(owner_id,COALESCE(NULLIF(edge->>'to_entity_type',''),'topic'),btrim(edge->>'to_entity_name'))
      ON CONFLICT(user_id,entity_type,name) DO UPDATE SET updated_at=pg_catalog.now() RETURNING id INTO to_id;
    IF from_id=to_id THEN RAISE EXCEPTION 'self relationship is not allowed'; END IF;
    INSERT INTO public.memory_relationships(user_id,from_entity_id,to_entity_id,relation,source_id)
      VALUES(owner_id,from_id,to_id,btrim(edge->>'relation'),source_id)
      ON CONFLICT(user_id,from_entity_id,to_entity_id,relation,source_id) DO NOTHING;
    GET DIAGNOSTICS edge_count = ROW_COUNT; inserted_count := inserted_count + edge_count;
  END LOOP;
  RETURN jsonb_build_object('source_id',source_id,'inserted',inserted_count);
END; $$;
REVOKE ALL ON FUNCTION public.memory_write_relationships(text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.memory_write_relationships(text,text,jsonb) TO service_role;
