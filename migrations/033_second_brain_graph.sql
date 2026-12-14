-- Second brain: source-backed graph records. Review and apply manually; never run against production here.
CREATE TABLE IF NOT EXISTS memory_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('conversation','journal','note','import','manual')),
  source_key text, title text NOT NULL, excerpt text, source_uri text,
  occurred_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), idempotency_key text,
  UNIQUE (user_id, idempotency_key), UNIQUE (user_id, id)
);
CREATE TABLE IF NOT EXISTS memory_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL, name text NOT NULL, description text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entity_type, name), UNIQUE (user_id, id)
);
CREATE TABLE IF NOT EXISTS memory_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_id uuid, source_id uuid,
  claim text NOT NULL, status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded','retracted')),
  confidence real CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)), occurred_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), supersedes_id uuid,
  UNIQUE (user_id, id),
  FOREIGN KEY (user_id, entity_id) REFERENCES memory_entities(user_id,id) ON DELETE SET NULL (entity_id),
  FOREIGN KEY (user_id, source_id) REFERENCES memory_sources(user_id,id) ON DELETE SET NULL (source_id),
  FOREIGN KEY (user_id, supersedes_id) REFERENCES memory_claims(user_id,id) ON DELETE SET NULL (supersedes_id)
);
CREATE TABLE IF NOT EXISTS memory_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_entity_id uuid NOT NULL, to_entity_id uuid NOT NULL,
  relation text NOT NULL, source_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), CHECK (from_entity_id <> to_entity_id)
  ,FOREIGN KEY (user_id, from_entity_id) REFERENCES memory_entities(user_id,id) ON DELETE CASCADE
  ,FOREIGN KEY (user_id, to_entity_id) REFERENCES memory_entities(user_id,id) ON DELETE CASCADE
  ,FOREIGN KEY (user_id, source_id) REFERENCES memory_sources(user_id,id) ON DELETE SET NULL (source_id)
);
CREATE INDEX IF NOT EXISTS memory_claims_user_status_time ON memory_claims(user_id,status,occurred_at DESC);
CREATE INDEX IF NOT EXISTS memory_claims_search ON memory_claims USING gin (to_tsvector('english', claim));
CREATE INDEX IF NOT EXISTS memory_entities_search ON memory_entities USING gin (to_tsvector('english', name || ' ' || coalesce(description,'')));
CREATE INDEX IF NOT EXISTS memory_relationships_from ON memory_relationships(user_id,from_entity_id);
CREATE INDEX IF NOT EXISTS memory_relationships_to ON memory_relationships(user_id,to_entity_id);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['memory_sources','memory_entities','memory_claims','memory_relationships'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', 'own_'||t,t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', 'own_'||t,t);
  END LOOP;
END $$;
-- pgvector embeddings, ingestion, correction workflows, and graph RPCs are deferred.
