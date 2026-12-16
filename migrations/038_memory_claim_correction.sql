-- Atomic, source-backed claim correction for the authenticated dashboard.
-- Apply only after review; this migration is not run by the app.
CREATE OR REPLACE FUNCTION public.memory_correct_claim(
  p_claim_id uuid,
  p_corrected_claim text,
  p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  owner_id uuid := auth.uid();
  old_claim public.memory_claims;
  new_source_id uuid;
  new_claim_id uuid;
  source_key text;
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'sign in before correcting memory';
  END IF;
  IF p_claim_id IS NULL OR NULLIF(btrim(p_corrected_claim), '') IS NULL
     OR length(p_corrected_claim) > 2000 OR length(coalesce(p_reason, '')) > 1000 THEN
    RAISE EXCEPTION 'invalid correction payload';
  END IF;

  SELECT * INTO old_claim
  FROM public.memory_claims
  WHERE id = p_claim_id AND user_id = owner_id AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'active claim not found';
  END IF;
  IF btrim(p_corrected_claim) = old_claim.claim THEN
    RAISE EXCEPTION 'correction must change the claim';
  END IF;

  source_key := 'correction:' || p_claim_id::text || ':' || pg_catalog.gen_random_uuid()::text;
  INSERT INTO public.memory_sources(
    user_id, source_type, source_key, title, excerpt, occurred_at, idempotency_key
  ) VALUES (
    owner_id, 'manual', source_key,
    'Correction: ' || left(old_claim.claim, 250),
    NULLIF(btrim(p_reason), ''), old_claim.occurred_at, 'manual:' || source_key
  ) RETURNING id INTO new_source_id;

  UPDATE public.memory_claims SET status = 'superseded'
  WHERE id = old_claim.id AND user_id = owner_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'claim changed while correcting; retry from the latest version';
  END IF;

  INSERT INTO public.memory_claims(
    user_id, entity_id, source_id, claim, occurred_at, supersedes_id, idempotency_key
  ) VALUES (
    owner_id, old_claim.entity_id, new_source_id, btrim(p_corrected_claim),
    old_claim.occurred_at, old_claim.id, '0'
  ) RETURNING id INTO new_claim_id;

  RETURN jsonb_build_object('source_id', new_source_id, 'claim_id', new_claim_id);
END;
$$;
REVOKE ALL ON FUNCTION public.memory_correct_claim(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memory_correct_claim(uuid, text, text) TO authenticated;
