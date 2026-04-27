# contentPack — design spec

This folder is **specification only**. No code is applied. Read the docs,
green-light the parts you want, then migrate / build / iterate.

## What this replaces

`api/lib/contentProducer/` (the v3-v6 single-call multi-format emitter
that bypassed the multi-pass writer). That whole folder gets deleted
when the new pipeline ships. Imports of it from `api/lib/workspaceRunner.js`
and elsewhere are removed in the same change.

The multi-pass writer in `api/lib/fichteanWriter/` is **untouched**.
It produces engagement-optimized scripts. The new pipeline reshapes
those scripts into per-output containers — it does not rewrite the
engagement engine.

## What gets built

```
api/lib/contentPack/                    ← new folder
  index.js                              ← orchestrator. Single export: generate({...})
  scriptStore.js                        ← Supabase wrapper for multi_pass_scripts
  beatTransform.js                      ← maps multiPassWriter beat shape (legacy) → contentPack beat shape
  hookEnrichment.js                     ← fallback for legacy scripts missing hook_variations[]
  rewriter.js                           ← single rewriter module (parameterized, not 4 modules)
  mechanicalGate.js                     ← per-emission validator (em-dash, forbidden, marker, fact-refs, platform rules)
  compose.js                            ← cartesian product of approved variations → calls renderEmission
  beatToFieldMap.js                     ← documented script-beat → emission-field mapping per format

api/lib/                                ← INFRA — moved from contentProducer/, retained
  outputConfig.js                       ← unchanged
  renderEmission.js                     ← unchanged (compose.js calls this directly)
  brandPalette.js                       ← unchanged
```

Plus a new Supabase migration (4 tables) and a prompt library populated
by an external AI consuming the brief in this folder.

## Reading order

1. `01_MIGRATION.sql` — the 4-table schema migration. Read this first.
   Tables: `multi_pass_scripts` (script storage), `script_usage`
   (operator visibility — "which platforms have used this script"),
   `style_variations` (rewriter outputs as approvable rows),
   `rewriter_prompts` (platform-wide prompt library).
2. `05_RUNTIME_DATA_FLOW.md` — what happens end-to-end when the operator
   triggers a generate-or-reuse run. Read this second to understand how
   the tables and prompts are used at runtime.
3. `02_REWRITER_PROMPT_AUTHORING_BRIEF.md` — the spec your prompt-writing
   AI consumes to produce the per-(style × format × platform) rewriter
   prompts that get stored in the `rewriter_prompts` table. ~60 prompts
   total.
4. `03_HOOK_ENRICHMENT_INPUT_CONTRACT.md` — for legacy scripts missing
   `hook_variations[]`. Inputs/outputs locked. You write the prompt.
5. `04_MECHANICAL_GATE_SPEC.md` — the per-emission validator that runs
   after each rewriter call. Em-dash detection, forbidden-term sweep,
   marker-word verbatim check, etc. Mechanical-only (no editorial
   judgment — that's the multi-pass writer's job).

## Architectural decisions, locked

- **Multi-pass writer is the engagement engine** (untouched). Produces
  one script per topic. Reused across formats / platforms / time.
- **Script is persisted as a first-class asset.** Every multi-pass run
  saves to `multi_pass_scripts` before any rewriter sees it. The
  orchestrator accepts an optional `scriptId` to bypass the writer
  call and load an existing script ("reuse" mode).
- **Hook variations are mandatory.** Every saved script has ≥5 hooks.
  Enforced by `CHECK` constraint. Missing → enrichment fires.
- **Style language is platform-wide and preconfigured per brand.**
  4 styles: `brutalist | quiet_editorial | duotone_editorial |
  magazine_cover_portrait`. Brand kit picks one
  (`brand_profiles.design_language_id`). Operator does not choose at
  generate time.
- **Rewriter prompts are data, not code.** Stored in `rewriter_prompts`
  table, ~60 rows (4 styles × 5 formats × ~3 platforms). Written by an
  external AI consuming the brief in this folder. Updated via
  re-running the AI; no code deploys.
- **No shared kernel.** Each prompt row is self-contained. Some
  duplication; no composition logic; no v3-v6 bleeding risk.
- **One Opus call per output.** Carousel = one call producing all
  slides as one structured output. Ad = one call producing all
  variations. Post / story / google_rsa = one call each.
- **Variations:** rewriter emits 5 hook variations + 2 of every other
  beat. Each variation = one row in `style_variations`. Operator
  approves / edits / deletes per row.
- **Compositions = cartesian product of `keep` rows.** No
  compositions table. Render fires once per combination.
- **REWRITE workflow:** new row replaces the old. Old is hard-deleted.
  No audit trail.
- **Cross-brand script reuse: rejected.** Brand-scoped via foreign
  keys.
- **Stories format included from day one** (9:16 tappable, similar to
  carousel). Adding it now avoids a re-touch of every prompt later.
- **Editorial judge: gone.** The multi-pass writer's reviewer pass
  certifies the script. The mechanical gate is the only post-rewriter
  check, and it's hygiene-only (no editorial judgment).
- **Per-output failure isolation.** One slot's gate failure routes
  that slot to needs_review; other slots in the pack proceed normally.

## What's NOT in this spec

- The **writer prompts** (multi-pass writer enrichment for
  hook_variations[]). Stuart owns those. The contentPack consumes
  whatever the writer produces; it does not modify the writer.
- The **approval UI** (KEEP / EDIT / REWRITE / DELETE per variation
  row, multi-topic batch approval, format-shaped previews). UI work,
  not backend spec.
- The **render-tier image generation flow** (initial images from script
  prompts, "test images" button for variants). Render-tier behavior;
  out of scope here. May involve a future migration to add
  `image_urls jsonb` on `workspace_run_outputs`.

## Status

Phase 0 verification done; Phase 1 spec edits applied per
`PHASE_0_FINDINGS.md`. Migration applied; building.

## Phase 0 / Phase 1 corrections (applied 2026-04-26)

- `brand_kits.design_language_id` was wrong — it lives on
  `brand_profiles`. Spec corrected throughout.
- `briefDistiller`'s function is `distillBrief(...)` not `distill(...)`,
  and it requires `{ topic, brandKit, brandProfile, researchContext }`
  (not just `{ topic, brandProfile }`). Spec corrected.
- `multiPassWriter` returns the legacy beat shape `{ beat_type,
  voiceover, visual_prompts[], text_overlay }`, not the contentPack
  shape `{ beat_key, prose, visual_prompts[], fact_refs[] }`. A new
  `beatTransform.js` module (build step 4.0) translates between them.
  Migration's `beats` jsonb keeps `visual_prompts[]` as an ARRAY (not
  collapsed) to preserve multi-shot information.
- `outputConfig.js`, `renderEmission.js`, `brandPalette.js` are
  shared infra — moved to `api/lib/` (not `contentPack/`). They are
  NOT in the Phase 6 delete list.
- The orchestrator does NOT read `brandHandoff.research?._id`; instead
  the workspace runner passes `researchContext.id` directly into
  `contentPack.generate()` for the `research_id` save.
- `compose.js` invokes `renderEmission(...)` synchronously after
  inserting the workspace_run_outputs row — no separate "render-picker"
  service exists today.
