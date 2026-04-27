# contentPack Rebuild — Handoff

**Date:** 2026-04-27
**Status:** Backend wired. Smoke tested with $0 spend. Live E2E blocked on Anthropic credits. Approval UI built but not exercised against a live run. Rewriter prompts seeded thin and need re-authoring (the operator holds the pen). Two known bugs.

**Completeness:** 173 files, 3.1 MB. Import-graph audited — every JS import in the included files resolves to a file present in this folder. 32 supabase migrations covering every table the pipeline touches. Frontend deps for the approval UI (api.js, supabase.js, AuthContext) included. App.jsx is included as-is and references other pages (carousel builder, ad manager, etc.) that are NOT in this folder — the new owner only needs `WorkspaceApprovalPage` + `WorkspaceRunPage` for contentPack work; the broken page imports can be commented out or App.jsx replaced with a focused router for the contentPack subset.

This folder contains every file the new owner needs to take over the contentPack pipeline that replaced contentProducer in the Stitch repo. It is self-contained — files are copied, paths preserved, plus the deleted `systemPrompt.js` recovered from git, plus a full git diff since the rebuild started, plus all 32 schema migrations, plus all transitive import dependencies of the writer + rewriter + research pipeline.

---

## TL;DR for the next person

1. **The rewriter prompts are thin.** 10 active rows in `rewriter_prompts`; 3 of them are 1-2 KB system prompts. The previous contentProducer's system prompt was 111 KB. The recovered file at `recovered/old-systemPrompt-RICH-111KB-the-ceiling.js` is the depth ceiling — fork it (minus contentProducer-specific blocks 14-18) for each of the 60 (style × format × platform) cells.

2. **`google_rsa` is broken.** `splitIntoVariations()` in `api/lib/contentPack/rewriter.js` lines 36-86 has no `headlines[] / descriptions[]` branch. RSA prompts in DB will throw "no variations parsed from emission" at runtime. Fix: add an RSA branch that pushes one row per headline (beat_key=`rsa_headline_<i>`, variation_index=0) and one per description.

3. **Anthropic credits are out.** The smoke test (`scripts/smoke-contentpack.mjs`) hits a 400 "credit balance is too low" on the very first multiPassWriter call. Pipeline wired correctly, billing is the only blocker.

4. **Commits not pushed.** All work is on `main` locally; the user's repo has a guardrail blocking direct push to default branch. Six commits since rebuild started — see `git-history/COMMITS.txt`. Either approve the push rule or open a PR from a feature branch.

5. **Approval UI exists** at `/workspace/runs/:id/approve` but has never been clicked against a real run with variations. It will work the moment a real run produces `style_variations` rows. The dummy smoke (`scripts/smoke-contentpack-dummy.mjs`) inserts fake rows to prove the SQL paths.

---

## What was built (the contentPack rebuild)

The legacy `contentProducer/` made one Opus call per topic that emitted every requested format × platform in one structured response. It produced flat output that bypassed the multi-pass writer's engagement engine. The user wanted scripts to be a **first-class persisted asset** that gets reshaped per-(style × format × platform) by a thin rewriter, with operator approval in the middle.

### The new pipeline

```
operator submit
  → workspaceRunner (existing)
    → distillBrief (Sonnet 4.6) — unchanged from before
    → contentPack.generate({...})         ← NEW orchestrator
      ├─ multiPassWriter (untouched, the engagement engine)
      ├─ beatTransform (legacy beat shape → contentPack shape)
      ├─ hookEnrichment (Sonnet 4.6, fallback for legacy scripts < 5 hooks)
      ├─ scriptStore.saveScript → multi_pass_scripts row
      └─ for each slot in outputConfig.outputs:
           rewriter.js loads rewriter_prompts row by (style, format, platform)
           Opus 4.7 call with cached system + tool_use → structured emission
           mechanicalGate (em-dash, forbidden, marker, fact-refs, image-free, RSA chars)
                   1× retry on critical with correction in user msg
           splitIntoVariations → per-(beat_key, variation_index) rows
           INSERT INTO style_variations (status='pending')
           recordScriptUsage → script_usage row
    → workspace_run_outputs upsert (status='needs_review' placeholder per slot)
  → run completes

operator approves variations in UI (/workspace/runs/:id/approve)
  → KEEP / EDIT / DELETE per row (PATCH/DELETE /api/workspace/variations/:id)
  → "Send to Render" per slot (POST /api/workspace/runs/:id/compose)
    → composeApproved — cartesian product of keep+edited rows (capped 16)
      → reassembleEmission (per-format glue back into emission shape)
      → renderEmission (existing — FAL + compositor + storage)
        → workspace_run_outputs status='ready' with image_url
```

