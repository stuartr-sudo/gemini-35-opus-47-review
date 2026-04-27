-- Session 3B: per-item Production tab overrides.
-- Sparse JSONB — null or {} means "inherit from brand_kit.production_defaults".
-- Shape mirrors brand_kit.production_defaults (shorts/carousel/posts sub-objects).

ALTER TABLE content_plan_items
  ADD COLUMN IF NOT EXISTS production_overrides JSONB;

COMMENT ON COLUMN content_plan_items.production_overrides IS
  'Per-item Production tab overrides. Merged with brand_kit.production_defaults at generation time via deepMerge. Null or empty object = inherit everything from brand.';
