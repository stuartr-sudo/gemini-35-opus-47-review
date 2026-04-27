-- 20260424c_content_producer_traces.sql
-- Append-only trace log. One row per contentProducer call. Stores the full
-- prompt + full response so a postmortem can reconstruct exactly what Opus
-- saw and emitted. Retained 30 days.

CREATE TABLE IF NOT EXISTS content_producer_traces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  workspace_run_id uuid REFERENCES workspace_runs(id) ON DELETE SET NULL,
  topic_index integer NOT NULL,
  topic_title text,
  output_config jsonb NOT NULL,
  distilled_brief_snapshot jsonb,
  system_prompt_bytes integer,
  user_prompt_bytes integer,
  response_pack jsonb,
  usage jsonb,
  cost_usd numeric(10,6),
  timing_ms integer,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);

CREATE INDEX IF NOT EXISTS content_producer_traces_run_idx
  ON content_producer_traces(workspace_run_id, topic_index);
CREATE INDEX IF NOT EXISTS content_producer_traces_expires_idx
  ON content_producer_traces(expires_at);