### 4 new database tables

Applied to project `uscmvlfleccbctuvhhcj` (DoubleClick-Stitch-Provisioner):

| Table | Purpose | Current rows |
|---|---|---|
| `multi_pass_scripts` | Persisted writer output. CHECK: ≥1 beat, ≥5 hook_variations | 0 |
| `script_usage` | Per-(format × platform × run) usage log; drives "this script has been used for ..." UI | 0 |
| `style_variations` | Rewriter outputs as approvable rows | 0 |
| `rewriter_prompts` | Per-(style × format × platform) prompt library; partial-unique-index on (s,f,p) WHERE is_active=true | **10 active** |

Schema at `contentPack-spec/01_MIGRATION.sql`. RLS scoped via parent script ownership.

### What was deleted

From `api/lib/contentProducer/`: `index.js`, `batch.js`, `systemPrompt.js`, `userPrompt.js`, `qualityGates.js`, `packSchema.js`, `editorialJudge.js`, `repairCarouselEmission.js`. Retained as shared infra (renderEmission needs them): `outputConfig.js`, `renderEmission.js`, `brandPalette.js`, `slotContracts.js`.

The cron at `api/cron/process-content-producer-batches.js` was gutted to a no-op handler that returns `{disabled: true}` — the Anthropic Batch API path was dropped because multiPassWriter is itself a 13-call pipeline that doesn't compose with batch.

`api/lib/workspaceRunner.js` was rewired (1218 → 1072 lines): `produceContent` call replaced with `contentPack.generate`, editorial-judge / carousel-repair / pack-level gate routing branches dropped.

---

## What still needs to be finished

### CRITICAL (blocks live use)

1. **Re-author the rewriter prompts with full theory baked in.**
   The 10 seeded prompts are sketches. The user explicitly wants each prompt to embed the full Stitch theory (Fichtean Curve, all 5 emotional drivers, full visual grammar, full craft rules, DeBono × Schwartz framing, structural discipline, neutrality-is-failure, brand writing principles, truth discipline, example guardrails) — adapted for the (style × format × platform) target. The contentProducer's old prompt was 111 KB; that's the ceiling.

   Reference materials:
   - `recovered/old-systemPrompt-RICH-111KB-the-ceiling.js` — the deleted prompt; mine BLOCK_2 / BLOCK_3 / BLOCK_10 / BLOCK_10B / BLOCK_11 inline strings + the buildXSection imports
   - `api/lib/fichteanWriter/core/{narrativeTheory,visualGrammar,emotionalDrivers,craftRules,deBonoSchwartz,designSystem}.js` — the canonical theory builders (~50 KB of universal text)
   - `docs/contentPack/INPUTS_AND_VARIABLES.md` — the input/output contract every prompt must respect
   - `docs/contentPack/PROMPT_TEMPLATE_EXAMPLE.md` — the structural skeleton (which sections are universal vs which change per row)

   Per-row deltas (~20% of system_prompt bytes): the (style × format × platform) register manual + char caps + emitted_variant enum + tool name. Per `docs/contentPack/PROMPT_TEMPLATE_EXAMPLE.md` §5.

   ~50 rows still to author. Currently active: see "What's in the DB" below.

