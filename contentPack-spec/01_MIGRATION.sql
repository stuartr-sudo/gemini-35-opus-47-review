-- 01_MIGRATION.sql — contentPack schema (v1)
-- Status: DRAFT. Not applied. Review before running.
-- Project: uscmvlfleccbctuvhhcj (DoubleClick-Stitch-Provisioner)
--
-- Creates 4 tables:
--   1. multi_pass_scripts   — engagement-optimized scripts as reusable assets
--   2. script_usage         — per-(format × platform) tracking for operator UI
--   3. style_variations     — rewriter outputs as approvable rows
--   4. rewriter_prompts     — platform-wide prompt library
--
-- Existing tables referenced (not modified):
--   - public.brand_profiles            (brand-scoping)
--   - public.research_contexts         (research linkage)
--   - public.workspace_runs            (run linkage on usage)
--
-- RLS pattern mirrors workspace_runs (brand-scoped via user_id).

BEGIN;

-- ─────────────────────────────────────────────────────────────────────
-- 1. multi_pass_scripts
--    The engagement-optimized scripts produced by multiPassWriter,
--    persisted as reusable assets. One row per topic per brand.
--    Reused across formats / platforms / time.
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE public.multi_pass_scripts (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_profile_id      uuid          NOT NULL REFERENCES public.brand_profiles(id) ON DELETE CASCADE,
  user_id               uuid          NOT NULL,

  -- Topic identity
  topic_title           text          NOT NULL,
  topic_payload         jsonb         NOT NULL,   -- { title, hook_concept, story_context, payoff, source_url? }

  -- Script content (the writer's output, broken up so each rewriter pulls only what it needs)
  -- Beat shape: { beat_key, prose, visual_prompts[], fact_refs[] }
  --   beat_key:       hook | context | escalation_1 | escalation_2 | escalation_3 | climax | kicker | re_hook | buffer
  --   prose:          string (the rendered narration prose for this beat)
  --   visual_prompts: array of strings (1-8 prompts, multi-shot from the multiPassWriter)
  --   fact_refs:      array of strings ("s:i" / "f:i" / "p:i" / "c:i" / "h:<hat>:i")
  beats                 jsonb         NOT NULL,
  hook_variations       jsonb         NOT NULL,   -- array of hook variation objects (≥5 enforced below)
  narration_full        text,                     -- the full prose narration if needed for context
  emotion_arc           jsonb,                    -- emotion progression by beat
  virality_thesis       text,                     -- the writer's thesis on why this works
  sensory_report        jsonb,                    -- sensory validator output
  multi_pass_metadata   jsonb,                    -- timings, model versions, all _meta audit fields

  -- Research linkage
  research_id           uuid          REFERENCES public.research_contexts(id) ON DELETE SET NULL,
  research_snapshot     jsonb,                    -- copy of research_contexts.context_json at save time
                                                  -- (script self-contained even after research expires)

  -- Timestamps
  created_at            timestamptz   NOT NULL DEFAULT now(),
  updated_at            timestamptz   NOT NULL DEFAULT now(),

  -- Mandatory invariants (catch bad writes at the database boundary)
  CONSTRAINT multi_pass_scripts_beats_nonempty
    CHECK (jsonb_typeof(beats) = 'array' AND jsonb_array_length(beats) >= 1),
  CONSTRAINT multi_pass_scripts_hook_variations_min_5
    CHECK (jsonb_typeof(hook_variations) = 'array' AND jsonb_array_length(hook_variations) >= 5)
);

CREATE INDEX idx_multi_pass_scripts_brand_profile_id ON public.multi_pass_scripts (brand_profile_id);
CREATE INDEX idx_multi_pass_scripts_user_id          ON public.multi_pass_scripts (user_id);
CREATE INDEX idx_multi_pass_scripts_created_at       ON public.multi_pass_scripts (created_at DESC);

COMMENT ON TABLE  public.multi_pass_scripts IS
  'Engagement-optimized scripts from multiPassWriter. Reusable assets. Brand-scoped via FK.';
COMMENT ON COLUMN public.multi_pass_scripts.hook_variations IS
  '5 hook strategies (different material leads). Required ≥5. Missing triggers hook-only enrichment.';
COMMENT ON COLUMN public.multi_pass_scripts.research_snapshot IS
  'Snapshot of research_contexts.context_json at save time. Guarantees script is usable even if research_id expires.';

-- ─────────────────────────────────────────────────────────────────────
-- 2. script_usage
--    Operator-visibility tracking. Records which (format × platform)
--    combinations have been generated from a given script. Drives the
--    dropdown UI: "this script has been used for post.facebook ✓,
--    carousel.linkedin ✓, ad.meta ✗".
--    Multiple rows per (script, format, platform) allowed for history.
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE public.script_usage (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id         uuid          NOT NULL REFERENCES public.multi_pass_scripts(id) ON DELETE CASCADE,
  brand_profile_id  uuid          NOT NULL REFERENCES public.brand_profiles(id) ON DELETE CASCADE,
  style_language    text          NOT NULL,
  format            text          NOT NULL,
  platform          text          NOT NULL,
  slot_key          text          NOT NULL,
  used_at           timestamptz   NOT NULL DEFAULT now(),
  run_id            uuid                                              -- references workspace_runs(id) loosely; not FK to allow log persistence after run cleanup
);

CREATE INDEX idx_script_usage_script_id          ON public.script_usage (script_id);
CREATE INDEX idx_script_usage_brand_style        ON public.script_usage (brand_profile_id, style_language);
CREATE INDEX idx_script_usage_format_platform    ON public.script_usage (script_id, format, platform);

COMMENT ON TABLE public.script_usage IS
  'One row per rewriter run that generated output from a script. UI uses DISTINCT (format, platform) per script_id.';

-- ─────────────────────────────────────────────────────────────────────
-- 3. style_variations
--    The rewriter outputs as approvable rows. One row per
--    (script × style × format × platform × beat × variation_index).
--    Operator approves (KEEP) / edits (EDIT) / deletes (torch) via UI.
--    Status 'pending' = just produced. Status 'keep' = approved as-is.
--    Status 'edited' = operator hand-edited (edited_content populated).
--    Deletion is hard delete (no soft delete; "we don't save trash").
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE public.style_variations (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id         uuid          NOT NULL REFERENCES public.multi_pass_scripts(id) ON DELETE CASCADE,
  brand_profile_id  uuid          NOT NULL REFERENCES public.brand_profiles(id) ON DELETE CASCADE,
  style_language    text          NOT NULL,                     -- looked up from brand_profiles.design_language_id at generate time
  format            text          NOT NULL,                     -- post | carousel | story | ad | google_rsa
  platform          text          NOT NULL,                     -- facebook | linkedin | instagram | meta | google
  slot_key          text          NOT NULL,
  beat_key          text          NOT NULL,                     -- hook | context | escalation_1 | escalation_2 | climax | kicker | cta
                                                                -- OR slide_0 | slide_1 | ... for carousel/story
  variation_index   int           NOT NULL,                     -- 0..4 for hook beat; 0..1 for other beats
  content           jsonb         NOT NULL,                     -- complete beat output (headline, eyebrow, body, marker_word, image_prompt, _fact_refs, etc.)
                                                                -- exact sub-keys depend on the style's slot contract
  status            text          NOT NULL DEFAULT 'pending'
                                  CHECK (status IN ('pending', 'keep', 'edited')),
  edited_content    jsonb,                                      -- populated when operator hand-edits; takes precedence on render
  created_at        timestamptz   NOT NULL DEFAULT now(),
  approved_at       timestamptz
);

CREATE INDEX idx_style_variations_script               ON public.style_variations (script_id);
CREATE INDEX idx_style_variations_brand_style_format   ON public.style_variations (brand_profile_id, style_language, format, platform);
CREATE INDEX idx_style_variations_status_approved      ON public.style_variations (status) WHERE status IN ('keep', 'edited');

COMMENT ON TABLE  public.style_variations IS
  'Rewriter outputs as approvable rows. Compositions are cartesian product of "keep"/"edited" rows.';
COMMENT ON COLUMN public.style_variations.content IS
  'Full beat content: keys depend on style. brutalist post hook = { headline, eyebrow?, marker_word, image_prompt, _fact_refs }.';
COMMENT ON COLUMN public.style_variations.edited_content IS
  'Operator hand-edits replace content fields. Render-tier reads edited_content first, falls back to content.';

-- ─────────────────────────────────────────────────────────────────────
-- 4. rewriter_prompts
--    Platform-wide prompt library. One active row per (style_language ×
--    format × platform). Versioning supported via UNIQUE(_, version)
--    + partial unique index on is_active.
--    Populated by an external AI consuming the brief in
--    contentPack-spec/02_REWRITER_PROMPT_AUTHORING_BRIEF.md.
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE public.rewriter_prompts (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  style_language        text          NOT NULL,
  format                text          NOT NULL,
  platform              text          NOT NULL,
  system_prompt         text          NOT NULL,                 -- the full cached system prompt
  user_prompt_template  text          NOT NULL,                 -- template with {{script}} {{slot}} {{vocab_filters}} placeholders
  input_schema          jsonb         NOT NULL,                 -- JSON Schema for the rewriter's tool_use input (Zod-derivable)
  version               int           NOT NULL DEFAULT 1,
  is_active             boolean       NOT NULL DEFAULT true,
  notes                 text,                                   -- change-log line per version (why this version exists)
  created_at            timestamptz   NOT NULL DEFAULT now(),
  updated_at            timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT rewriter_prompts_unique_version
    UNIQUE (style_language, format, platform, version)
);

CREATE UNIQUE INDEX idx_rewriter_prompts_active_unique
  ON public.rewriter_prompts (style_language, format, platform)
  WHERE is_active = true;

COMMENT ON TABLE  public.rewriter_prompts IS
  'Platform-wide prompt library. ~60 rows expected (4 styles × 5 formats × ~3 platforms each).';
COMMENT ON COLUMN public.rewriter_prompts.system_prompt IS
  'Full self-contained system prompt for this (style, format, platform). No shared kernel above this.';
COMMENT ON COLUMN public.rewriter_prompts.user_prompt_template IS
  'Template string. Supported placeholders: {{script.beats}}, {{script.hook_variations}}, {{script.narration_full}}, {{script.research_snapshot}}, {{slot.format}}, {{slot.platform}}, {{slot.slide_count}}, {{slot.card_roles}}, {{slot.placement.dimensions}}, {{vocab_filters.forbidden_terms}}, {{vocab_filters.preferred_terms}}, {{vocab_filters.prohibited_phrases}}.';

-- ─────────────────────────────────────────────────────────────────────
-- RLS policies
-- Pattern: brand-scoped via user_id, mirrors workspace_runs.
-- ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.multi_pass_scripts  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.script_usage        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.style_variations    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewriter_prompts    ENABLE ROW LEVEL SECURITY;

-- multi_pass_scripts: user owns their brand's scripts (user_id direct on table)
CREATE POLICY "users_select_own_scripts"  ON public.multi_pass_scripts FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "users_insert_own_scripts"  ON public.multi_pass_scripts FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "users_update_own_scripts"  ON public.multi_pass_scripts FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "users_delete_own_scripts"  ON public.multi_pass_scripts FOR DELETE USING (user_id = auth.uid());

-- script_usage: gated by parent script ownership
CREATE POLICY "users_select_own_script_usage"
  ON public.script_usage FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = script_usage.script_id AND s.user_id = auth.uid()));
