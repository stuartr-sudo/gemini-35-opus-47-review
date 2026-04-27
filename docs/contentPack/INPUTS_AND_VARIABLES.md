# Rewriter Inputs & Variables — full contract

> **Audience:** you, when you author rewriter prompts (the row in
> `rewriter_prompts` for a given `style_language × format × platform`).
>
> **Source of truth for what's interpolated into the rewriter's user
> message:** `api/lib/contentPack/rewriter.js` lines ~77-93 (the
> `userVars` object) — quoted in §2 below.
>
> **Source of truth for what's passed to mechanicalGate (output
> validation):** `api/lib/contentPack/rewriter.js` line `runMechanicalGate({
> emission, brandKit, brandHandoff, topic, slot })`.
>
> **Source of truth for input shapes:** `api/lib/briefDistiller.js`
> (BrandHandoffSchema), `supabase/migrations/01_MIGRATION.sql` (the four
> contentPack tables), `api/lib/fichteanWriter/core/multiPassWriter.js`
> (writer output shape, transformed by `beatTransform.js`).
>
> If anything in this doc disagrees with `rewriter.js`, **`rewriter.js`
> wins** — and that's a bug; tell me.

---

## 1. The two layers of a rewriter call

Each rewriter call has TWO inputs to Opus 4.7:

| Layer | Source | When you author it |
|---|---|---|
| **system** | `rewriter_prompts.system_prompt` (the row matching `(style_language, format, platform, is_active=true)`) | **You author this.** Cached via `cache_control: ephemeral`. |
| **user** | `rewriter_prompts.user_prompt_template` interpolated with placeholders + run-time data | **You author the template.** The orchestrator interpolates. |

Plus the structured-output contract:

| Layer | Source | When you author it |
|---|---|---|
| **input_schema** | `rewriter_prompts.input_schema` (a JSON Schema) | **You author this.** Opus's `tool_use` output is validated against it. |

The orchestrator (`rewriter.js`) does NOT inject anything into the system_prompt at runtime. The system is whatever you wrote; nothing else is concatenated.

---

## 2. Placeholders the orchestrator substitutes into the user_prompt_template

This is the literal `userVars` object built in `api/lib/contentPack/rewriter.js`:

```js
const userVars = {
  topic:  topic || script.topic_payload || {},
  script: {
    beats:             script.beats,
    hook_variations:   script.hook_variations,
    narration_full:    script.narration_full,
    research_snapshot: script.research_snapshot,
  },
  slot,
  vocab_filters: vocab_filters || {},
};
```

Placeholders use `{{path.like.this}}` (double-brace, dot-path). Strings are interpolated raw; objects/arrays are JSON-stringified.

### Six placeholder roots

```
{{topic.*}}           — the input topic
{{script.*}}          — the multi_pass_scripts row's fields the rewriter reads
{{slot.*}}            — the (format × platform) slot spec the rewriter must emit for
{{vocab_filters.*}}   — brand vocab to obey (no register inference)
```

Anything outside those four roots resolves to empty string. The orchestrator also strips placeholders that point past array bounds.

---

## 3. `topic` — what the user/runner asked for

Provenance: passed from `workspaceRunner.js` (the `items[i]` that the operator submitted), or loaded from `multi_pass_scripts.topic_payload` when `scriptId` is provided (reuse mode).

| Placeholder | Type | Required | Notes |
|---|---|---|---|
| `{{topic.title}}` | string | yes | Verbatim from the user's input. The single canonical anchor — every emission must read as a piece about this title. |
| `{{topic.hook_concept}}` | string \| null | no | Author-supplied "what makes this topic worth posting." May be null. |
| `{{topic.story_context}}` | string \| null | no | A paragraph of background the rewriter can lean on. May be null. |
| `{{topic.payoff}}` | string \| null | no | What the viewer should walk away knowing. May be null. |
| `{{topic.source_url}}` | string \| null | no | Origin URL if the topic was newsjacked. May be null. |

**Example:**
```json
{
  "title": "The Subrogation Letter Pros Send Their Supplier's Insurer",
  "hook_concept": "When a product hurts a customer, hobby sellers pay the claim and move on. Pro sellers send one letter to the factory's insurer — and get reimbursed.",
  "story_context": "Subrogation is the standard insurance mechanism where your insurer, after paying your claim, steps into your shoes and pursues the upstream at-fault party. ...",
  "payoff": "Viewer learns that 'subrogation' is the legal right their insurer uses to recover payouts from the actually-at-fault supplier.",
  "source_url": null
}
```