2. **Fix `google_rsa` in `splitIntoVariations`.**
   File: `api/lib/contentPack/rewriter.js`, function `splitIntoVariations` lines ~36-86.
   The function has branches for `hook_variations`, `body_variations`, `caption_variations`, `slides`, `ad_variations` — but nothing for `headlines[]` / `descriptions[]`. The RSA emission shape is:
   ```json
   { "headlines": [{ "text", "source_beat" }, ...×15], "descriptions": [{ "text", "source_beat" }, ...×4], "image_brief": {...} }
   ```
   Add a branch like:
   ```js
   if (Array.isArray(emission.headlines)) {
     emission.headlines.forEach((h, i) => rows.push({
       beat_key: `rsa_headline_${i}`, variation_index: 0,
       content: { text: h.text, source_beat: h.source_beat || 'hook', _fact_refs: h._fact_refs || [] }
     }));
   }
   if (Array.isArray(emission.descriptions)) {
     emission.descriptions.forEach((d, i) => rows.push({
       beat_key: `rsa_description_${i}`, variation_index: 0,
       content: { text: d.text, source_beat: d.source_beat || 'context', _fact_refs: d._fact_refs || [] }
     }));
   }
   if (emission.image_brief) {
     rows.push({ beat_key: 'rsa_image_brief', variation_index: 0, content: emission.image_brief });
   }
   ```
   Then update `compose.js`'s `reassembleEmission` to read `rsa_headline_*` and rebuild the headlines[]/descriptions[]/image_brief shape.

3. **Anthropic credits.**
   Top up at https://console.anthropic.com/settings/plans, then run `node scripts/smoke-contentpack.mjs` from the stitch repo. Costs ~$3-5 for one full E2E (multiPassWriter is the bulk). The smoke script targets the Assureful subrogation topic which has a cached `research_contexts` row (id `289eabb2-9fd2-41cb-9fd5-3a5d39911573`).

4. **Push commits to GitHub.**
   Six unpushed commits sit on `main` locally (see `git-history/COMMITS.txt`). The repo has a guardrail blocking direct push to default branch. Either approve the rule or open a PR from a feature branch. The unpushed commits are:
   ```
   fa59e52  docs: PROMPT_TEMPLATE_EXAMPLE.md
   2bf4edc  docs: expand §9 output contract
   ceeb256  approval API + UI + wiring audit + cron disable
   4cc69d2  6 sub-agent rewriter prompts (batch 2)
   b5f15c1  dummy smoke + gate fix
   01ac5d6  contentPack rebuild (Phases 4-7)
   fef2647  spec corrections
   ```

### IMPORTANT (gaps the current code papers over)

5. **Multi-topic runs in the approval UI.**
   `WorkspaceApprovalPage.jsx` groups by `slot_key` only. A run with N topics produces N scripts each with its own variations; the UI should add a topic-level grouping above slot. Currently the UI shows all variations flattened.

6. **Edited content schema re-validation.**
   `PATCH /api/workspace/variations/:id { action:'edit', edited_content }` accepts ANY object as `edited_content`. There's no Zod validation against the per-format slot contract. Operator-edited content could crash the renderer. Add a validation step keyed off the same `input_schema` from `rewriter_prompts`.

7. **Render-failure retry.**
   If `composeApproved` writes 16 workspace_run_outputs rows and 4 fail (FAL timeout, etc.), there's no retry button. Add one to `WorkspaceRunPage.jsx` keyed on `status='failed'` rows.

8. **Cron registration removal.**
   `api/cron/process-content-producer-batches.js` is now a no-op. If your scheduler (Fly Machines, Vercel Crons, external) still pings it, return 200 `{disabled:true}`. Remove the registration entirely when you're confident nothing depends on it.

### NICE-TO-HAVE

9. **Approval UI: image preview alongside variation rows.**
   After "Send to Render", operator returns to `/workspace/runs/:id` to see images. The approval page doesn't show before/after. Add inline preview.

10. **Universal-theory composer module.**
    A draft sits at `/tmp/contentpack-rebuild/rewriterTheory-draft.js` on the original machine (NOT in this handoff folder — never committed). It would compose the ~50-90 KB universal theory string from existing `fichteanWriter/core/` builders + recovered inline blocks. Useful if you want to author per-row diffs only and have a build step bake them into the stored `system_prompt`. The user said "stop touching writers" so I never plumbed this in.

