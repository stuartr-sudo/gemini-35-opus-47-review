-- Phase 1: podcast day-1 script email target. Nullable — brands without podcast
-- tool don't need this. Launch endpoint enforces presence for podcast batches.

ALTER TABLE brand_kit
  ADD COLUMN IF NOT EXISTS contact_email TEXT;

COMMENT ON COLUMN brand_kit.contact_email IS
  'Email recipient for podcast day-1 script deliveries. Required when a Studio configuration includes a podcast batch.';
