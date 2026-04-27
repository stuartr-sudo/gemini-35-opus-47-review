-- Studio Configurations — the "mission briefing" per brand
CREATE TABLE IF NOT EXISTS studio_configurations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  username text,
  brand_kit_id uuid,
  brand_profile_id uuid,
  name text NOT NULL DEFAULT 'Untitled Configuration',
  autopilot_mode text DEFAULT 'manual' CHECK (autopilot_mode IN ('autopilot', 'review', 'manual')),
  status text DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  duration_weeks integer DEFAULT 12,
  tool_configs jsonb DEFAULT '{}',
  schedule_config jsonb DEFAULT '{}',
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Studio Tool Batches — per-tool, per-batch topic lists + production settings
CREATE TABLE IF NOT EXISTS studio_tool_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  configuration_id uuid NOT NULL REFERENCES studio_configurations(id) ON DELETE CASCADE,
  tool text NOT NULL CHECK (tool IN ('shorts', 'linkedin', 'carousel', 'email', 'ads', 'podcast')),
  batch_key text NOT NULL,
  batch_label text,
  topics jsonb NOT NULL DEFAULT '[]',
  production_settings jsonb NOT NULL DEFAULT '{}',
  schedule jsonb DEFAULT '{}',
  topic_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- Extend content_plan_items with tool routing + batch tracking
ALTER TABLE content_plan_items
  ADD COLUMN IF NOT EXISTS tool text,
  ADD COLUMN IF NOT EXISTS batch_id uuid,
  ADD COLUMN IF NOT EXISTS production_config jsonb DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS configuration_id uuid,
  ADD COLUMN IF NOT EXISTS shorts_draft_id uuid,
  ADD COLUMN IF NOT EXISTS podcast_episode_id uuid,
  ADD COLUMN IF NOT EXISTS email_sequence_id uuid;

-- Extend content_plans with configuration link
ALTER TABLE content_plans
  ADD COLUMN IF NOT EXISTS configuration_id uuid,
  ADD COLUMN IF NOT EXISTS autopilot_mode text DEFAULT 'manual';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_studio_configs_user ON studio_configurations(user_id);
CREATE INDEX IF NOT EXISTS idx_studio_configs_brand ON studio_configurations(brand_kit_id);
CREATE INDEX IF NOT EXISTS idx_studio_batches_config ON studio_tool_batches(configuration_id);
CREATE INDEX IF NOT EXISTS idx_studio_batches_tool ON studio_tool_batches(tool);
CREATE INDEX IF NOT EXISTS idx_plan_items_tool ON content_plan_items(tool);
CREATE INDEX IF NOT EXISTS idx_plan_items_config ON content_plan_items(configuration_id);

-- RLS
ALTER TABLE studio_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_tool_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own configurations"
  ON studio_configurations FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users can manage batches via configuration ownership"
  ON studio_tool_batches FOR ALL
  USING (
    configuration_id IN (
      SELECT id FROM studio_configurations WHERE user_id = auth.uid()
    )
  );
