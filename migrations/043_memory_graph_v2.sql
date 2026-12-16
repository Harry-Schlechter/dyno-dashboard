-- 043: knowledge-graph schema v2 (additive). Applied 2026-12-16.
-- Adds: many-to-many claim<->entity links, entity aliases + merge bookkeeping,
-- controlled relation vocabulary, and richer relationship edges.
-- memory_relationships was empty when this was written, so no data conversion is needed.

-- 1. Controlled relation vocabulary (lookup table, not an enum: values can be added/aliased/retired without ALTER TYPE).
CREATE TABLE IF NOT EXISTS public.memory_relation_types (
  code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z_]{1,48}$'),
  inverse_code text,
  is_symmetric boolean NOT NULL DEFAULT false,
  description text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}'
);
ALTER TABLE public.memory_relation_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS read_memory_relation_types ON public.memory_relation_types;
CREATE POLICY read_memory_relation_types ON public.memory_relation_types FOR SELECT TO authenticated USING (true);

INSERT INTO public.memory_relation_types(code, inverse_code, is_symmetric, description, aliases) VALUES
 ('spouse_of','spouse_of',true,'Legally married','{married_to,husband_of,wife_of}'),
 ('partner_of','partner_of',true,'Romantic partner / fiance(e) / dating','{engaged_to,fiance_of,fiancee_of,dating,girlfriend_of,boyfriend_of}'),
 ('parent_of','child_of',false,'A is a parent of B','{father_of,mother_of}'),
 ('child_of','parent_of',false,'A is a child of B','{son_of,daughter_of}'),
 ('sibling_of','sibling_of',true,'Siblings','{brother_of,sister_of}'),
 ('relative_of','relative_of',true,'Other family relation','{cousin_of,uncle_of,aunt_of,grandparent_of,family_of}'),
 ('friend_of','friend_of',true,'Friends','{friends_with,close_friend_of}'),
 ('knows','knows',true,'Acquaintance / has met','{acquainted_with}'),
 ('colleague_of','colleague_of',true,'Works or worked together','{coworker_of,works_with}'),
 ('mentor_of','mentee_of',false,'A mentors B','{mentors}'),
 ('mentee_of','mentor_of',false,'A is mentored by B','{mentored_by}'),
 ('manages','reports_to',false,'A manages B','{manager_of}'),
 ('reports_to','manages',false,'A reports to B','{}'),
 ('works_at','employs',false,'Person works at organization','{employed_by,employee_of,works_for}'),
 ('employs','works_at',false,'Organization employs person','{}'),
 ('studied_at','has_student',false,'Person studied/studies at an institution','{student_at,attends_school,attended_school}'),
 ('has_student','studied_at',false,'Institution has student','{}'),
 ('lives_in','home_of',false,'Person lives in place','{resides_in,lived_in}'),
 ('home_of','lives_in',false,'Place is home of person','{}'),
 ('located_in','contains',false,'A is located inside B','{based_in,in}'),
 ('contains','located_in',false,'A contains B','{}'),
 ('member_of','has_member',false,'Person belongs to group/team','{belongs_to,part_of_group}'),
 ('has_member','member_of',false,'Group has member','{}'),
 ('owns','owned_by',false,'A owns B','{has,possesses}'),
 ('owned_by','owns',false,'A is owned by B','{}'),
 ('attended','attended_by',false,'Person attended event','{went_to,participated_in}'),
 ('attended_by','attended',false,'Event attended by person','{}'),
 ('organized','organized_by',false,'Person/org organized event','{hosted,planned}'),
 ('organized_by','organized',false,'Event organized by','{}'),
 ('part_of','has_part',false,'A is part of B','{component_of}'),
 ('has_part','part_of',false,'A has part B','{}'),
 ('supports','supported_by',false,'A supports B (financially or otherwise)','{provides_for}'),
 ('supported_by','supports',false,'A is supported by B','{}'),
 ('interested_in','interest_of',false,'Person is interested in topic/activity','{likes,enjoys,hobby,plays}'),
 ('interest_of','interested_in',false,'Topic is an interest of person','{}'),
 ('uses','used_by',false,'A uses B','{depends_on}'),
 ('used_by','uses',false,'A is used by B','{}'),
 ('travels_to','visited_by',false,'Person travels/traveled to place','{visited,traveled_to,trip_to}'),
 ('visited_by','travels_to',false,'Place visited by person','{}'),
 ('related_to','related_to',true,'Generic fallback when no specific relation fits','{associated_with,connected_to}')
