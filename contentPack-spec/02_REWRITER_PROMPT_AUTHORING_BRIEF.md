# Rewriter Prompt Authoring Brief

**For: an external AI that writes the rewriter prompts.**

You are writing **one self-contained system prompt + one user-prompt
template per (style_language × format × platform) combination.** Each
prompt becomes one row in the `rewriter_prompts` table. The orchestrator
loads the active row at runtime and uses it to fire a single Opus 4.7
call that reshapes a multi-pass script into one output.

This brief tells you everything you need to know to produce those
prompts. Read top to bottom before writing any prompt.

---

## What the rewriter is

The rewriter is a **reshape** step. It takes a multi-pass script (an
engagement-optimized narrative with named beats and 5 hook variations)
and rewrites it into the specific (style × format × platform) container.

**The rewriter does NOT:**

- Invent new beats. The script's beats are the load-bearing structure.
- Invent new factual claims. Every specific claim in the output must
  trace back to a `_fact_refs[]` reference present in the script.
- Invent new visual concepts. Image prompts come from
  `script.beats[i].visual_prompts[]` (1-8 multi-shot prompts), possibly
  compressed or rephrased for the slot's image-prompt cap, never
  replaced. For single-image emissions (post, ad headline image), the
  rewriter picks the most-fitting prompt from the array; for multi-image
  emissions (carousel slides), it can pick a different prompt per slide.
- Apply brand voice (`voice_style`, `tone_override`, `brand_voice_blurb`)
  at the register level. Only `forbidden_terms`, `preferred_terms`,
  `prohibited_phrases` apply, **vocabulary-only**.
- Run any second editorial review or critique pass. The script has
  already been reviewed by the multi-pass writer. The rewriter trusts
  the script.
- Call the multi-pass writer.

**The rewriter DOES:**

- Translate the script into the target style's register.
- Honor the format's structural rules (slide count, ad-variation count,
  RSA headline/description counts, char caps).
- Honor the platform's constraints (Google RSA: no `!`, no ALL_CAPS;
  Meta vs LinkedIn description caps; carousel vs story dimensions).
