-- Step 6 of CONTENT-TOOLS-PLAN-2026-04-23.md — the sequential runner.
--
-- A "run" is one click of Generate in /workspace. Queue is snapshotted into
-- items jsonb; each queue item × brand-configured format × platform produces
-- one workspace_run_outputs row.

CREATE TABLE IF NOT EXISTS workspace_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_kit_id uuid NOT NULL,
  brand_profile_id uuid,
  design_language_id text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','completed','failed')),
  progress jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS workspace_runs_user_created_idx
  ON workspace_runs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_run_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES workspace_runs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_index int NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('trending','paa')),
  source_topic_title text NOT NULL,
  format text NOT NULL,
  platform text NOT NULL,
  placement_id text,
  title text,
  copy text,
  hashtags text[] DEFAULT '{}',
  image_url text,
  plan jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','generating','ready','approved','failed')),
  approved_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_run_outputs_run_idx
  ON workspace_run_outputs (run_id, item_index, format, platform);

ALTER TABLE workspace_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_run_outputs ENABLE ROW LEVEL SECURITY;

CREATE POLICY workspace_runs_select ON workspace_runs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY workspace_runs_insert ON workspace_runs
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY workspace_runs_update ON workspace_runs
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY workspace_run_outputs_select ON workspace_run_outputs
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY workspace_run_outputs_insert ON workspace_run_outputs
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY workspace_run_outputs_update ON workspace_run_outputs
  FOR UPDATE USING (auth.uid() = user_id);

COMMENT ON TABLE workspace_runs IS
  'One row per Generate click in /workspace. Holds queue snapshot + processing status.';
COMMENT ON TABLE workspace_run_outputs IS
  'Per-item × format × platform outputs produced by a workspace_run. Review UI shows one card per row.';