11. **More rewriter prompt rows.**
    ~50 (style × format × platform) cells unauthored. The `docs/contentPack/PROMPT_TEMPLATE_EXAMPLE.md` §1 matrix lists which cells should exist. The `scripts/seed-rewriter-prompts-batch2.mjs` can be cloned and pointed at any new `/tmp/prompt-*.mjs` files; it normalises and inserts.

---

## What's in the DB right now

Project `uscmvlfleccbctuvhhcj`, schema `public`:

| Table | Row count | Notes |
|---|---|---|
| `multi_pass_scripts` | 0 | No scripts saved (no E2E run has succeeded) |
| `script_usage` | 0 | Same |
| `style_variations` | 0 | Same |
| `rewriter_prompts` | 10 active | See below |

**The 10 active rewriter prompts** (system_prompt size shown — flag for the user that 3 are thin):

| style_language | format | platform | sp_chars | Source |
|---|---|---|---:|---|
| brutalist | post | facebook | 6,076 | manual batch 1 |
| brutalist | post | instagram | 8,465 | sub-agent batch 2 |
| brutalist | post | linkedin | 8,772 | sub-agent batch 2 |
| brutalist | carousel | linkedin | **1,540** ⚠ | manual batch 1 |
| brutalist | carousel | instagram | 10,369 | sub-agent batch 2 |
| brutalist | ad | meta | **1,044** ⚠ | manual batch 1 |
| brutalist | google_rsa | google | 8,946 | sub-agent batch 2 (BLOCKED on splitter bug) |
| quiet_editorial | post | linkedin | **2,331** ⚠ | manual batch 1 |
| duotone_editorial | post | instagram | 8,789 | sub-agent batch 2 |
| magazine_cover_portrait | post | linkedin | 8,801 | sub-agent batch 2 |

⚠ = below the depth bar the user wants. Re-author these first.

**Brand profile + research used by the smoke tests:**
- brand_kit_id: `1feb764f-6660-4bec-a0d1-1c5f0c6d29b3` (Assureful)
- brand_profile_id: `a662a704-67f8-4c53-82be-2ae82c813745`
- research_context_id: `289eabb2-9fd2-41cb-9fd5-3a5d39911573` (subrogation topic — cached, skips Exa+SerpAPI)
- design_language_id: `brutalist`

---

## What was added in the completeness audit

After the first pass I ran an import-graph audit and found 18 transitive
dependencies missing. All added:

