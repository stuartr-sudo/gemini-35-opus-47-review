CREATE TABLE IF NOT EXISTS script_patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_kit_id uuid REFERENCES brand_kit(id) ON DELETE SET NULL,

  -- Source tracking
  source_type text NOT NULL DEFAULT 'shorts_builder' CHECK (source_type IN ('shorts_builder','series_episode','imported')),
  source_ref text,
  series_id uuid,
  draft_id uuid,

  -- Content
  title text,
  niche text NOT NULL,
  topic text,
  narration_full text,

  -- Extracted pattern fingerprint
  pattern jsonb NOT NULL,

  -- Performance feedback (user-provided)
  performance_tag text CHECK (performance_tag IN ('viral','good','average','flop','unknown')),
  views_count int,
  engagement_rate numeric,
  performance_notes text,

  -- Metadata
  emotional_driver text,
  content_angle_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  tagged_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE script_patterns ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'script_patterns' AND policyname = 'Users manage own script patterns') THEN
    CREATE POLICY "Users manage own script patterns" ON script_patterns FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_script_patterns_user ON script_patterns(user_id);
CREATE INDEX IF NOT EXISTS idx_script_patterns_brand ON script_patterns(brand_kit_id);
CREATE INDEX IF NOT EXISTS idx_script_patterns_niche ON script_patterns(niche);
CREATE INDEX IF NOT EXISTS idx_script_patterns_performance ON script_patterns(performance_tag) WHERE performance_tag IS NOT NULL;

CREATE OR REPLACE FUNCTION update_script_patterns_timestamp() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS script_patterns_updated_at ON script_patterns;
CREATE TRIGGER script_patterns_updated_at BEFORE UPDATE ON script_patterns
  FOR EACH ROW EXECUTE FUNCTION update_script_patterns_timestamp();
