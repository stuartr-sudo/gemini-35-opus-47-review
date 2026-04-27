-- Phase 4: DeBono × Schwartz Audience Research Engine
-- Adds structured audience research data to brand_profiles.

-- Single JSONB column stores the complete research output.
-- Structure:
-- {
--   "version": 1,
--   "researched_at": "2026-04-17T...",
--   "awareness_assessment": {
--     "primary_stage": "problem_aware",
--     "confidence": 0.82,
--     "reasoning": "...",
--     "stage_distribution": { "unaware": 0.15, "problem_aware": 0.55, "solution_aware": 0.25, "product_aware": 0.05 }
--   },
--   "hats": {
--     "white": { "insights": [...], "raw_evidence": [{ "quote": "...", "source_url": "...", "source_type": "reddit", "verbatim": true, "context": "..." }] },
--     "red": { ... },
--     "black": { ... },
--     "yellow": { ... },
--     "green": { ... },
--     "blue": { ... }
--   },
--   "recommended_pairings": [
--     { "hat": "red", "awareness": "problem_aware", "weight": 5, "rationale": "..." }
--   ],
--   "sources_searched": 12,
--   "sources_analyzed": 8,
--   "search_queries_used": [...]
-- }
ALTER TABLE brand_profiles
ADD COLUMN IF NOT EXISTS audience_research jsonb DEFAULT NULL;

-- Track when research was last run (indexed for staleness checks)
ALTER TABLE brand_profiles
ADD COLUMN IF NOT EXISTS audience_research_at timestamptz DEFAULT NULL;

-- Version counter for incremental research runs
ALTER TABLE brand_profiles
ADD COLUMN IF NOT EXISTS audience_research_version integer DEFAULT 0;

-- Index for querying profiles that need research refresh
CREATE INDEX IF NOT EXISTS idx_brand_profiles_research_at
ON brand_profiles (audience_research_at)
WHERE audience_research_at IS NOT NULL;

COMMENT ON COLUMN brand_profiles.audience_research IS 'DeBono × Schwartz structured audience research: hat analysis with verbatim evidence + awareness stage assessment';
COMMENT ON COLUMN brand_profiles.audience_research_at IS 'When audience research was last completed';
COMMENT ON COLUMN brand_profiles.audience_research_version IS 'Incremental version counter for research runs';
