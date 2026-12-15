-- Atomic, fixed-owner write RPC. Apply only after separate explicit approval; never run here.
-- Import retries with the same source key must have byte-equivalent canonical JSONB payloads.
CREATE OR REPLACE FUNCTION public.memory_write(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner_id CONSTANT uuid := 'ea8f4579-3ac6-4945-b64d-9daedeb63870';
  source_row public.memory_sources; expected_fingerprint text; claim_item jsonb; claim_id uuid; entity_id uuid;
  entity_name text; v_entity_type text; claim_index integer := 0; claim_key text; result_ids jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(payload) <> 'object' OR payload->>'source_type' NOT IN ('conversation','journal','note','import','manual')
    OR NULLIF(btrim(payload->>'source_key'),'') IS NULL OR length(payload->>'source_key') > 300
    OR NULLIF(btrim(payload->>'title'),'') IS NULL OR length(payload->>'title') > 300
    OR jsonb_typeof(payload->'claims') <> 'array'
    OR jsonb_array_length(payload->'claims') NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'invalid memory write payload';
  END IF;
  expected_fingerprint := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(payload::text, 'UTF8')), 'hex');
  INSERT INTO public.memory_sources(user_id,source_type,source_key,title,excerpt,occurred_at,idempotency_key,payload_fingerprint)
  VALUES(owner_id,payload->>'source_type',payload->>'source_key',payload->>'title',payload->>'excerpt',
    NULLIF(payload->>'occurred_at','')::timestamptz,(payload->>'source_type') || ':' || (payload->>'source_key'),expected_fingerprint)
  ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING * INTO source_row;
  IF source_row.id IS NULL THEN
    SELECT * INTO source_row FROM public.memory_sources
      WHERE user_id=owner_id AND idempotency_key=(payload->>'source_type') || ':' || (payload->>'source_key')
      FOR UPDATE;
    IF source_row.id IS NULL OR source_row.payload_fingerprint IS DISTINCT FROM expected_fingerprint THEN
      RAISE EXCEPTION 'source key already exists with a different or unverified payload';
    END IF;
  END IF;
  FOR claim_item IN SELECT value FROM jsonb_array_elements(payload->'claims') LOOP
    IF jsonb_typeof(claim_item) <> 'object' OR NULLIF(btrim(claim_item->>'claim'),'') IS NULL OR length(claim_item->>'claim') > 2000 THEN
      RAISE EXCEPTION 'invalid memory claim';
    END IF;
    entity_id := NULL; entity_name := NULLIF(btrim(claim_item->>'entity_name'),''); v_entity_type := NULLIF(btrim(claim_item->>'entity_type'),'');
    IF entity_name IS NOT NULL THEN
      IF length(entity_name)>200 OR (v_entity_type IS NOT NULL AND length(v_entity_type)>50) THEN RAISE EXCEPTION 'invalid entity'; END IF;
      INSERT INTO public.memory_entities(user_id,entity_type,name) VALUES(owner_id,COALESCE(v_entity_type,'topic'),entity_name)
      ON CONFLICT(user_id,entity_type,name) DO UPDATE SET updated_at=pg_catalog.now() RETURNING id INTO entity_id;
    END IF;
    claim_key := claim_index::text;
    INSERT INTO public.memory_claims(user_id,entity_id,source_id,claim,occurred_at,idempotency_key)
    VALUES(owner_id,entity_id,source_row.id,claim_item->>'claim',NULLIF(claim_item->>'occurred_at','')::timestamptz,claim_key)
    ON CONFLICT(user_id,source_id,idempotency_key) WHERE source_id IS NOT NULL AND idempotency_key IS NOT NULL
    DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING id INTO claim_id;
    result_ids := result_ids || jsonb_build_array(claim_id);
    claim_index := claim_index + 1;
  END LOOP;
  RETURN jsonb_build_object('source_id',source_row.id,'claim_ids',result_ids);
END; $$;
REVOKE ALL ON FUNCTION public.memory_write(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.memory_write(jsonb) TO service_role;
