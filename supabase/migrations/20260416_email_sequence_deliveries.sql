-- Phase 1: log of email sequence bundles exported to Brand Kit contact_email.
-- One row per (configuration, content_plan_item). Phase 2/3: gains
-- platform_sequence_id + synced_at columns for Klaviyo/HubSpot sync.

CREATE TABLE IF NOT EXISTS email_sequence_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  brand_kit_id UUID,
  configuration_id UUID NOT NULL,
  content_plan_item_id UUID NOT NULL,
  email_sequence_id UUID NOT NULL,
  recipient_email TEXT NOT NULL,
  cms_target TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_email_deliveries_config_item UNIQUE (configuration_id, content_plan_item_id)
);

CREATE INDEX IF NOT EXISTS idx_email_sequence_deliveries_config
  ON email_sequence_deliveries(configuration_id);

CREATE INDEX IF NOT EXISTS idx_email_sequence_deliveries_user
  ON email_sequence_deliveries(user_id);

COMMENT ON TABLE email_sequence_deliveries IS
  'Log of email sequence bundles exported to Brand Kit contact_email. Phase 1: Export only. Phase 2+: also used for Klaviyo/HubSpot sync status. status ∈ {pending, sent, failed}.';