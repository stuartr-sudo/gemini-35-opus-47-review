-- supabase/migrations/20260417_studio_redesign.sql
--
-- Content Studio redesign: adds production_defaults JSONB to brand_kit,
-- creates brand_topics_seen for topic dedup, extends social_posts for
-- multi-platform variants.

ALTER TABLE brand_kit
  ADD COLUMN IF NOT EXISTS production_defaults JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN brand_kit.production_defaults
  IS 'Per-brand production settings: enabled_formats, cadence, shorts/carousel/posts defaults. Consumed by Content Studio campaigns.';

CREATE TABLE IF NOT EXISTS brand_topics_seen (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_profile_id UUID NOT NULL REFERENCES brand_profiles(id) ON DELETE CASCADE,
  topic_title_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  topic_type TEXT NOT NULL CHECK (topic_type IN ('trending', 'fresh', 'evergreen')),
  source_url TEXT,
  payload JSONB NOT NULL,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ,
  UNIQUE (brand_profile_id, topic_title_hash)
);

CREATE INDEX IF NOT EXISTS brand_topics_seen_brand_idx
  ON brand_topics_seen(brand_profile_id, seen_at DESC);

ALTER TABLE social_posts
  ADD COLUMN IF NOT EXISTS platform_variants JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS platform_images JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS base_content TEXT,
  ADD COLUMN IF NOT EXISTS base_excerpt TEXT,
  ADD COLUMN IF NOT EXISTS image_layout TEXT,
  ADD COLUMN IF NOT EXISTS brand_kit_id UUID,
  ADD COLUMN IF NOT EXISTS style_preset TEXT,
  ADD COLUMN IF NOT EXISTS source_topic_id UUID;

COMMENT ON COLUMN social_posts.platform_variants
  IS 'Per-platform adapted content: { linkedin: {content, hashtags, length}, x: {...}, facebook: {...}, instagram: {...}, threads: {...} }';

COMMENT ON COLUMN social_posts.platform_images
  IS 'Per-platform Satori-composed image URLs (Supabase storage): { linkedin: "https://...", x: "...", ... }';
