-- Step 2 of CONTENT-TOOLS-PLAN-2026-04-23.md.
-- Brand Kit becomes the single source of truth for what a brand publishes.
-- brand_profiles.design_language_id already exists (added in 20260421_ads_design_language.sql).
-- Here we add the two remaining canonical fields: output_formats + format_platforms.

ALTER TABLE brand_profiles
  ADD COLUMN IF NOT EXISTS output_formats  text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS format_platforms jsonb  DEFAULT '{}';

COMMENT ON COLUMN brand_profiles.output_formats IS
  'Canonical list of formats this brand publishes: post | carousel | ad | … . The Workspace fans every selected topic into every format in this list.';

COMMENT ON COLUMN brand_profiles.format_platforms IS
  'Per-format platform map. Example: {"post":["linkedin","instagram","x"],"carousel":["linkedin"]}. Platform ids match the placements registered in api/lib/compositionPlanner.js.';