CREATE POLICY "users_insert_own_script_usage"
  ON public.script_usage FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = script_usage.script_id AND s.user_id = auth.uid()));

-- style_variations: gated by parent script ownership
CREATE POLICY "users_select_own_variations"
  ON public.style_variations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = style_variations.script_id AND s.user_id = auth.uid()));
CREATE POLICY "users_insert_own_variations"
  ON public.style_variations FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = style_variations.script_id AND s.user_id = auth.uid()));
CREATE POLICY "users_update_own_variations"
  ON public.style_variations FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = style_variations.script_id AND s.user_id = auth.uid()));
CREATE POLICY "users_delete_own_variations"
  ON public.style_variations FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.multi_pass_scripts s WHERE s.id = style_variations.script_id AND s.user_id = auth.uid()));

-- rewriter_prompts: read-only for authenticated users; service role writes (admin / prompt-AI workflow)
CREATE POLICY "authenticated_read_rewriter_prompts"
  ON public.rewriter_prompts FOR SELECT
  USING (auth.role() = 'authenticated');
-- (No INSERT/UPDATE/DELETE policies for non-service-role. Service role bypasses RLS.)

-- ─────────────────────────────────────────────────────────────────────
-- updated_at trigger function (idempotent: replace if exists)
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER multi_pass_scripts_set_updated_at
  BEFORE UPDATE ON public.multi_pass_scripts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER rewriter_prompts_set_updated_at
  BEFORE UPDATE ON public.rewriter_prompts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMIT;

-- ─────────────────────────────────────────────────────────────────────
-- Rollback (manual; kept here so it's findable):
-- ─────────────────────────────────────────────────────────────────────
-- BEGIN;
--   DROP TABLE IF EXISTS public.style_variations    CASCADE;
--   DROP TABLE IF EXISTS public.script_usage        CASCADE;
--   DROP TABLE IF EXISTS public.multi_pass_scripts  CASCADE;
--   DROP TABLE IF EXISTS public.rewriter_prompts    CASCADE;
--   -- Do NOT drop public.set_updated_at() — it may be in use elsewhere.
-- COMMIT;
