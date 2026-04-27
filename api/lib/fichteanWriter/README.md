# Fichtean Writer

Centralized, tool-aware writing engine for Stitch. Replaces the scattered
per-tool writers (`productionEngine.js`, `linkedinProductionEngine.js`,
`carouselProductionEngine.js`, `emailProductionEngine.js`, `socialProductionEngine.js`,
and the OpenAI-based `api/ads/generate.js`) with a single source of truth.

## Why

Every piece of content Stitch produces follows the Fichtean Curve
(hook → context → escalation → climax → kicker). Previously each tool
reimplemented this with varying discipline. The Shorts engine was the
gold standard; the Ads engine barely enforced structure at all.

This module centralises:
- Beat/arc definitions
- Craft rules (sentence limits, banned phrases, connector discipline)
- Emotional drivers (the 5 from `brandMode.js`)
- Post structures (the 6 formerly duplicated in LinkedIn/Social)
- Quality gates (composable validators)
- DeBono × Schwartz audience framing (NEW)

Each tool calls `generate({ format, ... })` and gets back a format-appropriate
production package. The core modules are shared; per-format adapters
compose them with format-specific constraints.

## Structure

```
fichteanWriter/
├── core/
│   ├── deBonoSchwartz.js     — Audience framing (Hats × Awareness Matrix)
│   ├── emotionalDrivers.js   — 5 drivers (fear/identity/curiosity/injustice/wonder)
│   ├── craftRules.js         — Universal writing discipline
│   ├── postStructures.js     — 6 short-form structures
│   └── qualityGates.js       — Post-generation validators
├── formats/
│   ├── shorts.js             — Shorts production package (video/kinetic/comic)
│   ├── linkedin_post.js      — (Phase 2)
│   ├── carousel.js           — (Phase 2)
│   ├── email_sequence.js     — (Phase 2)
│   ├── social_post.js        — (Phase 2)
│   └── ad_copy.js            — (Phase 3, biggest quality uplift)
└── index.js                  — generate({ format, ... }) dispatcher
```

## Usage

```js
import { generate } from './fichteanWriter/index.js';

const pkg = await generate({
  format: 'shorts',
  topic: 'The Crimson Cascade glitch',
  niche: 'gaming_popculture',
  emotionalDriver: 'curiosity',
  audienceAwareness: 'problem_aware',
  deBonoLens: 'green',
  // format-specific options:
  visualMode: 'video',
  targetDurationSeconds: 65,
});
```

## Migration Status

- [x] Phase 1: Core modules extracted
- [x] Phase 1: Shorts format adapter + productionEngine.js wired through
- [x] Phase 2: LinkedIn, Carousel, Email, Social migrated to Opus 4.7 + audience framing
- [x] Phase 3: Ads rewritten — GPT-4.1 → Claude Opus 4.7, Fichtean micro-arcs, Zod tool_use
- [ ] Phase 4: DeBono × Schwartz Research Engine populates brand_profiles
- [ ] Phase 5: Topic Generation aware of awareness stages

## Model

Claude Opus 4.7 for every format. Consistency over cost — users are paying
for writing quality. Route via Anthropic SDK + `tool_use` + Zod schema
validation (the pattern from the Shorts engine).