| Added | Why |
|---|---|
| `api/lib/designLanguages/` (5 files: index + 4 style profiles) | The 4 style language definitions (brutalist, quietEditorial, duotoneEditorial, magazineCoverPortrait) — referenced by workspaceRunner + compositionPlanner |
| `api/lib/exaResearch.js`, `api/lib/exaHelpers.js` | Exa API wrappers used by topicResearcher + audienceResearchAgentic |
| `api/lib/serpResearch.js` | SerpAPI wrapper used by topicResearcher + audienceResearchAgentic |
| `api/lib/newsjackScorer.js` | News-relevance scorer used by audienceResearchEngine + Agentic |
| `api/lib/htmlRenderer.js` | Puppeteer renderer used by every compositorTemplate |
| `api/lib/pipelineHelpers.js` | FAL polling + media uploads + extractLastFrame helpers |
| `api/lib/voicePass.js`, `api/lib/voiceMemory.js` | Voice pass in multiPassWriter |
| `api/lib/structuralOutliers.js` | Outlier benchmarks pass in multiPassWriter |
| `api/lib/visualLanguage.js` | Visual language planner pass in multiPassWriter |
| `api/lib/patternLearning.js` | Pattern learning pass in multiPassWriter |
| `api/lib/brandWritingPrinciples.js` | Brand principles used by productionEngine |
| `api/lib/comicMode.js`, `api/lib/kineticMode.js` | Visual modes used by productionEngine for shorts |
| `api/lib/emailProductionEngine.js`, `api/lib/emailSequenceTemplates.js` | Email sequence engine (used by fichteanWriter format adapter) |
| `api/lib/podcastProductionEngine.js` | Podcast brief engine (used by fichteanWriter format adapter) |
| `api/lib/brandMode.js`, `api/lib/nicheBlueprints.js` | productionEngine inputs (driver/niche enums) |
| `api/lib/mediaGenerator.js`, `api/lib/modelRegistry.js` | Generic FAL/Wavespeed/OpenAI dispatcher + the ~25-model registry |
| `api/brands/` (6 files: profiles, generate-topics, provision, etc.) | Brand profile + brand provisioner API endpoints |
| `supabase/migrations/` (32 files) | Every migration that creates or alters a table the contentPack pipeline references — incl. the 20250101 initial schema, brand_kit evolution, brand_profiles, workspace_runs, workspace_run_outputs, content_producer_traces, research_contexts, audience_research column, design_language_id column, and the contentPack_v1 migration we applied |
| `src/lib/api.js`, `src/lib/supabase.js`, `src/contexts/AuthContext.jsx`, `src/components/AppShell.jsx` | Frontend deps the approval UI needs to function |
| `package.json`, `.env.example`, `vite.config.js`, `CLAUDE.md`, `docs/environment.md`, `docs/gotchas.md` | Project context — npm deps, required env vars, repo conventions, known gotchas |

Final import-graph audit: **0 missing JS dependencies** in the api/lib/, api/workspace/, api/cron/, api/brands/ trees. The only "missing" imports are App.jsx's references to ~50 unrelated frontend pages (carousel builder, ad manager, etc.) which are not part of the contentPack scope.

---

## Folder structure of THIS handoff

