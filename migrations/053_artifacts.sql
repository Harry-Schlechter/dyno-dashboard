-- Database-tracked agent-generated artifacts, replacing the old static "Spaces" registry
-- (src/pages/generated/registry.ts) and the mini's untracked local-filesystem HTML files
-- (~/.openclaw/artifacts/*.html, served by artifact_server.py). See dashboard.md and the
-- artifacts migration plan for the full design.
--
-- Storage model: one public bucket for all artifact HTML. "Private" is enforced by RLS on
-- THIS table (a private row won't show up in a logged-out or other-user's query) — not by
-- restricting the storage object itself, matching the trust model the pre-existing
-- /shared/:id route (SharedArtifactPage.tsx) already assumed before any upload path existed.

CREATE TABLE IF NOT EXISTS artifacts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug         text NOT NULL,                  -- URL-safe id; also the storage object path (slug.html)
  title        text NOT NULL,
  kind         text NOT NULL DEFAULT 'other' CHECK (kind IN ('morning', 'trip', 'project', 'report', 'plan', 'other')),
  status       text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'archived')),
  visibility   text NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  storage_path text NOT NULL,                  -- object path inside bucket 'artifacts'
  summary      text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_artifacts_user_status ON artifacts (user_id, status, created_at DESC);

ALTER TABLE artifacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "artifacts owner all" ON artifacts;
CREATE POLICY "artifacts owner all" ON artifacts
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Public bucket: the mini uploads with the service key (bypasses RLS); the dashboard and
-- /shared/:id read objects straight off the public Storage URL, same as tv-photos' pattern
-- except that bucket is private -- this one is intentionally public at the bucket level.
INSERT INTO storage.buckets (id, name, public)
VALUES ('artifacts', 'artifacts', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "artifacts public read" ON storage.objects;
CREATE POLICY "artifacts public read" ON storage.objects
  FOR SELECT USING (bucket_id = 'artifacts');
