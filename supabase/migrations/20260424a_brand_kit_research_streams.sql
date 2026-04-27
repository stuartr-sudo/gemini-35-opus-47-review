-- 20260424a_brand_kit_research_streams.sql
-- Per-brand control over which Exa/SERP streams run during per-topic research.
-- PAA is deliberately excluded from the default set — PAA belongs in topic
-- discovery (/api/brands/generate-topics), not per-topic research.

ALTER TABLE brand_kit
  ADD COLUMN IF NOT EXISTS research_streams jsonb NOT NULL DEFAULT
  '{"enabled":["exa_news","exa_contents","serp_news","serp_trends","forums","case_law"]}'::jsonb;

COMMENT ON COLUMN brand_kit.research_streams IS
  'Per-brand per-topic research-stream config. Shape: {enabled:[streamKey,...]}.
   Stream keys must match topicResearcher.js stream registry. PAA + youtube +
   competitor_ads excluded by default.';
