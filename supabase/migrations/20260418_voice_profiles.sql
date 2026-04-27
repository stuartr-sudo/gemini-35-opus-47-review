CREATE TABLE IF NOT EXISTS voice_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_kit_id uuid REFERENCES brand_kit(id) ON DELETE SET NULL,

  name text NOT NULL,
  description text,
  source_type text NOT NULL DEFAULT 'user_sample' CHECK (source_type IN ('user_sample','creator_transcripts','past_scripts','brand_voice')),

  source_text text NOT NULL,
  fingerprint jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE voice_profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'voice_profiles' AND policyname = 'Users manage own voice profiles') THEN
    CREATE POLICY "Users manage own voice profiles" ON voice_profiles FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_voice_profiles_user ON voice_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_profiles_brand ON voice_profiles(brand_kit_id);

CREATE OR REPLACE FUNCTION update_voice_profiles_timestamp() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS voice_profiles_updated_at ON voice_profiles;
CREATE TRIGGER voice_profiles_updated_at BEFORE UPDATE ON voice_profiles
  FOR EACH ROW EXECUTE FUNCTION update_voice_profiles_timestamp();
