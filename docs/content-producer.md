# contentProducer subsystem

Last refreshed: 2026-04-26 (after Round-4 audit batches 1-4).

## Purpose

The contentProducer is the unified pipeline that turns ONE `topic` into a full PackV1 (post + carousel + ad variations) for a `/workspace` run. It replaces three legacy production engines (postsProductionEngine, carouselProductionEngine, ad_copy) with a single Opus 4.7 call per topic — same thesis threads through every emission, same brand context, no drift.

## Pipeline (left → right)

```
[Brand Kit + Brand Profile + Topic input]
              │
              ▼
   topicResearcher.js  ──► research_contexts (per-topic cache; 7-day TTL; brand-scoped)
              │
              ▼
   briefDistiller.js (Sonnet 4.6, RETRIEVE+CLEAN ONLY)
              │
              │  ▷ NO editorial decisions: no primary_angle, no recommended hat,
              │    no avoid list, no creative copy.
              │  ▷ Cached prompt (~3KB stable contract).
              │  ▷ Anthropic Batch API path for ≥2 topics (50% discount).
              │
              ▼
   BrandHandoff (in-memory; snapshotted to content_producer_traces.brand_handoff_snapshot)
              │
              │  ▷ audience_research is BRAND-LEVEL — read directly from
              │    brand_profile.audience_research, NOT round-tripped through
              │    Sonnet. The Distiller does NOT echo audience_research.
              │
              ▼
   contentProducer/index.js (Opus 4.7, DECIDE + WRITE)
              │
              │  ▷ Picks DeBono hat × Schwartz awareness pairing.
              │  ▷ Articulates primary_angle + tension + primary_hook.
              │  ▷ Writes every word of every emission (post, carousel, ad).
              │  ▷ System prompt is THREE blocks: stable (cached) +
              │    brand-stable (cached: palette + brand_rules + design system +
              │    output config) + per-topic (uncached: BrandHandoff). The
              │    middle block lets multi-topic same-brand runs hit cache on
              │    that layer too.
              │  ▷ Pre-insert tracker pattern on the V2 batch path —
              │    'preparing' row → submit → UPDATE to 'in_progress'.
              │
              ▼
   PackV1 (Zod-validated, quality-gated)
              │
              │  ▷ One retry on critical gate violations via gateRetry wrapper.
              │  ▷ Correction block APPENDED on retry (not prepended) so the
              │    cached system prefix stays intact.
              │  ▷ Severity normalised lowercase — 'CRITICAL' and 'critical'
              │    both count.
              │
              ▼
   contentProducer/renderEmission.js
              │
              │  ▷ Reads palette via buildBrandPalette (role-tagged) — the
              │    Writer and renderer agree on accent/paper/ink hexes.
              │  ▷ Ad CTA shape normalised at boundary (post/carousel emit
              │    object, ad emits enum string; renderer always sees object).
              │  ▷ Image generation via FAL → uploadUrlToSupabase (FAL CDN
              │    URLs expire in 24h; we own the persisted URL).
              │  ▷ Composition via compositorTemplates (brutalist /
              │    quiet_editorial / duotone_editorial / magazine_cover_portrait).
              │  ▷ fitTextToBox shrink-to-fit (16px floor) + overflow:hidden
              │    + slot contracts cap max_word_length (14 chars on
              │    brutalist post + carousel cover) prevent image-edge bleed.
              │
              ▼
   workspace_run_outputs (per-slot row: image_url, copy, plan, status)
```

## Key files (all under `api/lib/`)

