-- TV canvas (tv.harryschlechter.com): agent->TV scene control, TV->agent events,
-- photo montage manifest, morning check-ins, and a private photo bucket.
-- See dyno-tv-canvas-plan.md. RLS is explicit on every table (a table with RLS on and
-- zero policies silently returns nothing to a client session).

-- 1. Scene state: exactly one row per user; the agent upserts it, the TV subscribes (realtime).
CREATE TABLE IF NOT EXISTS tv_state (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  scene      text NOT NULL DEFAULT 'ambient',
  params     jsonb NOT NULL DEFAULT '{}'::jsonb,
  private    boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Events from the TV back to the agent (remote selections, scene changes, errors).
CREATE TABLE IF NOT EXISTS tv_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type       text NOT NULL,
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tv_events_user_created ON tv_events (user_id, created_at DESC);

-- 3. Photo manifest for the ambient montage (files live in storage bucket 'tv-photos').
CREATE TABLE IF NOT EXISTS tv_photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  path       text NOT NULL,                -- object path inside bucket tv-photos
  sha256     text NOT NULL,
  width      integer,
  height     integer,
  taken_at   timestamptz,
  album      text NOT NULL DEFAULT 'sydney',
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, sha256)
);
CREATE INDEX IF NOT EXISTS idx_tv_photos_active ON tv_photos (user_id, album) WHERE active;

-- 4. Morning check-ins and other TV answers (generic so the flow can evolve without migrations).
CREATE TABLE IF NOT EXISTS tv_checkins (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date       date NOT NULL,
  kind       text NOT NULL,                -- e.g. 'shoulder', 'sleep_feel', 'energy', 'mood', 'rest_day'
  value      jsonb NOT NULL,               -- e.g. {"score": 3, "note": "..."}
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date, kind)
);

-- RLS: owner-only on all four.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tv_state','tv_events','tv_photos','tv_checkins'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "%s owner all" ON %I', t, t);
    EXECUTE format('CREATE POLICY "%s owner all" ON %I FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', t, t);
  END LOOP;
END $$;

-- Realtime for scene switching.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'tv_state') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE tv_state;
  END IF;
END $$;

-- Private bucket for resized photos; owner can read (signed URLs); uploads come from the mini (service key).
INSERT INTO storage.buckets (id, name, public)
VALUES ('tv-photos', 'tv-photos', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "tv-photos owner read" ON storage.objects;
CREATE POLICY "tv-photos owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'tv-photos');