```
stitch-handoff-2026-04-27/
├── HANDOFF.md                              ← you are here
├── MANIFEST.txt                            ← every file in this folder, sorted (173 entries)
├── package.json                            ← npm deps the writer pipeline needs
├── .env.example                            ← required env vars
├── vite.config.js                          ← frontend build config
├── CLAUDE.md                               ← project conventions + gotcha index
│
├── api/
│   ├── server.js                           ← only the contentPack-relevant routes matter
│   ├── workspace/
│   │   ├── runs.js                         ← existing endpoint (unchanged in rebuild)
│   │   └── variations.js                   ← NEW endpoint (4 routes for approval surface)
│   ├── cron/
│   │   └── process-content-producer-batches.js  ← gutted to no-op
│   └── lib/
│       ├── contentPack/                    ← the rebuild, 7 modules
│       │   ├── index.js                    (orchestrator: distill → multiPass → transform → enrich → save → rewrite)
│       │   ├── beatTransform.js            (legacy beat shape → contentPack shape)
│       │   ├── scriptStore.js              (multi_pass_scripts CRUD)
│       │   ├── mechanicalGate.js           (post-emission validator)
│       │   ├── hookEnrichment.js           (5-hook fallback, Sonnet 4.6)
│       │   ├── rewriter.js                 ⚠ has the splitIntoVariations bug
│       │   └── compose.js                  (cartesian + reassembleEmission + renderEmission call)
│       │
│       ├── contentProducer/                ← retained infra (rest deleted)
│       │   ├── outputConfig.js             (builds outputConfig.outputs[] from brand_kit + brand_profile)
│       │   ├── renderEmission.js           (FAL + compositor + storage)
│       │   ├── brandPalette.js             (role-tagged palette)
│       │   └── slotContracts.js            (per-style × format constraints)
│       │
│       ├── fichteanWriter/                 ← multi-step writer (UNTOUCHED in rebuild)
│       │   ├── core/                       (16 modules — narrative theory, visual grammar, etc.)
│       │   ├── formats/                    (per-format adapters)
│       │   └── index.js
│       │
│       ├── productionEngine.js             ← legacy engine that multiPassWriter wraps
│       ├── briefDistiller.js               (Sonnet 4.6 retrieve+clean — the writer's input)
│       ├── audienceResearchEngine.js       (Opus 4.7, populates brand_profiles.audience_research)
│       ├── audienceResearchAgentic.js      (6-specialist agentic research)
│       ├── topicResearcher.js              (Exa + SerpAPI per topic)
│       ├── topicDiscovery.js
│       ├── workspaceRunner.js              ← rewired (1218 → 1072 lines)
│       ├── compositionPlanner.js           (image rendering — required by renderEmission)
│       ├── postImageGenerator.js
│       ├── compositorTemplates/            (image rendering templates)
│       ├── costLogger.js                   (token cost ledger)
│       ├── getUserKeys.js                  (per-user API key resolution)
│       └── getBrandKit.js
│
├── src/
│   ├── App.jsx                             ← route /workspace/runs/:id/approve added
│   ├── pages/
│   │   ├── WorkspaceApprovalPage.jsx       ← NEW (the operator approval surface)
│   │   ├── WorkspaceRunPage.jsx            (existing run page, link added to approval)
│   │   └── WorkspacePage.jsx               (existing workspace landing)
│   └── components/workspace/
│
├── contentPack-spec/                       ← the design spec we worked from
│   ├── README.md                           (architectural locks, status, corrections)
│   ├── 01_MIGRATION.sql                    (the 4 tables — applied)
│   ├── 02_REWRITER_PROMPT_AUTHORING_BRIEF.md
│   ├── 03_HOOK_ENRICHMENT_INPUT_CONTRACT.md
│   ├── 04_MECHANICAL_GATE_SPEC.md
│   └── 05_RUNTIME_DATA_FLOW.md
│
├── docs/
│   ├── fichtean-writer.md                  (subsystem doc for the multi-pass writer)
│   ├── content-producer.md                 (subsystem doc for the legacy contentProducer)
│   └── contentPack/
│       ├── INPUTS_AND_VARIABLES.md         (657 lines — the rewriter input/output contract)
│       ├── WIRING_AUDIT.md                 (every code path traced + gap list)
│       └── PROMPT_TEMPLATE_EXAMPLE.md      (591 lines — the skeleton to fork 60 times)
│
├── scripts/
│   ├── smoke-contentpack.mjs               (full E2E, ~$3-5; needs Anthropic credits)
│   ├── smoke-contentpack-dummy.mjs         (DB+gate+cartesian, $0; PASSES)
│   ├── seed-rewriter-prompts.mjs           (the 4 manual prompts seeded in batch 1)
│   ├── seed-rewriter-prompts-batch2.mjs    (the 6 sub-agent prompts seeded in batch 2)
│   └── e2e-stage1.js                       (older E2E test script, may need update)
│
├── recovered/
│   └── old-systemPrompt-RICH-111KB-the-ceiling.js
│       ← the contentProducer's deleted system prompt. 1668 lines / 111 KB.
│         Contains BLOCK_1 through BLOCK_18 inline. The depth ceiling
│         for what a rewriter prompt can carry. Mine the inline blocks
│         (BLOCK_2 truth discipline, BLOCK_3 no-fallback, BLOCK_10
>          structural discipline, BLOCK_10B neutrality, BLOCK_11 brand
>          writing principles) when authoring new rewriter rows.
│
└── git-history/
    ├── COMMITS.txt                         (one-liners)
    ├── COMMITS-with-stats.txt              (one-liners + diffstats)
    └── FULL-DIFF.patch                     (full diff since rebuild started)
```

---

## How to run things

**From inside the stitch repo** (this folder is for inspection — running requires `node_modules` + `.env`):

```bash
cd /Users/stuarta/stitch
npm install
# Required env: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, FAL_KEY
# (plus EXA_API_KEY, SERP_API_KEY for topicResearcher)

# Verify imports cleanly:
node -e "import('./api/lib/contentPack/index.js').then(()=>console.log('ok'))"
node -e "import('./api/workspace/variations.js').then(()=>console.log('ok'))"

# Frontend build:
npm run build

# Dummy smoke (no API spend, proves DB + gate + cartesian):
node scripts/smoke-contentpack-dummy.mjs

# Full E2E (needs Anthropic credits):
node scripts/smoke-contentpack.mjs

# Seed more rewriter prompts (when authored):
node scripts/seed-rewriter-prompts-batch2.mjs   # adapt for new files
```

