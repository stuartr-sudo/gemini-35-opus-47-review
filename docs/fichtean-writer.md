# Fichtean Writer

Centralized, tool-aware writing engine at `api/lib/fichteanWriter/`. Every piece of content Stitch produces follows the Fichtean Curve (hook → context → escalation → climax → kicker). Previously each tool reimplemented this with varying discipline — the Fichtean Writer centralises beat/arc definitions, craft rules, emotional drivers, post structures, quality gates, and DeBono × Schwartz audience framing into a single source of truth. Each tool calls `generate({ format, ... })` and gets back a format-appropriate production package. All formats use Claude Opus 4.7 with tool_use + Zod validation.

## Core modules (`fichteanWriter/core/`)

- `deBonoSchwartz.js` — Audience framing: DeBono's Six Thinking Hats (White=situation facts, Red=feelings, Black=past failures/scars, Yellow=aspirations, Green=non-obvious angles, Blue=decision process) × Schwartz's 5 Awareness Stages (unaware → most_aware). 6×5 weight matrix validates hat+awareness pairings. `buildAudienceFramingSection()` injects raw verbatim evidence (quotes with source URLs) into system prompts. `validateHatAwarenessPairing()` blocks low-signal combinations.
- `emotionalDrivers.js` — 5 drivers (fear/identity/curiosity/injustice/wonder) with tension mechanics, pacing notes, sentence rhythm, failure modes. Single source of truth — extracted from brandMode.js. Each driver has `pairs_well_with_hat` and `pairs_well_with_awareness` cross-references.
- `craftRules.js` — Universal writing discipline: sentence limits (15 words), banned phrases, AI clichés, connector rules, hedging words, CTA/selling patterns. `buildCraftRulesSection()` composes format-specific rule sets.
- `postStructures.js` — 6 Fichtean-compressed structures (Paradox, Evidence Stack, Story Pivot, Myth Killer, Framework, Quiet Confession). Each has pattern steps, compatible drivers, example hooks.
- `qualityGates.js` — Composable post-generation validators: `runFullGate()` (sentence discipline + banned phrases + kicker + brand mode + hedging), `runMicroGate()` (lightweight for ad copy).

## Format adapters (`fichteanWriter/formats/`)

Thin wrappers that add hat×awareness validation + audience framing pass-through to existing engines:
- `shorts.js` → productionEngine
- `linkedin_post.js` → linkedinProductionEngine
- `carousel.js` → carouselProductionEngine
- `email_sequence.js` → emailProductionEngine
- `social_post.js` → socialProductionEngine
- `ad_copy.js` is a FULL rewrite — replaced GPT-4.1 raw JSON with Claude Opus 4.7 + Zod tool_use + Fichtean micro-arcs + per-platform schemas (LinkedInAdSchema, GoogleRSASchema, MetaAdSchema).

## Dispatcher (`fichteanWriter/index.js`)

`generate({ format, ...params })` routes to the correct adapter. 8 formats: shorts, linkedin_post, carousel, email_sequence, social_post, ad_linkedin, ad_google_rsa, ad_meta. Re-exports all core primitives.

Migration status: Phases 1-4 complete (core modules, all 5 engine upgrades to Opus 4.7 + audience framing, ads rewrite, audience research engine). Phase 5 pending (frontend awareness/hat selectors + topic generation awareness).

## Audience Research Engine

`api/lib/audienceResearchEngine.js` — Phase 4 of the Fichtean Writer (v2). Deep audience research using DeBono Six Thinking Hats × Schwartz 5 Awareness Stages. Quality bar: every claim has a source, every emotion has a real quote, every risk has a documented failure — no generalisations.

### Input paths

Two input paths:
1. Standalone research brief (`{ audience, problem_space, product_context?, geography?, excluded_verticals?, pain_points?, content_angles? }`)
2. Brand profile auto-extraction via `extractBriefFromProfile()`

### Depth tiers

- **surface**: 4 queries/hat, fast draft
- **medium**: 10 queries/hat, production default
- **deep**: 20 queries/hat, full analysis

### Pipeline

Per-hat search queries (different strategy per hat — White=benchmarks+statistics, Red=forums+reviews+verbatim, Black=failures+cautionary+objections, Yellow=aspirations+success, Green=adjacent+contrarian, Blue=buyer-journey+decision) → Exa neural search → full content fetch (not just snippets) → Claude Opus 4.7 analysis with per-hat typed Zod schemas → cross-hat synthesis → awareness classification.

### Per-hat typed schemas

- `WhiteFinding` (claim, data_point, source, date, confidence)
- `RedFinding` (verbatim_quote, emotion_tags[] from controlled vocabulary of 13 tags, context)
- `BlackFinding` (evidence, magnitude, objection_tags[] from 12 common objections)
- `YellowFinding` (evidence, date)
- `GreenFinding` (observation→insight→implication chain)
- `BlueFinding` (evidence, decision_stage from 6 stages)

Each hat has `coverage` field (strong/adequate/insufficient) and minimum findings enforced per depth tier. Cross-hat analysis produces contradictions, amplifiers, and content opportunities across hats.

### Storage + extraction

Output stored as `audience_research` JSONB on `brand_profiles` (version 2 schema). `extractAudienceFraming()` bridges research output to the writer's input format with coverage checking — if auto-selected hat has insufficient coverage, falls back to a hat with better coverage. Auto-selects hats based on emotional driver (fear→black, identity→red, curiosity→green, injustice→black, wonder→yellow).

The Fichtean Writer dispatcher (`index.js`) auto-populates `_audienceFraming` from stored research — zero-config: run research once, every generation uses it automatically.

### API

- `POST /api/brands/research` — accepts `brand_profile_id` or standalone `brief` + optional `depth`, 24-hour cache with `force` override
- `GET /api/brands/research?brand_profile_id=x` — fetch existing

When `brand_profile_id` provided, results stored on profile; standalone brief results returned but not persisted. DB columns: `audience_research` (JSONB), `audience_research_at` (timestamptz), `audience_research_version` (int). Migration: `supabase/migrations/20260417_audience_research.sql`.