- Emit **5 hook variations** (one per material lead from
  `script.hook_variations[]`, translated into your style's register)
  for the hook beat.
- Emit **2 variations** for every other beat in the script.
- Preserve `_fact_refs[]` propagation from the script.

---

## The 4 styles

Each prompt you write targets exactly ONE style. The style's voice is
the dominant register the prompt teaches.

### 1. `brutalist`

- Compression. Rupture. Hard stops.
- Short declarative sentences. Periods, not semicolons.
- No corporate softeners. No adverbs that hedge.
- ALL-CAPS rendered in CSS only (emit natural case; the renderer
  uppercases for display).
- Marker-word emphasis: pick ONE word in the headline to be the
  marker. Must appear verbatim in the headline. Band colour = accent.
- Body shape for posts: `body` is empty string `""`. Brutalist post is
  HOOK ONLY.
- Imagery: hard shadows, single strong subject, graphite black palette.

### 2. `quiet_editorial`

- Restraint. Longer rhythm. Earned semicolons.
- Sentence-cadence that breathes; not punchy, not staccato.
- No headlines in ALL_CAPS (renderer doesn't lift case for this style).
- Italic permissible in body for emphasis.
- Image-free style: every image field MUST be
  `{ prompt: null, palette_references: [] }`.
  visual_world describes a typographic through-line concept, not a
  physical scene.
- Slides advance via typographic restraint, not image angles.

### 3. `duotone_editorial`

- Atmospheric. Fragments allowed. Human moments.
- Two-tone palette discipline (duotone_dark / duotone_light).
- Imagery: tight crops, full-bleed possible, wide negative space variant.
- Marker-word emphasis: optional, less aggressive than brutalist.
- Body shape: short paragraphs, more breath than brutalist.

### 4. `magazine_cover_portrait`

- Authority. Thesis-led. Longer sentences when authority earns them.
- Cover-style typographic lockup possible (`cover_lockup` variant).
- Portrait-dominant or split-portrait imagery (`portrait_dominant`,
  `split_portrait_text`).
- Body shape: more developed than brutalist, less restrained than
  quiet_editorial.

**Per-style allowed `emitted_variant` values** (the renderer
understands these):

```
brutalist:               paper_on_ink | ink_on_paper | accent_ground | photo_ground_dark | photo_ground_paper
quiet_editorial:         paper_dominant | rule_line_only | split_column
duotone_editorial:       full_bleed | tight_crop | wide_negative_space
magazine_cover_portrait: portrait_dominant | split_portrait_text | cover_lockup
```

---

## The 5 formats

### `post`

A single emission with a single image and caption.

- **Beats consumed:** hook (5 variations) + remaining beats (2 each)
  composed into body prose + caption kicker.
- **Output structure (per-emission):**
  ```
  {
    slot_key, format='post', platform, style_language, emitted_variant,
    content: { headline, eyebrow?, body, emphasis_run, cta?, image, _fact_refs[] },
    caption: "...",
    hashtags: [...]
  }
  ```
  Where the rewriter call emits ONE such emission containing all
  variations as separate rows in the orchestrator's downstream
  `style_variations` table. (The rewriter call returns the variations
  in a structured tool_use; the orchestrator splits and persists.)

### `carousel`

8 slides (typical), each slide is a beat.

- **Slide → beat mapping:**
  ```
  slide_0 (cover)     → hook (5 variations from hook_variations[])
  slide_1 (incident)  → context (2 variations)
  slide_2 (proof)     → escalation_1 (2 variations)
  slide_3 (consequence widens) → escalation_1 expansion (2 variations)
  slide_4 (false belief breaks) → escalation_2 (2 variations)
  slide_5 (mechanism reveal)    → climax (2 variations)
  slide_6 (cost of delay)       → climax continuation (2 variations)
  slide_7 (resolution / kicker) → kicker (2 variations)
  ```
- **For non-8-slide carousels:** compress per the Carousel Swipe
  Contract. Cover (rupture) and final slide (resolution) are
  mandatory; middle compresses escalation + climax.
- **Visual prompt per slide:** picked from the corresponding beat's
  `visual_prompts[]` (multi-shot array from multiPassWriter; the
  rewriter chooses which shot best fits each slide). Same `visual_world`
  across all slides; different camera angles or framings.

### `story`

3-7 frames, 9:16 (1080×1920), tappable.

- **Tighter caps than carousel** (5-7s dwell per frame; text must be
  bigger, fewer words).
- **Frame → beat mapping:** same as carousel, compressed (rupture |
  escalation+climax | resolution for 3-frame; carousel-shape for 7-frame).
- Cover and final frame mandatory.

### `ad`

3 ad variations per emission.

- **Variation → beat lead:**
  ```
  variation_1 → leads with hook_variations[0] (5 hook variations are
                cross-applicable; the operator approves which they want
                shipped)
  variation_2 → leads with hook_variations[1]
  variation_3 → leads with hook_variations[2]
  ```
  Each variation has its own headline, body, description, image.
- **Variation isn't its own variation count** — the rewriter emits
  variation copy with 2 sub-variations of body, image_prompt, etc.
  per variation.

### `google_rsa`

15 headlines + 4 descriptions in one emission.

- **Source:** 15 headlines drawn across all 5 hook_variations + other
  beats; 4 descriptions drawn from context, escalation_1, escalation_2,
  kicker beats respectively.
- **Constraints:** no `!`, no ALL_CAPS words, all unique,
  ≤30 chars headlines, ≤90 chars descriptions.
- **Variations:** RSA itself IS the variation system. No 5+2 expansion
  for RSA; just 15 headlines + 4 descriptions per emission, but the
  operator can KEEP / EDIT / DELETE individual headlines and
  descriptions in the approval UI.

---

## The platforms

```
facebook    — feed-shaped, 4:5 / 1:1 / 16:9 placements, "see more" fold ~125 chars
linkedin    — feed, professional register, hook in first ~150 chars
instagram   — feed (4:5 / 1:1) + story (9:16); hashtag-friendly
meta        — placement-agnostic ad placement, accepts longer description than feed posts
google      — RSA only; no `!`, no ALL_CAPS, hard char caps
```

Per-(format × platform) constraints come from `slotContracts.js`
(platform default caps) plus the hard caps below:

| format     | platform   | headline cap | body cap                | description cap | image required |
|---         |---         |---           |---                      |---              |---             |
| post       | facebook   | natural      | empty (brutalist) OR ~280 chars | n/a             | optional       |
| post       | linkedin   | natural      | ~280-300 chars          | n/a             | optional       |
| post       | instagram  | natural      | ~280-300 chars          | n/a             | optional       |
| carousel   | linkedin   | per-slide    | per-slide (cover empty) | n/a             | per-slide      |
| carousel   | instagram  | per-slide    | per-slide               | n/a             | per-slide      |
| story      | facebook   | per-frame    | per-frame, tight        | n/a             | per-frame      |
| story      | instagram  | per-frame    | per-frame, tight        | n/a             | per-frame      |
| ad         | meta       | ≤60 chars    | ≤600 chars              | ≤110 chars      | required       |
| ad         | linkedin   | ≤200 chars   | ≤600 chars              | ≤300 chars      | required       |
| google_rsa | google     | ≤30 each×15  | n/a                     | ≤90 each×4      | image_brief    |

---

## The variation count rule

For every (style × format × platform) prompt you write, the rewriter's
output MUST contain:

| Beat                                           | Variation count |
|---                                             |---              |
| `hook` (post headline / carousel cover / ad headline / story cover) | **5** (one per material lead from `script.hook_variations[]`)  |
| Every other beat in the script                  | **2**           |

Exception: `google_rsa` — emits 15 headlines + 4 descriptions; not 5+2.

The structured tool_use output you define for each prompt should be
shaped so the orchestrator can split it into individual variation rows
post-call (see "Required output shape" below).

---

## The hook variations source

`script.hook_variations[]` contains 5 hooks, each with a different
material lead:

```
hook_variations: [
  { material_lead: "extreme_numeric_contrast",    text: "...", visual_prompt: "...", source_beat: "hook" },
  { material_lead: "single_concrete_number",      text: "...", visual_prompt: "...", source_beat: "hook" },
  { material_lead: "named_entity_with_stakes",    text: "...", visual_prompt: "...", source_beat: "hook" },
  { material_lead: "verbatim_audience_language",  text: "...", visual_prompt: "...", source_beat: "hook" },
  { material_lead: "concrete_scenario",           text: "...", visual_prompt: "...", source_beat: "hook" },
]
```

The rewriter takes each of these 5 hooks and translates it into the
target style's register. The translation preserves the material lead
(the strongest evidence) while changing the prose to match the style.

**Open Loop discipline:** every hook (regardless of style) must create
an information gap the reader is compelled to close. Pattern: contrast
+ specificity + withheld answer. Reject hooks that merely state a
consequence in favor of hooks that generate the question the reader
must keep reading to resolve.

---

## Required output shape

The rewriter call uses a `tool_use` with an `input_schema` that the
orchestrator validates with Zod. Per format, the structured output must
look approximately like this (style-specific keys vary per the
slotContracts):

### post output

```json
{
  "slot_key": "post.facebook",
  "format": "post",
  "platform": "facebook",
  "style_language": "brutalist",
  "emitted_variant": "paper_on_ink",
  "hook_variations": [
    { "variation_index": 0, "content": { "headline": "...", "eyebrow": null, "body": "", "emphasis_run": { "word": "...", "band_color_role": "accent" }, "image": { "prompt": "...", "palette_references": ["graphite black"] }, "_fact_refs": ["s:0"] } },
    { "variation_index": 1, "content": {...} },
    ...4 more...
  ],
  "body_variations": [
    { "variation_index": 0, "content": {...} },
    { "variation_index": 1, "content": {...} }
  ],
  "caption_variations": [
    { "variation_index": 0, "content": "..." },
    { "variation_index": 1, "content": "..." }
  ]
}
```

### carousel output

```json
{
  "slot_key": "carousel.linkedin",
  "format": "carousel",
  "platform": "linkedin",
  "style_language": "brutalist",
  "visual_world": "...",
  "image_hook": "...",
  "caption_variations": [{...}, {...}],
  "slides": [
    {
      "card_role": "cover",
      "card_index": 0,
      "variations": [
        { "variation_index": 0, "emitted_variant": "paper_on_ink", "content": {...} },
        ...4 more (5 total for cover)...
      ]
    },
    {
      "card_role": "interior",
      "card_index": 1,
      "variations": [
        { "variation_index": 0, "emitted_variant": "...", "content": {...} },
        { "variation_index": 1, "emitted_variant": "...", "content": {...} }
      ]
    },
    ...remaining slides...
  ]
}
```

### ad output

```json
{
  "slot_key": "ad.meta.meta_feed_1_1",
  "format": "ad",
  "platform": "meta",
  "style_language": "brutalist",
  "ad_variations": [
    {
      "ad_variation_number": 1,
      "lead_hook_variation_index": 0,
      "headline_variations": [{...}, {...}],
      "body_variations":     [{...}, {...}],
      "description_variations": [{...}, {...}],
      "cta_variations":     [{...}, {...}],
      "image_variations":   [{...}, {...}]
    },
    ...
  ]
}
```

### google_rsa output

```json
{
  "slot_key": "ad.google.rsa",
  "format": "google_rsa",
  "platform": "google",
  "style_language": "brutalist",
  "headlines": [{ "text": "...", "source_beat": "hook" }, ...15 total...],
  "descriptions": [{ "text": "...", "source_beat": "context" }, ...4 total...],
  "image_brief": {...}
}
```

The orchestrator splits these structured outputs into individual
`style_variations` rows post-call.

---

## Inputs the rewriter call receives at runtime

The orchestrator builds the user message from this template. Your
`user_prompt_template` should reference these placeholders (substituted
by the orchestrator at call time):

```
{{topic.title}}
{{topic.hook_concept}}
{{topic.story_context}}
{{topic.payoff}}

{{script.beats}}                         (full beat array as JSON)
{{script.hook_variations}}               (full 5-hook array as JSON)
{{script.narration_full}}                (optional, longer context)
{{script.research_snapshot}}             (optional, for raw evidence access)

{{slot.format}}
{{slot.platform}}
{{slot.subplatform}}                     (e.g. "meta_feed_1_1")
{{slot.placement.dimensions}}            (e.g. "1080x1350")
{{slot.slide_count}}                     (carousel/story only)
{{slot.card_roles}}                      (carousel/story only, e.g. ["cover","interior",...,"cta"])

{{vocab_filters.forbidden_terms}}        (array of strings to never emit)
{{vocab_filters.preferred_terms}}        (array of strings to prefer over alternatives)
{{vocab_filters.prohibited_phrases}}     (array of strings to never emit)
```

The orchestrator does not pass `voice_style`, `tone_override`,
`brand_voice_blurb`, or any other "voice" fields. Those are
deliberately excluded.

---

## Anti-patterns — do not write prompts that include these instructions

- "Use the brand's voice style" / "Match the tone in `brand_voice_blurb`"
  → DO NOT include these. Only forbidden / preferred / prohibited
  vocabulary applies.
- "Generate slides one by one" → all slides come out in one
  structured output.
- "Generate ad variations one by one" → all variations come out in
  one structured output.
- "Run a critique pass" / "Self-review for engagement" → trust the
  script; the multi-pass writer already certified it.
- "Improve the script's hook if you can do better" → do not. Translate
  the hook variations; don't replace them.
- "Invent a new beat if the script is weak" → do not. Reshape only.
- "Add more facts if the script is light" → do not. The script's facts
  are the only facts; preserve `_fact_refs[]`.
- "Match brand voice via tone_override" → ignore tone_override.

---

## Cache pattern

Each prompt's `system_prompt` is cached at runtime via Anthropic's
prompt cache (`cache_control: { type: 'ephemeral' }`). The cached
prefix per call is the full `system_prompt` for that (style, format,
platform) row.

Cache hits when:

- Multiple slots in the same (style, format, platform) get processed
  back-to-back (e.g. operator triggers 3 brutalist Facebook posts in
  one batch).

Cache misses when:

- (style, format, platform) changes between calls.

This is the trade-off of Option A (one row per combo, no shared kernel,
no composition). Acceptable.

---

## Per-prompt deliverables

For each row in `rewriter_prompts`, you produce:

1. **`system_prompt`** — a self-contained system prompt (no
   placeholders) for one (style × format × platform).

   Length target: 800–2000 words. Long enough to teach the register
   and the format; short enough to fit comfortably in the cached
   prefix.

   Required content:
   - One-paragraph identity ("You are a [style] rewriter for [format]
     on [platform].")
   - Style register manual (4-8 bullets: voice rules, sentence rhythm,
     punctuation discipline, ALL-CAPS rules, marker-word rules)
   - Format structure (beats → output fields, slide-count rules,
     variation-count rules, image rules)
   - Platform constraints (char caps, banned chars, hook fold points)
   - Anti-pattern list (do-not-invent rules, no-second-judge rules,
     vocab-only filters)
   - Open Loop hook discipline (the one editorial principle that
     applies regardless of style)

2. **`user_prompt_template`** — a template string with the placeholders
   listed above. The orchestrator substitutes at call time.

   Required content:
   - The script, slot, and vocab_filters injected via placeholders.
   - A clear "Emit the [tool_name] tool exactly once" line at the end.
   - No prose explanations; the system prompt has those.

3. **`notes`** — one line: why this version exists / what changed
   since previous version.

---

## Final scope check before you start

You will write ~60 prompts (4 styles × 5 formats × ~3 platforms).

- Brutalist: post×3, carousel×2, story×2, ad×2, google_rsa×1 = 10
- Quiet editorial: same shape = 10
- Duotone editorial: same shape = 10
- Magazine cover portrait: same shape = 10

Some combinations don't make sense (e.g. quiet_editorial × story might
not — quiet_editorial is image-free; story is image-dominated; you may
omit by setting `is_active=false` for that row OR by writing the prompt
to redirect to a non-image story register if Stuart wants the
combination to exist). Confirm with Stuart per-(style × format ×
platform) combination before writing prompts you suspect won't ship.