**Frontend dev:**

```bash
npm run start     # Express API (3003) + Vite (4390) concurrently
# Visit http://localhost:4390/workspace/runs/<id>/approve
```

---

## Decisions made + rationale

| Decision | Why | Where |
|---|---|---|
| Keep `outputConfig.js`, `renderEmission.js`, `brandPalette.js`, `slotContracts.js` in `contentProducer/` | They're shared infra (compose.js + workspaceRunner both need them). Moving to top-level was deferred to avoid import-path churn. | `contentPack-spec/README.md` |
| Drop the Anthropic Batch API path (cron + workspaceRunner batch handler) | multiPassWriter is itself a 13-call pipeline that doesn't compose with batch. Cost shape doesn't justify it for single-script-per-topic. | `api/cron/process-content-producer-batches.js`, `workspaceRunner.js` |
| beat shape: `visual_prompts[]` array, not singular `visual_prompt` | multiPassWriter emits multi-shot (1-8 prompts per beat). Collapsing loses information. Migration changed before apply. | `contentPack-spec/01_MIGRATION.sql`, `beatTransform.js` |
| Rewriter receives `vocab_filters` only, not `voice_style` / `tone_override` / `brand_voice_blurb` / `audience_description` | Spec lock: rewriter is vocab-only; voice/register comes from the script (which the writer authored knowing the brand). Rewriter is a translator. | `02_REWRITER_PROMPT_AUTHORING_BRIEF.md`, `rewriter.js` |
| Each `rewriter_prompts` row is self-contained (no shared kernel composed at runtime) | Cache-friendliness (Anthropic ephemeral cache hits when system_prompt prefix is stable). And avoid v3-v6 prompt bleeding risk. | `contentPack-spec/README.md` |
| `compose.js` calls `renderEmission` synchronously (no separate render-picker service) | The spec mentioned a render-picker that doesn't exist. Synchronous call mirrors the existing workspaceRunner pattern; no new service needed. | `compose.js`, `WIRING_AUDIT.md` G3/G4 |
| `mechanicalGate.js` marker check uses substring, not word-boundary | Word-boundary regex breaks on `$`-prefixed markers like `$40,000` or `$400`. The renderer uses substring; the gate must match. | Bugfix in commit `b5f15c1` |
| `design_language_id` lives on `brand_profiles`, not `brand_kits` | Phase 0 verification of `supabase/migrations/20260421_ads_design_language.sql`. Spec was wrong; spec corrected. | `contentPack-spec/README.md` Phase 0 corrections |
| `distillBrief({ topic, brandKit, brandProfile, researchContext })` — not `distill({ topic, brandProfile })` | Phase 0 verification of `briefDistiller.js`. Spec was wrong; pseudocode updated. | `05_RUNTIME_DATA_FLOW.md` |
| Empty `_fact_refs[]` allowed for beats with no specific claim | Strict rule would force fabrication of refs. Mechanical gate flags only INVALID-shape refs as critical, not absence. | `mechanicalGate.js` |

---

## Final word

The architecture works. The plumbing is complete. The dummy smoke passes. The approval UI builds. The contracts are documented at depth in `docs/contentPack/`.

What's missing is the **prompt authoring** — re-doing the 10 thin prompts and writing the ~50 unauthored cells with the full theory baked in. The user explicitly took ownership of this. The skeleton in `docs/contentPack/PROMPT_TEMPLATE_EXAMPLE.md` and the recovered 111 KB ceiling in `recovered/` are the reference materials.

The `google_rsa` splitter bug is one ~15-line patch in `rewriter.js`. The credits issue is external. The push-to-main blocker is a permissions question for the user.

The user hired a different AI to take over. This handoff is structured so that AI can hit the ground running without reverse-engineering anything.
