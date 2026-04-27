-- Phase 1: log of day-1 podcast script emails sent to Brand Kit contact_email.
-- One row per (configuration, batch) send attempt.

CREATE TABLE IF NOT EXISTS podcast_script_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  brand_kit_id UUID,
  configuration_id UUID NOT NULL,
  batch_id UUID NOT NULL,
  episode_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  recipient_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_podcast_deliveries_config_batch UNIQUE (configuration_id, batch_id)
);

CREATE INDEX IF NOT EXISTS idx_podcast_script_deliveries_config
  ON podcast_script_deliveries(configuration_id);

CREATE INDEX IF NOT EXISTS idx_podcast_script_deliveries_user
  ON podcast_script_deliveries(user_id);

COMMENT ON TABLE podcast_script_deliveries IS
  'Log of day-1 podcast script emails sent on Studio configuration launch. One row per batch. status ∈ {pending, sent, failed}.';
