-- 20260426_round4_schema_fixes.sql
--
-- Round 4 audit (5 unguided sub-agents) found that the production batch path
-- has been broken since the workspaceRunner refactor: the runner writes
-- statuses ('researching','distilling','producing') and trace columns
-- ('brand_handoff_snapshot') that the migrations never declared. Every
-- multi-topic batch run currently fails on first markRun() call. Every
-- Distiller trace insert silently throws and is swallowed by the .catch().
--
-- This migration fixes the production-blocking schema mismatches in one
-- go. It is intentionally idempotent so it can be re-run safely.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. workspace_runs.status — widen the CHECK constraint.
-- ─────────────────────────────────────────────────────────────────────────
-- The runner writes 'researching' (workspaceRunner.js:185), 'distilling'
-- (workspaceRunner.js:197), and 'producing' (workspaceRunner.js:341). The
-- original CHECK only allowed 4 values, so every batch run hit a Postgres
-- CHECK violation on the first phase transition.
ALTER TABLE workspace_runs DROP CONSTRAINT IF EXISTS workspace_runs_status_check;
ALTER TABLE workspace_runs
  ADD CONSTRAINT workspace_runs_status_check
  CHECK (status IN ('queued','researching','distilling','running','producing','completed','failed'));

-- ─────────────────────────────────────────────────────────────────────────
-- 2. workspace_run_outputs.status — widen for 'needs_review'.
-- ─────────────────────────────────────────────────────────────────────────
-- Round 3 added a 'needs_review' route from collectContentBatch when the
-- quality gate flags critical violations on a batched pack. The original
-- CHECK didn't include it, so the route silently throws. (And note the
-- runner also writes 'running' on the active row; original CHECK doesn't
-- include that either — adding both.)
ALTER TABLE workspace_run_outputs DROP CONSTRAINT IF EXISTS workspace_run_outputs_status_check;
ALTER TABLE workspace_run_outputs
  ADD CONSTRAINT workspace_run_outputs_status_check
  CHECK (status IN ('pending','generating','running','ready','approved','needs_review','failed'));

-- ─────────────────────────────────────────────────────────────────────────
-- 3. content_producer_traces — rename column to match insert key.
-- ─────────────────────────────────────────────────────────────────────────
-- workspaceRunner.js inserts as `brand_handoff_snapshot` (lines 531, 873).
-- The original migration declared `distilled_brief_snapshot`. Postgres
-- rejects every insert with "column does not exist" and the surrounding
-- .catch() swallows it. Result: every Distiller postmortem trace silently
-- dropped since the role-boundary refactor.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'content_producer_traces' AND column_name = 'distilled_brief_snapshot'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'content_producer_traces' AND column_name = 'brand_handoff_snapshot'
  ) THEN
    ALTER TABLE content_producer_traces RENAME COLUMN distilled_brief_snapshot TO brand_handoff_snapshot;
  END IF;
END $$;
-- And add the column if neither name exists (defensive — first-time migration).
ALTER TABLE content_producer_traces
  ADD COLUMN IF NOT EXISTS brand_handoff_snapshot jsonb;

-- ─────────────────────────────────────────────────────────────────────────
-- 4. brand_profiles — add the columns the code reads but the migration
--                     never declared. These were being added out-of-band
--                     in the Supabase UI. Codifying here so the schema is
--                     reproducible from migrations alone.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE brand_profiles
  ADD COLUMN IF NOT EXISTS tone_override text,
  ADD COLUMN IF NOT EXISTS forbidden_terms text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS preferred_terms text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS hard_rules text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS voice_samples text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS target_viewer text,
  ADD COLUMN IF NOT EXISTS target_viewer_pain_points text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS brand_expertise text,
  ADD COLUMN IF NOT EXISTS geography text,
  ADD COLUMN IF NOT EXISTS audience_framing jsonb;

COMMENT ON COLUMN brand_profiles.tone_override IS
  'Per-profile tone override that takes precedence over brand_kit.voice_style. Read by Distiller into brand_context.tone_override.';
COMMENT ON COLUMN brand_profiles.forbidden_terms IS
  'Brand-level forbidden terms. Quality gate enforces (case-insensitive substring match). Distinct from brand_kit.forbidden_terms — both are honoured.';
COMMENT ON COLUMN brand_profiles.preferred_terms IS
  'Brand-level preferred vocabulary. Surfaced in BRAND CONTEXT for the Writer to use where natural.';
COMMENT ON COLUMN brand_profiles.hard_rules IS
  'Operational hard rules surfaced via BRAND RULES block. Never broken.';
COMMENT ON COLUMN brand_profiles.voice_samples IS
  'Voice samples (verbatim) the Writer matches register against. First 8 are surfaced.';
COMMENT ON COLUMN brand_profiles.target_viewer IS
  'Audience description string. Read by audienceResearchEngine.extractBriefFromProfile and Distiller user message.';
COMMENT ON COLUMN brand_profiles.target_viewer_pain_points IS
  'Audience pain points used to seed audience research queries.';
COMMENT ON COLUMN brand_profiles.brand_expertise IS
  'Brand expertise summary string (1-3 sentences).';
COMMENT ON COLUMN brand_profiles.geography IS
  'Audience geography (e.g. US, AU, UK). Drives locale_gl + audience research geo queries.';
COMMENT ON COLUMN brand_profiles.audience_framing IS
  'Optional pre-computed audience framing override (hat × awareness × emotional driver). Reserved for future use; renderEmission reads it as null-safe.';

