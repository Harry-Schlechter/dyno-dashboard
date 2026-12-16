-- Audit trail for the second-brain memory system.
-- Catches every write to memory_sources/memory_claims/memory_entities/memory_relationships
-- regardless of caller (agent tool call, entity-enrichment cron, manual psql, future code
-- paths) since it's implemented as DB triggers, not application-level logging.

CREATE TABLE IF NOT EXISTS public.memory_audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL,
  table_name  text NOT NULL,
  row_id      uuid NOT NULL,
  op          text NOT NULL CHECK (op IN ('INSERT', 'UPDATE')),
  actor       text NOT NULL DEFAULT current_user,
  old_row     jsonb,
  new_row     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS memory_audit_log_user_time ON public.memory_audit_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS memory_audit_log_table_row ON public.memory_audit_log (table_name, row_id);

ALTER TABLE public.memory_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS own_memory_audit_log ON public.memory_audit_log;
CREATE POLICY own_memory_audit_log ON public.memory_audit_log
  FOR SELECT USING (auth.uid() = user_id);

-- No UPDATE/DELETE policy: audit rows are append-only. Service-role (used by the
-- SECURITY DEFINER memory RPCs and by direct psql admin access) bypasses RLS entirely,
-- which is how the trigger function below inserts despite no INSERT policy existing.

CREATE OR REPLACE FUNCTION public.memory_audit_log_trigger()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.memory_audit_log(user_id, table_name, row_id, op, old_row, new_row)
  VALUES (
    COALESCE(NEW.user_id, OLD.user_id),
    TG_TABLE_NAME,
    COALESCE(NEW.id, OLD.id),
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS memory_sources_audit ON public.memory_sources;
CREATE TRIGGER memory_sources_audit
  AFTER INSERT OR UPDATE ON public.memory_sources
  FOR EACH ROW EXECUTE FUNCTION public.memory_audit_log_trigger();

DROP TRIGGER IF EXISTS memory_claims_audit ON public.memory_claims;
CREATE TRIGGER memory_claims_audit
  AFTER INSERT OR UPDATE ON public.memory_claims
  FOR EACH ROW EXECUTE FUNCTION public.memory_audit_log_trigger();

DROP TRIGGER IF EXISTS memory_entities_audit ON public.memory_entities;
CREATE TRIGGER memory_entities_audit
  AFTER INSERT OR UPDATE ON public.memory_entities
  FOR EACH ROW EXECUTE FUNCTION public.memory_audit_log_trigger();

DROP TRIGGER IF EXISTS memory_relationships_audit ON public.memory_relationships;
CREATE TRIGGER memory_relationships_audit
  AFTER INSERT OR UPDATE ON public.memory_relationships
  FOR EACH ROW EXECUTE FUNCTION public.memory_audit_log_trigger();

-- Convenience view: a human-readable feed of new memory activity, newest first.
CREATE OR REPLACE VIEW public.memory_audit_feed AS
SELECT
  a.id,
  a.created_at,
  a.table_name,
  a.op,
  a.row_id,
  CASE
    WHEN a.table_name = 'memory_claims' THEN a.new_row->>'claim'
    WHEN a.table_name = 'memory_sources' THEN a.new_row->>'title'
    WHEN a.table_name = 'memory_entities' THEN a.new_row->>'name'
    WHEN a.table_name = 'memory_relationships' THEN a.new_row->>'relation'
  END AS summary,
  CASE
    WHEN a.table_name = 'memory_claims' AND a.op = 'UPDATE'
         AND a.old_row->>'status' IS DISTINCT FROM a.new_row->>'status'
      THEN 'status: ' || (a.old_row->>'status') || ' -> ' || (a.new_row->>'status')
    WHEN a.table_name = 'memory_relationships' AND a.op = 'UPDATE'
         AND a.old_row->>'status' IS DISTINCT FROM a.new_row->>'status'
      THEN 'status: ' || (a.old_row->>'status') || ' -> ' || (a.new_row->>'status')
  END AS change_note,
  a.user_id
FROM public.memory_audit_log a
ORDER BY a.created_at DESC;
