-- 20260424b_content_producer_batches.sql
-- Tracks Anthropic Batch API submissions for the new unified contentProducer.
-- Mirrors the shape of distiller_batches so the cron poller can reuse the
-- same state transitions (in_progress → processing → ended / failed).

CREATE TABLE IF NOT EXISTS content_producer_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  workspace_run_id uuid NOT NULL REFERENCES workspace_runs(id) ON DELETE CASCADE,
  anthropic_batch_id text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress','processing','ended','failed')),
  anthropic_status text,
  expected_custom_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  results_persisted boolean NOT NULL DEFAULT false,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE INDEX IF NOT EXISTS content_producer_batches_run_idx
  ON content_producer_batches(workspace_run_id);
CREATE INDEX IF NOT EXISTS content_producer_batches_status_idx
  ON content_producer_batches(status) WHERE status IN ('in_progress','processing');
