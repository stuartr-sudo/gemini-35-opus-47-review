-- ── Extend existing CHARACTERS table for series/recurring use ──────────
-- The characters table already exists (storyboard system) with columns:
--   id, user_id, name, image_url (NOT NULL), description, created_at
-- We add recurring-character fields without breaking existing rows.

ALTER TABLE characters ALTER COLUMN image_url DROP NOT NULL;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS brand_kit_id uuid REFERENCES brand_kit(id) ON DELETE SET NULL;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS role text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS voice_style text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS personality text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS history text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS reference_image_url text;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS tags text[];
ALTER TABLE characters ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id);
CREATE INDEX IF NOT EXISTS idx_characters_brand ON characters(brand_kit_id);

-- Ensure RLS is enabled with a user-manage policy (may already exist)
ALTER TABLE characters ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'characters' AND policyname = 'Users manage own characters') THEN
    CREATE POLICY "Users manage own characters" ON characters FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

-- ── SERIES (multi-episode narrative arcs) ───────────────────────────────

CREATE TABLE IF NOT EXISTS series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_kit_id uuid REFERENCES brand_kit(id) ON DELETE SET NULL,

  title text NOT NULL DEFAULT 'Untitled Series',
  topic text NOT NULL,
  story_context text,
  niche text NOT NULL,

  total_episodes int NOT NULL DEFAULT 6 CHECK (total_episodes BETWEEN 2 AND 20),
  episode_duration_seconds int NOT NULL DEFAULT 65,

  arc_plan jsonb,
  visual_style text,
  visual_motifs jsonb DEFAULT '[]'::jsonb,

  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','planned','producing','complete','archived')),

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE series ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'series' AND policyname = 'Users manage own series') THEN
    CREATE POLICY "Users manage own series" ON series FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_series_user ON series(user_id);
CREATE INDEX IF NOT EXISTS idx_series_brand ON series(brand_kit_id);

-- ── SERIES_EPISODES ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS series_episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  episode_number int NOT NULL,
  title text NOT NULL,

  plan jsonb NOT NULL,
  production_package jsonb,

  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','generating','ready','producing','rendered','published','failed')),

  video_url text,
  draft_id uuid,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  UNIQUE(series_id, episode_number)
);

ALTER TABLE series_episodes ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'series_episodes' AND policyname = 'Users manage own series episodes') THEN
    CREATE POLICY "Users manage own series episodes" ON series_episodes FOR ALL USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_episodes_series ON series_episodes(series_id, episode_number);
CREATE INDEX IF NOT EXISTS idx_episodes_user ON series_episodes(user_id);

-- ── SERIES_CHARACTERS junction ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS series_characters (
  series_id uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  role_in_series text,

  PRIMARY KEY (series_id, character_id)
);

ALTER TABLE series_characters ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'series_characters' AND policyname = 'Users manage own series_characters') THEN
    CREATE POLICY "Users manage own series_characters" ON series_characters FOR ALL USING (
      EXISTS (SELECT 1 FROM series WHERE series.id = series_characters.series_id AND series.user_id = auth.uid())
    );
  END IF;
END $$;

-- ── updated_at triggers ────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION update_timestamp() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS characters_updated_at ON characters;
CREATE TRIGGER characters_updated_at BEFORE UPDATE ON characters
  FOR EACH ROW EXECUTE FUNCTION update_timestamp();

DROP TRIGGER IF EXISTS series_updated_at ON series;
CREATE TRIGGER series_updated_at BEFORE UPDATE ON series
  FOR EACH ROW EXECUTE FUNCTION update_timestamp();

DROP TRIGGER IF EXISTS episodes_updated_at ON series_episodes;
CREATE TRIGGER episodes_updated_at BEFORE UPDATE ON series_episodes
  FOR EACH ROW EXECUTE FUNCTION update_timestamp();