---

## 4. `script` — the persisted multi-pass writer output

Provenance: read from the `multi_pass_scripts` table by `scriptStore.loadScript(scriptId)`, or freshly produced by `generateProductionPackageAdvanced()` + `transformBeats()` and saved via `scriptStore.saveScript()`.

The rewriter sees only these four fields (`narration_full`, `beats`, `hook_variations`, `research_snapshot`). Other columns on the row (`emotion_arc`, `virality_thesis`, `sensory_report`, `multi_pass_metadata`) exist in the DB but **are NOT exposed to the rewriter today.** See §10 for what to do if you want them surfaced.

### 4.1 `{{script.beats}}` — the beat array

Type: array of objects. Stringified to JSON when interpolated.

Each beat (post-`beatTransform`) has this shape:

| Field | Type | Notes |
|---|---|---|
| `beat_key` | enum string | `hook \| context \| escalation_1 \| escalation_2 \| escalation_3 \| escalation_4 \| re_hook \| climax \| kicker \| buffer` |
| `prose` | string | The writer's rendered narration prose for this beat. |
| `visual_prompts` | string[] | 1–8 multi-shot image prompts. The rewriter picks the best fit per output image. |
| `fact_refs` | string[] | Prefixed source refs (see §6 for the prefix grammar). May be empty for beats with no specific claim. |

CHECK constraint: `jsonb_array_length(beats) >= 1`.

### 4.2 `{{script.hook_variations}}` — the 5 hooks