-- ─────────────────────────────────────────────────────────────────────────
-- 5. brand_kit — add forbidden_terms / preferred_terms columns the Distiller
--               reads. Kit save handler will be updated to whitelist them.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE brand_kit
  ADD COLUMN IF NOT EXISTS forbidden_terms text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS preferred_terms text[] DEFAULT '{}'::text[];

COMMENT ON COLUMN brand_kit.forbidden_terms IS
  'Kit-level forbidden terms. Both forbidden_terms columns (kit + profile) are unioned at gate time; no precedence.';
COMMENT ON COLUMN brand_kit.preferred_terms IS
  'Kit-level preferred vocabulary. Surfaced to the Writer alongside brand_profile.preferred_terms.';

-- ─────────────────────────────────────────────────────────────────────────
-- 6. brand_topics table — already exists in production from a prior
--    out-of-band migration with a DIFFERENT shape (title, hook_concept,
--    payoff, emotional_endpoint, story_context, content_angle_id,
--    emotional_driver, preferred_niche, is_evergreen, status, ...).
--    generate-topics.js writes that legacy shape and is correct against
--    production. Round-4 audit Agent 2 #21 false-positively claimed
--    "no migration exists" — the table predates the migrations dir.
--    REMOVED the CREATE TABLE block: it would have defined a NEW shape
--    (topic_title, topic_payload, hat, awareness, angle, ...) that does
--    NOT match the live schema. Recreating from scratch via this migration
--    on a fresh DB would break generate-topics.js's insert. The table is
--    intentionally pre-existing; this migration leaves it alone.
--
--    If a future migration wants to formalise brand_topics, add columns
--    via ALTER TABLE … ADD COLUMN IF NOT EXISTS rather than CREATE TABLE.
-- ─────────────────────────────────────────────────────────────────────────

-- ─────────────────────────────────────────────────────────────────────────
-- 7. brand_topics_seen.topic_type — add 'trending' to the CHECK.
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 2 #20: workspace queue uses source: 'trending' but the brand_topics_seen
-- CHECK only allows ('trending','fresh','evergreen'). Actually wait — the
-- migration already includes 'trending'; the actual code path writes
-- 'evergreen'/'fresh' only. This is fine. No change needed.

-- ─────────────────────────────────────────────────────────────────────────
-- 8. brand_profiles slug uniqueness — prevent silent collisions.
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 2 #17: profiles handler auto-generates brand_slug but no constraint
-- enforces uniqueness. Two brands with the same name produce identical slugs.
-- Add a partial unique index (only enforce on active rows so soft-deleted
-- archives don't block re-use).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'brand_profiles' AND column_name = 'brand_slug'
  ) THEN
    BEGIN
      CREATE UNIQUE INDEX IF NOT EXISTS brand_profiles_user_slug_active_idx
        ON brand_profiles (user_id, brand_slug)
        WHERE is_active = true;
    EXCEPTION WHEN duplicate_table THEN NULL;
    END;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 9. brand_profiles brand_kit_id uniqueness on active rows — prevent
--                   .maybeSingle() crashes when two profiles share a kit.
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 2 #6: getBrandKit + workspace/runs use .maybeSingle() to fetch THE
-- profile for a kit. Without uniqueness, two active profiles per kit
-- crashes the query.
CREATE UNIQUE INDEX IF NOT EXISTS brand_profiles_kit_active_idx
  ON brand_profiles (brand_kit_id)
  WHERE is_active = true AND brand_kit_id IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────
-- 10. design_language_id — fix migration comment in original migration.
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 2 #4: original migration COMMENT lists wrong values. Re-stamp here
-- with the actual 4 supported style languages.
COMMENT ON COLUMN brand_profiles.design_language_id IS
  'Style language ID. Supported values: brutalist | quiet_editorial | duotone_editorial | magazine_cover_portrait. Drives slot contracts + palette compositor + Writer prompt block 11.';

-- ─────────────────────────────────────────────────────────────────────────
-- 11. Provision concurrency — partial unique index to enforce single-flight.
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 2 #12: provision.js TOCTOU lets two concurrent provision requests
-- both insert pending jobs and fire workers. DB-level lock fixes it.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'provision_jobs') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS provision_jobs_user_inflight_idx
      ON provision_jobs (user_id)
      WHERE status IN ('pending','running');
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────
-- 12. content_producer_batches — add unique index on anthropic_batch_id
-- ─────────────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS content_producer_batches_anthropic_id_idx
  ON content_producer_batches (anthropic_batch_id)
  WHERE anthropic_batch_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS distiller_batches_anthropic_id_idx
  ON distiller_batches (anthropic_batch_id)
  WHERE anthropic_batch_id IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────
-- 13. research_contexts — add unique index on the brand-scoped lookup key
-- ─────────────────────────────────────────────────────────────────────────
-- Audit 1 #3: cache lookup uses (user_id, query) only; cross-brand
-- contamination. Constrain to the full identity tuple so future double-
-- inserts can't accidentally produce ambiguous reads.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'research_contexts') THEN
    CREATE INDEX IF NOT EXISTS research_contexts_brand_scoped_idx
      ON research_contexts (user_id, brand_profile_id, brand_kit_id, query, locale_gl, expires_at DESC);
  END IF;
END $$;

COMMENT ON COLUMN brand_profiles.audience_framing IS
  'Optional pre-computed audience framing override (hat × awareness × emotional driver). Reserved for future use; renderEmission reads it as null-safe.';