- `briefDistiller.js` — Distiller schema (BrandHandoff), prompt, realtime call, batch submit/collect.
- `contentProducer/index.js` — Realtime Writer call.
- `contentProducer/batch.js` — Anthropic Batch API submit/collect for the Writer.
- `contentProducer/systemPrompt.js` — The cached Writer system prompt (Blocks 1-18, ~120KB).
- `contentProducer/userPrompt.js` — The per-call user message (workflow steps + slot descriptions).
- `contentProducer/packSchema.js` — PackV1 Zod schema (per-output_config, dynamic).
- `contentProducer/qualityGates.js` — Pack-level quality gate (forbidden terms, em-dash, _fact_refs validation, example-bleed).
- `contentProducer/slotContracts.js` — Per (style_language × format × role) constraints (word/char caps, marker_word, image, cta enum).
- `contentProducer/brandPalette.js` — Role-tagged palette derivation (strict mode).
- `contentProducer/outputConfig.js` — Builds the per-run output_config from brand_kit + brand_profile.
- `contentProducer/renderEmission.js` — Per-emission renderer + DB writer.
- `audienceResearchEngine.js` — Brand-level audience research (Opus 4.7, populates `brand_profiles.audience_research`).
- `audienceResearchAgentic.js` — 6-specialist agentic-depth path.
- `topicResearcher.js` — Per-topic external research orchestration (Exa + SerpAPI streams).
- `workspaceRunner.js` — The orchestrator. Reads queue, dispatches Distiller (realtime or batch), dispatches Writer, dispatches renderer.

## Status machine (workspace_runs.status)

```
queued → researching → distilling → producing → completed
                                           ↘
                                           failed
                                  ↘
                          running (legacy inline path; same lifecycle)
```

`workspace_run_outputs.status`: `pending → generating → ready → approved` OR `→ failed | needs_review`. `needs_review` is the route from collectContentBatch when the quality gate flags critical violations on a batched pack (no in-batch retry available).

## Cost telemetry

Every Anthropic / FAL / Wavespeed / Exa / SerpAPI call goes through `costLogger.js`. Anthropic calls pass `cache_creation_input_tokens` + `cache_read_input_tokens` at TOP LEVEL of `logCost()` (NOT nested in metadata). Anthropic Batch operations (`metadata.batch=true` OR operation suffix `_batch`) get a 50% discount applied automatically. Per-run summaries filter strictly by `metadata.workspace_run_id === runId`.

## Recent migrations

- `20260426_round4_schema_fixes.sql` — workspace_runs/workspace_run_outputs.status CHECK widening; content_producer_traces.brand_handoff_snapshot rename; brand_profiles columns added (forbidden_terms, audience_framing, geography, etc.); brand_kit forbidden_terms/preferred_terms; slug + brand_kit_id unique partial indexes; design_language_id COMMENT corrected; provision_jobs single-flight unique index; batch tracker uniqueness; research_contexts brand-scoped index.
- `round4_batch_tracker_status_widen` — distiller_batches/content_producer_batches status CHECK widened to include 'preparing' for the orphan-prevention pre-insert pattern.
- `round4_user_api_keys_exa_serp` — added exa_key + serp_key columns to user_api_keys for getUserKeys() resolution.

## What the Distiller is FORBIDDEN to do

- Make ANY editorial decision (primary_angle, recommended hat, avoid list, emotional driver).
- Echo audience_research into the handoff (Writer reads brand_profile.audience_research directly).
- Summarise or paraphrase research material (verbatim only; mechanical cleaning of nav/ads/cookie banners is the only allowed transformation).

## What the Writer (contentProducer) is REQUIRED to do

- Pick ONE hat × awareness pairing from `audience.recommended_pairings`.
- Articulate primary_angle, tension, primary_hook.
- Identify 2-3 things to AVOID (cliches, predictable framings, AI tells).
- Extract 5-8 marker words verbatim from the chosen hat findings + source_excerpts.
- Compose every image_prompt, headline, body, caption, CTA.
- Cite every specific claim via `_fact_refs[]` using prefixed indices: `s:i` (source_excerpts), `f:i` (forum_snippets), `p:i` (paa_questions), `c:i` (case_law), `h:<hat>:<i>` (audience.hats[hat].findings).
- Honour the slot contract for every emission (word/char caps, max_word_length, body rules, marker requirements, palette role usage, CTA enum membership).