ON CONFLICT (code) DO NOTHING;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relation_types_inverse_fk') THEN
    ALTER TABLE public.memory_relation_types ADD CONSTRAINT memory_relation_types_inverse_fk
      FOREIGN KEY (inverse_code) REFERENCES public.memory_relation_types(code);
  END IF;
END $$;

-- 2. Entities: merge bookkeeping.
ALTER TABLE public.memory_entities
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS canonical_id uuid,
  ADD COLUMN IF NOT EXISTS merged_at timestamptz;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_entities_status_check') THEN
    ALTER TABLE public.memory_entities ADD CONSTRAINT memory_entities_status_check CHECK (status IN ('active','merged'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_entities_merge_consistency') THEN
    ALTER TABLE public.memory_entities ADD CONSTRAINT memory_entities_merge_consistency
      CHECK ((status='merged') = (canonical_id IS NOT NULL) AND (canonical_id IS NULL OR canonical_id <> id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_entities_canonical_fk') THEN
    ALTER TABLE public.memory_entities ADD CONSTRAINT memory_entities_canonical_fk
      FOREIGN KEY (user_id, canonical_id) REFERENCES public.memory_entities(user_id, id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS memory_entities_name_lower ON public.memory_entities (user_id, lower(btrim(name)));

-- 3. Aliases (e.g. "Syd", "Sydney Gilmore" -> Sydney). Same alias may point at several entities (two Sams); resolution reports ambiguity.
CREATE TABLE IF NOT EXISTS public.memory_entity_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_id uuid NOT NULL,
  alias text NOT NULL CHECK (length(btrim(alias)) BETWEEN 1 AND 200),
  alias_norm text GENERATED ALWAYS AS (lower(btrim(alias))) STORED,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entity_id, alias_norm),
  FOREIGN KEY (user_id, entity_id) REFERENCES public.memory_entities(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS memory_entity_aliases_lookup ON public.memory_entity_aliases (user_id, alias_norm);

-- 4. Many-to-many claim <-> entity links. memory_claims.entity_id stays as the "primary subject" for backward compatibility.
CREATE TABLE IF NOT EXISTS public.memory_claim_entities (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  claim_id uuid NOT NULL,
  entity_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'mentioned' CHECK (role IN ('subject','object','mentioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (claim_id, entity_id),
  FOREIGN KEY (user_id, claim_id) REFERENCES public.memory_claims(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, entity_id) REFERENCES public.memory_entities(user_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS memory_claim_entities_entity ON public.memory_claim_entities (user_id, entity_id);
INSERT INTO public.memory_claim_entities(user_id, claim_id, entity_id, role)
  SELECT user_id, id, entity_id, 'subject' FROM public.memory_claims WHERE entity_id IS NOT NULL
  ON CONFLICT DO NOTHING;

-- 5. Relationships: controlled type + confidence + lifecycle + validity window + supporting claim.
--    `relation` stays as the free-text label as extracted; `relation_type` is the controlled value used for queries/UI.
ALTER TABLE public.memory_relationships
  ADD COLUMN IF NOT EXISTS relation_type text NOT NULL DEFAULT 'related_to' REFERENCES public.memory_relation_types(code),
  ADD COLUMN IF NOT EXISTS confidence real,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS valid_from date,
  ADD COLUMN IF NOT EXISTS valid_to date,
  ADD COLUMN IF NOT EXISTS claim_id uuid,
  ADD COLUMN IF NOT EXISTS supersedes_id uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_confidence_check') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_confidence_check CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_status_check') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_status_check CHECK (status IN ('active','superseded','retracted'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_validity_check') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_validity_check CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_user_id_id_key') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_user_id_id_key UNIQUE (user_id, id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_claim_fk') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_claim_fk
      FOREIGN KEY (user_id, claim_id) REFERENCES public.memory_claims(user_id, id) ON DELETE SET NULL (claim_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memory_relationships_supersedes_fk') THEN
    ALTER TABLE public.memory_relationships ADD CONSTRAINT memory_relationships_supersedes_fk
      FOREIGN KEY (user_id, supersedes_id) REFERENCES public.memory_relationships(user_id, id) ON DELETE SET NULL (supersedes_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS memory_relationships_type ON public.memory_relationships (user_id, relation_type, status);

-- 6. Merge audit log (snapshot is enough to undo a merge by hand).
CREATE TABLE IF NOT EXISTS public.memory_entity_merge_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kept_id uuid NOT NULL, merged_id uuid NOT NULL,
  merged_snapshot jsonb NOT NULL, reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. RLS for the new tables (same own-rows policy as 033).
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['memory_entity_aliases','memory_claim_entities','memory_entity_merge_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'own_'||t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', 'own_'||t, t);
  END LOOP;
END $$;