Type: array of EXACTLY 5 objects (CHECK constraint enforces `>= 5`; `hookEnrichment.js` re-fills if the writer didn't produce 5).

Each hook variation has this shape:

| Field | Type | Notes |
|---|---|---|
| `variation_index` | int 0–4 | Position in the 5-hook sequence. |
| `material_lead` | enum string | One of: `extreme_numeric_contrast \| single_concrete_number \| named_entity_with_stakes \| verbatim_audience_language \| concrete_scenario`. **All 5 leads MUST be distinct across the 5 hooks** (enforced by hookEnrichment, not by DB). |
| `text` | string | The raw hook line (register-NEUTRAL — no style applied yet). 80–150 chars target. |
| `visual_prompts` | string[] | 1–8 visual prompts for this hook's image. |
| `source_beat` | string | Always `'hook'` for the canonical case; may name a different beat if the hook draws from a non-hook beat's material. |
| `source_refs` | string[] | Prefixed refs (s/f/p/c/h:hat) — the upstream evidence for the hook. May be empty if `rationale` explains the source. |
| `rationale` | string | One sentence: why this lead choice fits the topic + audience. |

### 4.3 `{{script.narration_full}}` — the joined narration

Type: string. The full prose narration with `[BEAT]` markers between sections (a TTS scaffold from the original writer; ignore if your format doesn't speak).

### 4.4 `{{script.research_snapshot}}` — the per-topic research bundle

Type: object. A snapshot of `research_contexts.context_json` taken at script-save time. Self-contained — even if `research_contexts` rows expire after 7 days, the script keeps its evidence.

Shape (the bundle the topicResearcher emits):

```ts
{
  source_excerpts: [{ url, title, source_type, full_text_cleaned, published_date }, ...],
  forum_snippets:  [{ url, thread_title, subreddit, snippet }, ...],
  paa_questions:   [string, ...],          // Google "People Also Ask" questions
  case_law:        [{ case_name, snippet, jurisdiction, year }, ...],
  market_signals:  {
    trajectory: 'rising' | 'flat' | 'falling' | 'unknown',
    outlier_titles: [{ title, views, url }, ...],         // high-view content patterns
    competitor_ad_texts: [{ competitor, format, text }, ...]
  }
}
```

These map exactly to the `_fact_refs[]` prefixes in §6:
- `s:i` → `source_excerpts[i]`
- `f:i` → `forum_snippets[i]`
- `p:i` → `paa_questions[i]`
- `c:i` → `case_law[i]`

`market_signals.outlier_titles` and `market_signals.competitor_ad_texts` are ORIENTATION ONLY — never cited via `_fact_refs`. (No `ot:` or `ca:` prefixes exist.)

May be `null` for very old scripts; arrays may be empty for sparse topics.

---

## 5. `slot` — the (format × platform) slot the rewriter must emit for

Provenance: built by `outputConfig.js` from `brand_kit` + `brand_profile` + topic, then passed per-iteration to `rewriter.js`.

| Placeholder | Type | Notes |
|---|---|---|
| `{{slot.slot_key}}` | string | Stable identifier — e.g. `post.facebook`, `carousel.linkedin`, `ad.meta.meta_feed_1_1`. The mechanical gate keys violations on this. |
| `{{slot.format}}` | enum | `post \| carousel \| story \| ad \| google_rsa` |
| `{{slot.platform}}` | enum | `facebook \| instagram \| linkedin \| meta \| google` |
| `{{slot.role}}` | string \| undefined | E.g. `single_frame`, `meta_variation`. Carousel slots have `card_roles[]` instead. |
| `{{slot.subplatform}}` | string \| undefined | E.g. `meta_feed_1_1` for ad placements. |
| `{{slot.placement.id}}` | string | E.g. `meta_feed_4_5`, `linkedin_feed_1_1`. |
| `{{slot.placement.dimensions}}` | object | `{ width, height }` — e.g. `{ width: 1080, height: 1350 }`. JSON-stringified. |
| `{{slot.placement.char_limits}}` | object | `{ headline, body, cta }` — but these are PLATFORM defaults; your prompt's slotContract overrides. |
| `{{slot.placement.aspect_ratio}}` | string | E.g. `4:5`, `1:1`, `9:16`, `1.91:1`. |
| `{{slot.placement.safe_inset}}` | object | `{ top, left, right, bottom }` in px. Mostly relevant for stories. |
| `{{slot.slide_count}}` | int \| undefined | Carousel only. Typical 8. |
| `{{slot.card_roles}}` | string[] \| undefined | Carousel only. E.g. `['cover','interior','interior',...,'cta']`. |
| `{{slot.variations}}` | int \| undefined | Ad only. Typical 3 (the meta-ad pattern is 3 variations per emission). |

**Example post slot:**
```json
{
  "slot_key": "post.facebook",
  "format": "post",
  "platform": "facebook",
  "role": "single_frame",
  "placement": {
    "id": "meta_feed_4_5",
    "platform": "meta",
    "dimensions": { "width": 1080, "height": 1350 },
    "aspect_ratio": "4:5",
    "char_limits": { "headline": 40, "body": 125, "cta": 20 },
    "safe_inset": { "top": 250, "left": 60, "right": 60, "bottom": 250 }
  }
}
```

---

## 6. `_fact_refs` prefix grammar — the truth-discipline contract

When your rewriter emits a content block with a SPECIFIC claim (number, percentage, date, year, case name, study citation, named entity, dollar figure, direct quote), it MUST tag the claim with at least one prefixed ref in `content._fact_refs[]`. The mechanical gate validates the SHAPE (it does NOT validate that the index actually exists in the source).

| Prefix | Source location | Index range |
|---|---|---|
| `s:i` | `script.research_snapshot.source_excerpts[i]` | 0..N |
| `f:i` | `script.research_snapshot.forum_snippets[i]` | 0..N |
| `p:i` | `script.research_snapshot.paa_questions[i]` | 0..N |
| `c:i` | `script.research_snapshot.case_law[i]` | 0..N |
| `h:<hat>:i` | `brand_profile.audience_research.hats.<hat>.findings[i]` (NOT exposed to the rewriter directly — these refs are propagated FROM the script's beats, where the upstream writer already tagged them) | `<hat>` ∈ `white \| red \| black \| yellow \| green \| blue` |

Regex the gate enforces:
```
^(?:s|f|p|c):\d+$|^h:(?:white|red|black|yellow|green|blue):\d+$
```

**Critical:** the rewriter does NOT have access to `brand_profile.audience_research`. It can only PROPAGATE `h:<hat>:i` refs that already appear in `script.beats[].fact_refs[]` or `script.hook_variations[].source_refs[]`. Inventing a new `h:<hat>:i` ref is a fabrication — flag it in your prompt.

---

## 7. `vocab_filters` — vocabulary-only brand filter

Provenance: extracted by the orchestrator from `brandHandoff.brand_context`:

```js
function pickVocabFilters(brandHandoff) {
  const ctx = brandHandoff?.brand_context || {};
  return {
    forbidden_terms:    ctx.forbidden_terms    || [],
    preferred_terms:    ctx.preferred_terms    || [],
    prohibited_phrases: ctx.prohibited_phrases || [],
  };
}
```

| Placeholder | Type | Notes |
|---|---|---|
| `{{vocab_filters.forbidden_terms}}` | string[] | NEVER emit any of these (case-insensitive substring; the gate catches them as `critical`). |
| `{{vocab_filters.preferred_terms}}` | string[] | When an alternative exists, prefer these (e.g. `clients` over `customers`). |
| `{{vocab_filters.prohibited_phrases}}` | string[] | Same enforcement as forbidden_terms but typically multi-word. |

**This is the ONLY brand info the rewriter sees in the user prompt.** No `voice_style`, no `tone_override`, no `brand_voice_blurb`, no `audience_description`. That's a deliberate spec decision — the register comes from the script, not from per-call brand voice fields.

If you want voice fields exposed, see §10.

---

## 8. What is NOT in the user prompt placeholders

Available at the orchestrator/rewriter level but NOT interpolated into your user message today. These exist as call-site arguments to `rewriter.js` and `runMechanicalGate(...)`:

| Variable | Where it lives | Why it's hidden |
|---|---|---|
| `brandKit` (full row: brand_name, colors, taglines, brand_voice_detail, content_style_rules, prohibited_elements, design_system, etc.) | Passed to `rewriter.js` | Spec lock: rewriter is vocab-only; no register inference. |
| `brandHandoff.brand_context.voice_style` | Passed to `rewriter.js` (used by mechanicalGate for vocab) | Spec lock: see above. |
| `brandHandoff.brand_context.tone_override` | Passed to `rewriter.js` | Spec lock. |
| `brandHandoff.brand_context.brand_voice_blurb` | Passed to `rewriter.js` | Spec lock. |
| `brandHandoff.brand_context.audience_description` | Passed to `rewriter.js` | Spec lock. |
| `brandHandoff.research.market_signals.outlier_titles` | Inside `script.research_snapshot.market_signals` | Available! Just not always referenced. |
| `brandHandoff.research.market_signals.competitor_ad_texts` | Inside `script.research_snapshot.market_signals` | Available! Just not always referenced. |
| `brandProfile.audience_research` | Read brand-side in `index.js`, NOT passed to rewriter | Spec lock — would balloon the prompt; the script already encodes hat-derived material via `_fact_refs`. |
| `script.emotion_arc` | Saved on `multi_pass_scripts` row | Not in `userVars`. Add if you want it. |
| `script.virality_thesis` | Saved on `multi_pass_scripts` row | Not in `userVars`. Add if you want it. |
| `script.sensory_report` | Saved on `multi_pass_scripts` row | Not in `userVars`. Add if you want it. |
| `script.multi_pass_metadata` | Saved on `multi_pass_scripts` row | Diagnostic only. |

---

## 9. The output contract — what the rewriter MUST emit

Opus emits exactly ONE `tool_use` block whose `input` is validated against your `rewriter_prompts.input_schema` (a JSON Schema). The orchestrator (`rewriter.js`) then splits the structured output into per-`(beat_key, variation_index)` rows for the `style_variations` table.

### 9.1 Variation count — the HARD rule

For every format except `google_rsa`, the rewriter emits:

| Beat | Variation count | Rule |
|---|---|---|
| `hook` (or `slide_0` cover for carousel/story, or per-ad-variation headline for ad) | **EXACTLY 5** — one per `material_lead` | All 5 leads must be distinct. The 5 leads are: `extreme_numeric_contrast`, `single_concrete_number`, `named_entity_with_stakes`, `verbatim_audience_language`, `concrete_scenario`. |
| Every other beat (context, escalation_*, climax, kicker, body, caption, slide_1..N interior, slide_N cta, ad description, ad cta) | **EXACTLY 2** | Two distinct angles or phrasings of the same beat material. |

**Google RSA exception:** RSA is its own variation system. It emits **15 unique headlines + 4 descriptions + 1 image_brief** in a flat structure (no per-beat 5+2 expansion). Operator approves individual headlines / descriptions in the UI.

### 9.2 Per-format output shape

Each rewriter prompt's `input_schema` must match its format below. Field names are exact.

#### `post` (single emission)

```json
{
  "slot_key": "post.facebook",
  "format": "post",
  "platform": "facebook",
  "style_language": "brutalist",
  "emitted_variant": "<style-specific enum>",
  "hook_variations": [
    { "variation_index": 0, "material_lead": "extreme_numeric_contrast",
      "content": { "headline": "...", "eyebrow": "...|null", "body": "<style-specific>",
                   "image": { "prompt": "...|null", "palette_references": ["..."] },
                   "emphasis_run": { "word": "...", "band_color_role": "accent" } | null,
                   "_fact_refs": ["s:0", "h:green:5"] } },
    { "variation_index": 1, "material_lead": "single_concrete_number", "content": { ... } },
    { "variation_index": 2, "material_lead": "named_entity_with_stakes", "content": { ... } },
    { "variation_index": 3, "material_lead": "verbatim_audience_language", "content": { ... } },
    { "variation_index": 4, "material_lead": "concrete_scenario", "content": { ... } }
  ],
  "body_variations": [
    { "variation_index": 0, "content": { ... } },
    { "variation_index": 1, "content": { ... } }
  ],
  "caption_variations": [
    { "variation_index": 0, "content": "..." },   // 200-280 chars
    { "variation_index": 1, "content": "..." }
  ]
}
```

Total emitted rows = **5 + 2 + 2 = 9** style_variations rows per post call.

#### `carousel` (8 slides typical)

```json
{
  "slot_key": "carousel.linkedin",
  "format": "carousel",
  "platform": "linkedin",
  "style_language": "brutalist",
  "visual_world": "...",                  // shared visual through-line, ≥60 chars
  "image_hook": "...|null",
  "slides": [
    { "card_role": "cover",   "card_index": 0,
      "variations": [ /* 5 entries, one per material_lead */ ] },
    { "card_role": "interior", "card_index": 1, "variations": [ /* 2 */ ] },
    { "card_role": "interior", "card_index": 2, "variations": [ /* 2 */ ] },
    { "card_role": "interior", "card_index": 3, "variations": [ /* 2 */ ] },
    { "card_role": "interior", "card_index": 4, "variations": [ /* 2 */ ] },
    { "card_role": "interior", "card_index": 5, "variations": [ /* 2 */ ] },
    { "card_role": "interior", "card_index": 6, "variations": [ /* 2 */ ] },
    { "card_role": "cta",      "card_index": 7, "variations": [ /* 2 */ ] }
  ],
  "caption_variations": [
    { "variation_index": 0, "content": "..." },
    { "variation_index": 1, "content": "..." }
  ]
}
```

Each slide variation:
```json
{
  "variation_index": 0,
  "emitted_variant": "<style-specific enum>",
  "content": { "headline", "eyebrow", "body", "image", "emphasis_run", "_fact_refs" }
}
```

Total rows = **5 (cover) + 6×2 (interior) + 2 (cta) + 2 (caption) = 21** style_variations per carousel call.

`card_index` MUST equal the array position. The default 8-slide map (cover + 6 interior + cta) follows the brief's slide→beat mapping (cover→hook, slide_1→context, slide_2..3→escalation_1, slide_4→escalation_2, slide_5..6→climax, slide_7→kicker/cta).

#### `story` (3-7 frames, 9:16)

Same shape as carousel but tighter caps (5-7s dwell per frame). Cover and final frame are mandatory. For 3-frame stories: rupture | escalation+climax | resolution. For 7-frame: full carousel-shape.

#### `ad` (3 ad variations, each with sub-variations)

```json
{
  "slot_key": "ad.meta.meta_feed_1_1",
  "format": "ad",
  "platform": "meta",
  "style_language": "brutalist",
  "ad_variations": [
    {
      "ad_variation_number": 1,
      "lead_hook_variation_index": 0,        // points to script.hook_variations[0]
      "headline_variations":    [ /* 2 entries */ ],
      "body_variations":        [ /* 2 entries */ ],
      "description_variations": [ /* 2 entries */ ],
      "cta_variations":         [ /* 2 entries */ ],
      "image_variations":       [ /* 2 entries */ ]
    },
    { "ad_variation_number": 2, "lead_hook_variation_index": 1, /* same shape */ },
    { "ad_variation_number": 3, "lead_hook_variation_index": 2, /* same shape */ }
  ]
}
```

Each sub-variation is `{ variation_index: 0|1, text/prompt, _fact_refs?, ... }`.

Total rows = **3 ad_variations × 5 sub-groups × 2 = 30** style_variations per ad call.

#### `google_rsa` (15 headlines + 4 descriptions + 1 image_brief)

```json
{
  "slot_key": "ad.google.rsa",
  "format": "google_rsa",
  "platform": "google",
  "style_language": "brutalist",
  "headlines":    [ { "text": "...", "source_beat": "hook" }, /* ...×15 total, ALL UNIQUE */ ],
  "descriptions": [ { "text": "...", "source_beat": "context" }, /* ...×4 total */ ],
  "image_brief":  { "prompt": "...", "palette_references": ["..."] }
}
```

Hard Google policy rules (mechanical gate enforces all four):
- Each headline ≤ 30 chars; each description ≤ 90 chars
- NO `!` anywhere in headlines or descriptions
- NO ALL-CAPS words (regex `\b[A-Z]{2,}\b`)
- All 15 headlines must be UNIQUE (case-insensitive)

Total rows = **15 + 4 + 1 = 20** entries per RSA call (operator approves each individually).

### 9.3 Per-style `emitted_variant` enums

Each variation MUST carry `emitted_variant` matching the style's allowed set:

| style_language | emitted_variant enum |
|---|---|
| `brutalist` | `paper_on_ink \| ink_on_paper \| accent_ground \| photo_ground_dark \| photo_ground_paper` |
| `quiet_editorial` | `paper_dominant \| rule_line_only \| split_column` |
| `duotone_editorial` | `full_bleed \| tight_crop \| wide_negative_space` |
| `magazine_cover_portrait` | `portrait_dominant \| split_portrait_text \| cover_lockup` |

The renderer reads this to choose the composition template.

### 9.4 Per-style image rules (HARD)

| style_language | image.prompt | image.palette_references |
|---|---|---|
| `brutalist` | non-null string (drawn from `script.beats[hook].visual_prompts[]`) | natural-language palette names ONLY (never hex) |
| `quiet_editorial` | **MUST be null** (image-free style) | **MUST be []** (empty) |
| `duotone_editorial` | non-null string (REQUIRED — duotone fails without imagery) | natural-language palette names |
| `magazine_cover_portrait` | **MUST be null** (typographic only) | **MUST be []** (empty) |

The mechanical gate flags any quiet/magazine emission with non-null `image.prompt` as `critical`.

### 9.5 The marker word (`emphasis_run`) — when required and how

`emphasis_run` is the highlight band/colour-only emphasis on a single word in the headline. The structure:

```json
"emphasis_run": { "word": "$40,000", "band_color_role": "accent" } | null
```

| style_language | emphasis_run requirement |
|---|---|
| `brutalist` | REQUIRED on every headline (default treatment: `highlight_band`, band_color_role = `accent`) |
| `quiet_editorial` | OPTIONAL — when present, treatment is `color_only` or `italic`, not band |
| `duotone_editorial` | OPTIONAL — treatment can be `highlight_band` or `duotone_invert` (the duotone-only variant) |
| `magazine_cover_portrait` | DEFAULT `highlight_band` (cover-line authority); OPTIONAL omission for editorial-style covers |

**The marker word MUST appear as a substring of `content.headline` (case-insensitive).** The mechanical gate uses substring match (NOT word-boundary), so markers like `$40,000` or `$400` work cleanly. Word length capped at 18 chars (renderer wrap limit). Brutalist post + carousel cover further cap any word in the headline at 14 chars (canvas-edge bleed prevention).

### 9.6 Tool name convention

`rewriter.js` derives the tool name from `(format, style_language)`:

```js
function pickToolName(format, styleLanguage) {
  return `emit_${styleLanguage.replace('_', '')}_${format}_pack`
    .replace('quieteditorial', 'quiet')
    .replace('duotoneeditorial', 'duotone')
    .replace('magazinecoverportrait', 'magazine');
}
```

Result table:

| style × format | tool name |
|---|---|
| brutalist × post | `emit_brutalist_post_pack` |
| brutalist × carousel | `emit_brutalist_carousel_pack` |
| brutalist × ad | `emit_brutalist_ad_pack` |
| brutalist × google_rsa | `emit_brutalist_google_rsa_pack` |
| brutalist × story | `emit_brutalist_story_pack` |
| quiet_editorial × post | `emit_quiet_post_pack` |
| quiet_editorial × carousel | `emit_quiet_carousel_pack` |
| duotone_editorial × post | `emit_duotone_post_pack` |
| duotone_editorial × carousel | `emit_duotone_carousel_pack` |
| magazine_cover_portrait × post | `emit_magazine_post_pack` |
| magazine_cover_portrait × carousel | `emit_magazine_carousel_pack` |

Your prompt's "EMIT" instruction line MUST reference this exact name; the orchestrator passes `tool_choice: { type: 'tool', name: <derived> }` to Anthropic.

### 9.7 How the orchestrator splits the output → DB rows

`splitIntoVariations()` in `rewriter.js` traverses your tool_use input and writes one `style_variations` row per (beat_key, variation_index):

| Format | beat_key values produced in DB |
|---|---|
| `post` | `hook` (×5), `body` (×2), `caption` (×2) |
| `carousel` | `slide_0` (×5), `slide_1` (×2), ..., `slide_7` (×2) |
| `ad` | `ad1_headline` (×2), `ad1_body` (×2), `ad1_description` (×2), `ad1_cta` (×2), `ad1_image` (×2), `ad2_*`, `ad3_*` |
| `google_rsa` | (different — no per-beat split; each headline/description is its own approvable item) |

Each row gets `script_id`, `brand_profile_id`, `style_language`, `format`, `platform`, `slot_key`, `beat_key`, `variation_index`, `content`, `status='pending'`, `created_at`. The operator UI groups them by slot_key → beat_key for KEEP / EDIT / DELETE.

### 9.8 Required vs optional content fields per format

Per-content-payload, these fields' presence:

| Field | post | carousel | ad | google_rsa |
|---|---|---|---|---|
| `headline` | required | required | required (in headline_variations) | (each item IS the headline) |
| `body` | "" for brutalist; required string for quiet/magazine; ≤140 for duotone | required for interior slides; "" for cover/cta where appropriate | required (in body_variations) | n/a |
| `eyebrow` | optional string \| null | optional | n/a | n/a |
| `cta` | n/a in post | required on cta slide only | required (in cta_variations) | n/a |
| `image` | required object | required object per slide | required (in image_variations) | required at top-level (image_brief) |
| `emphasis_run` | per §9.5 | per §9.5 | optional on headline | n/a |
| `_fact_refs` | required array (may be empty) | required array | required array (on body_variations + headline_variations) | n/a (RSA mechanical gate doesn't enforce per-headline) |

### 9.9 Universal output rules

- ONE `tool_use` per call. If the model emits two, the orchestrator throws.
- Empty `_fact_refs: []` is allowed ONLY for beats with no specific claims.
- `_fact_refs` entries must match `^(?:s|f|p|c):\d+$|^h:(white|red|black|yellow|green|blue):\d+$`. The mechanical gate flags any other shape as `critical`.
- All char/word caps are PER-PROMPT (defined in your `input_schema`). The mechanical gate enforces a few universal floors (14-char max-word for brutalist post/cover, image-free enforcement, RSA chars).
- The model is forced (`tool_choice: { type: 'tool', name: <toolName> }`) — refusing the tool is not allowed.

---

## 10. How to expose more variables to the rewriter

If you want a placeholder that isn't in §3-§7 (e.g. `{{brandKit.taglines}}` or `{{script.virality_thesis}}`), tell me. The change is one of two flavors:

### 10.1 Already-passed-in variables (cheap to expose)

`brandKit`, `brandHandoff` — passed as args to `rewriter.js` already. Adding to `userVars` is a 1-line change. Examples I'd add on request:

- `{{brandKit.colors}}` — array of `{ hex, role }` for image prompt grounding
- `{{brandKit.taglines}}` — voice samples
- `{{brandKit.content_style_rules}}` — explicit voice instruction
- `{{brandHandoff.brand_context.voice_style}}` — register
- `{{brandHandoff.brand_context.tone_override}}` — explicit override
- `{{brandHandoff.brand_context.brand_voice_blurb}}` — voice blurb
- `{{brandHandoff.brand_context.audience_description}}` — audience

### 10.2 Not-yet-passed variables (1-2 lines in `index.js`)

- `{{brandProfile.audience_research}}` — the 6-hat × 5-stage research. Currently the orchestrator reads it for `runHookEnrichment` but doesn't pass it to `rewriteOneSlot`. Adding requires a new `userVars.audience` root.
- `{{script.emotion_arc}}` — exists on `multi_pass_scripts`; trivial to expose.
- `{{script.virality_thesis}}` — exists on `multi_pass_scripts`; trivial.
- `{{script.sensory_report}}` — exists on `multi_pass_scripts`; trivial.

---

## 11. The active-row lookup query

This is the SQL the orchestrator runs to find your row:

```sql
SELECT id, system_prompt, user_prompt_template, input_schema, version
FROM rewriter_prompts
WHERE style_language = $1   -- from brand_profile.design_language_id
  AND format         = $2   -- from outputConfig.outputs[i].format
  AND platform       = $3   -- from outputConfig.outputs[i].platform
  AND is_active      = true
LIMIT 1;
```

Partial unique index: `idx_rewriter_prompts_active_unique (style_language, format, platform) WHERE is_active = true`. So at most ONE active row per `(style, format, platform)`.

If the row is missing, the orchestrator throws — you'll see the slot fail with `"no active rewriter_prompts row for (...)"`.

---

## 12. Cache behaviour

The rewriter's system block carries `cache_control: { type: 'ephemeral' }`. Anthropic caches the system message for 5 minutes. Implications:

- Multiple rewriter calls back-to-back for the SAME `(style, format, platform)` row hit cache → ~10% input cost on the prefix.
- A different `(style, format, platform)` row = different system_prompt = cache miss.
- A retry on critical violation appends a correction block to the **user message** (not the system) — the cached system stays warm.

This is why the spec architecture is "no shared kernel, each row is self-contained." Cross-row composition would defeat the cache.

---

## 13. The mechanical gate — what gets validated AFTER your prompt fires

Your prompt must teach Opus to AVOID these. The gate checks every emission:

| Check | Severity | Detection |
|---|---|---|
| Em-dash `—` | warning | regex `/—/u` |
| Forbidden term | critical | substring (case-insensitive) against `vocab_filters.forbidden_terms` |
| Prohibited phrase | critical | substring against `vocab_filters.prohibited_phrases` |
| Marker word missing from headline | critical | substring (case-insensitive) of `content.emphasis_run.word` in `content.headline` |
| Bad `_fact_refs` shape | critical | regex `^(?:s\|f\|p\|c):\d+$\|^h:(white\|red\|black\|yellow\|green\|blue):\d+$` |
| Image hex in palette_references | warning | regex `#[0-9a-fA-F]{3,8}` |
| Image-free style with non-null image.prompt | critical | for `quiet_editorial`, `magazine_cover_portrait` |
| Google RSA: `!` in headlines | critical | substring |
| Google RSA: ALL_CAPS word in headlines | critical | regex `\b[A-Z]{2,}\b` |
| Google RSA: duplicate headlines | critical | case-insensitive equality |
| 14-char max-word for brutalist post + carousel cover | critical | per-word length check |

**Critical → 1 retry** with violations injected as a correction block in the user message. **Still failing → row is persisted with `_gate_violations` attached to its `content` for operator visibility (operator decides EDIT or DELETE).**

Source of truth: `api/lib/contentPack/mechanicalGate.js`.

---

## 14. Quick reference — the placeholder cheat sheet

```
TOPIC
  {{topic.title}}
  {{topic.hook_concept}}
  {{topic.story_context}}
  {{topic.payoff}}
  {{topic.source_url}}

SCRIPT
  {{script.beats}}                  → JSON array, each {beat_key, prose, visual_prompts[], fact_refs[]}
  {{script.hook_variations}}        → JSON array of 5 hooks, each {variation_index, material_lead, text, visual_prompts[], source_beat, source_refs[], rationale}
  {{script.narration_full}}         → string with [BEAT] markers
  {{script.research_snapshot}}      → JSON object, see §4.4

SLOT
  {{slot.slot_key}}                 → string ID
  {{slot.format}}                   → enum
  {{slot.platform}}                 → enum
  {{slot.role}}                     → string (post/ad)
  {{slot.subplatform}}              → string (ad)
  {{slot.placement.id}}             → string
  {{slot.placement.dimensions}}     → JSON {width, height}
  {{slot.placement.char_limits}}    → JSON {headline, body, cta}
  {{slot.placement.aspect_ratio}}   → string
  {{slot.placement.safe_inset}}     → JSON {top, left, right, bottom}
  {{slot.slide_count}}              → int (carousel)
  {{slot.card_roles}}               → array (carousel)
  {{slot.variations}}               → int (ad)

VOCAB
  {{vocab_filters.forbidden_terms}}     → string[]
  {{vocab_filters.preferred_terms}}     → string[]
  {{vocab_filters.prohibited_phrases}}  → string[]
```

If you reach for a variable not in this list, ask me to expose it (§10) or check `rewriter.js` line ~77.
