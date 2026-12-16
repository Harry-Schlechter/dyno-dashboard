-- Prevent a stable source idempotency key from silently changing provenance.
-- Existing rows remain NULL and will reject retries until explicitly reviewed.
ALTER TABLE public.memory_sources
  ADD COLUMN IF NOT EXISTS payload_fingerprint text;
