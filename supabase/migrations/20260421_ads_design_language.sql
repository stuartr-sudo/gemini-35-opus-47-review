-- Ads compositor v2 — brand-level design language + font preference.
--
-- The HTML+Playwright compositor pipeline resolves a brand's design language
-- (e.g. modernist_editorial, quiet_editorial, conversational_type_led) on
-- every render. This column stores the explicit assignment. When null, the
-- pipeline falls back to suggestDesignLanguageFor() heuristic in
-- api/lib/designLanguages/index.js, then to 'modernist_editorial'.
ALTER TABLE brand_profiles
  ADD COLUMN IF NOT EXISTS design_language_id TEXT NULL;

COMMENT ON COLUMN brand_profiles.design_language_id IS
  'One of: modernist_editorial | quiet_editorial | conversational_type_led. Null = let the planner pick via heuristic.';

-- Brand-level font preference (future-facing, optional). Shape:
--   { "bias": "sans-forward" | "serif-forward" | null,
--     "heading_override": null | string,
--     "body_override":    null | string }
--
-- Currently only `bias` is consumed by the composition planner — it hints
-- the LLM toward Inter-dominant or Playfair-dominant headlines within the
-- fixed two-font palette loaded by the renderer.
ALTER TABLE brand_kit
  ADD COLUMN IF NOT EXISTS font_preference JSONB NULL;

COMMENT ON COLUMN brand_kit.font_preference IS
  'Optional font bias for the composition planner. Schema: { bias: "sans-forward" | "serif-forward" | null, heading_override: null, body_override: null }';
