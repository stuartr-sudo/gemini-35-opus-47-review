# Rewriter Prompt Template — fork once per (style × format × platform)

> **Audience:** you, authoring the ~60 rows in `rewriter_prompts`.
>
> **What this is:** a structural skeleton. The sections, the order, the
> placeholders, the input_schema shape. Theory and register text are
> YOUR job — those are what differ between the 60 cells.
>
> **What this is NOT:** a finished prompt. Rendering this verbatim into
> Opus will produce nothing useful. It's the chassis.
>
> **Where the row goes:** one row in `rewriter_prompts`:
> ```sql
> INSERT INTO rewriter_prompts (
>   style_language, format, platform,
>   system_prompt, user_prompt_template, input_schema,
>   is_active, version, notes
> ) VALUES (...);
> ```

---

## 1. The 60-cell matrix — what to author

4 styles × 5 formats × ~3 platforms each ≈ 60. Some cells don't make sense and should be `is_active=false` (or skipped).

| | post | carousel | story | ad | google_rsa |
|---|---|---|---|---|---|
| **brutalist** | facebook ✅ / instagram ✅ / linkedin ✅ | linkedin ✅ / instagram ✅ | instagram / facebook / tiktok | meta ✅ / linkedin | google ✅ |
| **quiet_editorial** | facebook / instagram / linkedin ✅ | linkedin / instagram | ⚠ image-free + 9:16 may not work | linkedin | google |
| **duotone_editorial** | facebook / instagram ✅ / linkedin | linkedin / instagram | instagram / facebook / tiktok | meta / linkedin | ⚠ google_rsa is image_brief only |
| **magazine_cover_portrait** | facebook / instagram / linkedin ✅ | linkedin / instagram | instagram (cover-style) | meta / linkedin | google |

✅ = currently seeded in DB.
⚠ = potential incompatibility (verify before authoring).

**`google_rsa` BLOCKER:** `splitIntoVariations` in `api/lib/contentPack/rewriter.js` does not yet have a `headlines[] / descriptions[]` branch. RSA prompts authored today will throw at runtime. Either (a) wait for me to add the branch, or (b) author all RSA rows last after the splitter is patched. Tell me when you want this fixed.

---

## 2. system_prompt — section-by-section skeleton

Each `### SECTION` below is a block in the system_prompt. The `[STYLE-SPECIFIC]`, `[FORMAT-SPECIFIC]`, `[PLATFORM-SPECIFIC]`, `[UNIVERSAL]` tags tell you what changes across the 60 cells.

```
You are a [STYLE]-register rewriter for [FORMAT] on [PLATFORM].          ← row 1: identity line, 3 vars

You take a multi-pass script (an engagement-optimised narrative with named
beats and 5 hook variations from the upstream writer) and reshape it into
a single [PLATFORM] [FORMAT] emission in the [STYLE] register. The script
is your only source. You translate; you do not invent.

═══ STYLE REGISTER — [STYLE name in CAPS] ═══                            ← [STYLE-SPECIFIC] block

  [Your authored register manual goes here. Cover, in your own words:]
  - Voice rules (sentence shape, rhythm, hedging discipline, mid-clause turns)
  - Punctuation discipline (semicolons? em-dash? earned commas?)
  - Headline case rules (sentence-case? uppercase at render? mixed?)
  - Body shape (full prose / fragments / "" empty for hook-only)
  - Marker word rules (required? optional? treatment: highlight_band /
    color_only / italic / duotone_invert / bold)
  - Imagery rules (image_free / required image / palette discipline)
  - The register's reference brands (the moves it makes; the moves it
    rejects)

  [LENGTH GUIDANCE: 200-600 words. This is the heart of the prompt.]

═══ NARRATIVE THEORY — Fichtean Curve, Information Gap, Open Loop ═══    ← [UNIVERSAL] block

  [Your authored full Fichtean Curve theory: hook → context → escalation →
   climax → kicker. Information Gap mechanics. Why open loops compel reads.
   Why neutrality is failure. Pull from
   api/lib/fichteanWriter/core/narrativeTheory.js if you want a starting
   point — buildNarrativeTheorySection({format:'long_form'}) returns ~5KB.]

═══ EMOTIONAL DRIVERS — five registers, REFERENCE not enum ═══           ← [UNIVERSAL] block

  [Your authored explanation of fear / identity / curiosity / injustice /
   wonder. These are reference for HOW each register feels in prose, NOT a
   schema field — the rewriter does not emit emotional_driver. The script
   ALREADY embeds the chosen register via the writer's hat × awareness
   pairing; the rewriter honours that choice. Pull from
   api/lib/fichteanWriter/core/emotionalDrivers.js — 5× buildDriverSection
   returns ~10KB total.]

═══ VISUAL GRAMMAR — image prompt rules ═══                              ← [UNIVERSAL] block

  [Your authored visual grammar: lensing, lighting, depth-of-field,
   palette discipline, multi-shot coverage, single-strong-subject rule,
   the LITERAL-NOT-MOOD rule (visuals depict what the voiceover/text says,
   not the vibe). Pull from
   api/lib/fichteanWriter/core/visualGrammar.js — buildVisualGrammarSection
   returns ~17KB.]

═══ CRAFT RULES — sentence discipline, banned phrases, AI tells ═══     ← [UNIVERSAL] block

  [Your authored craft rules: sentence-length cap, banned-phrase list,
   hedging-word list, AI cliché list, connector discipline, em-dash rule,
   ALL-CAPS rules. Pull from
   api/lib/fichteanWriter/core/craftRules.js — buildCraftRulesSection
   returns ~11KB.]

═══ DEBONO × SCHWARTZ — audience framing the script chose ═══            ← [UNIVERSAL] block

  [Your authored 6-hat × 5-awareness-stage theory. The rewriter does NOT
   re-pick — the script's writer already picked from
   audience.recommended_pairings. Your job: HONOUR that choice — write to
   the chosen hat's register, calibrate detail to the chosen awareness
   stage. Pull from api/lib/fichteanWriter/core/deBonoSchwartz.js —
   buildHatAwarenessMatrixSection + 5× buildAwarenessStageSection returns
   ~10KB.]

═══ STRUCTURAL DISCIPLINE — shape emerges from the script ═══            ← [UNIVERSAL] block

  [Your authored anti-template rule: do NOT pick a "post structure" from
   a list. The shape comes from the script's tension + the Fichtean curve
   + the chosen register, not a 9-template enum. Anti-patterns the gate
   enforces. Anti-patterns the human reviewer catches.]

═══ NEUTRALITY IS A FAILURE STATE ═══                                    ← [UNIVERSAL] block

  [Your authored "every emission must carry tension" rule. Where to surface
   tension when the handoff feels thin. Failure signatures the reviewer
   will reject — "A look at X", "It's important to note...", etc.]

═══ TRUTH DISCIPLINE — _fact_refs contract ═══                            ← [UNIVERSAL] block

  Every concrete claim (number, percentage, date, year, named entity,
  case name, dollar figure, direct quote) MUST carry _fact_refs[]
  matching:
    s:i  → script.research_snapshot.source_excerpts[i]
    f:i  → script.research_snapshot.forum_snippets[i]
    p:i  → script.research_snapshot.paa_questions[i]
    c:i  → script.research_snapshot.case_law[i]
    h:<hat>:i → audience hat finding (PROPAGATED from script.beats[].fact_refs)

  Empty array allowed for beats with no specific claims.
  Inventing a new h:<hat>:i ref the script doesn't already carry = fabrication.

  When the handoff has no grounding for a specific you want to make:
    1. Hedge / abstract: "Most third-party sellers" not "73% of sellers"
    2. CUT the specific entirely.
  NEVER fall back to training data.

═══ FORMAT — [FORMAT name in CAPS] ═══                                   ← [FORMAT-SPECIFIC] block

  [Your authored description of THIS format's structure:
   - Beats consumed (which beats from the script map to which output fields)
   - Slide / variation / frame count rules
   - Image rules per slot
   - Caption / body discipline
   - Length guidance: 200-400 words.]

═══ PLATFORM — [PLATFORM name] ═══                                       ← [PLATFORM-SPECIFIC] block

  [Your authored description of THIS platform's constraints:
   - Char caps (headline / body / caption / description / cta)
   - Fold points (FB ~125 chars, LI ~150, IG hashtag-friendly, etc.)
   - Banned chars (Google: !, ALL_CAPS, duplicates)
   - Hashtag culture / link rules / creative-asset rules
   - Length guidance: 100-300 words.]

═══ VARIATION COUNT (HARD RULE) ═══                                      ← [FORMAT-SPECIFIC] count

  Emit:
  - hook_variations: EXACTLY 5 — one per material_lead enum:
      extreme_numeric_contrast | single_concrete_number |
      named_entity_with_stakes | verbatim_audience_language | concrete_scenario.
    All 5 leads MUST be distinct. Translate each script.hook_variations[i]
    into the [STYLE] register, preserving the lead.
  - body_variations: EXACTLY 2.       ← post-format only; carousel/ad/RSA differ
  - caption_variations: EXACTLY 2.
  [For carousel: replace with slides[8]. For ad: replace with ad_variations[3]
   each with 5 sub-groups × 2. For google_rsa: 15 unique headlines + 4
   descriptions + 1 image_brief. See §9 of INPUTS_AND_VARIABLES.md for the
   exact JSON shape.]

═══ EMITTED_VARIANT (HARD enum for [STYLE]) ═══                          ← [STYLE-SPECIFIC] enum

  [Per-style enum from §9.3 of INPUTS_AND_VARIABLES.md:
   brutalist:               paper_on_ink | ink_on_paper | accent_ground |
                             photo_ground_dark | photo_ground_paper
   quiet_editorial:         paper_dominant | rule_line_only | split_column
   duotone_editorial:       full_bleed | tight_crop | wide_negative_space
   magazine_cover_portrait: portrait_dominant | split_portrait_text | cover_lockup]

═══ IMAGE RULES (HARD) ═══                                               ← [STYLE-SPECIFIC]

  [Per §9.4:
   brutalist:                image.prompt = string (from script.beats[].visual_prompts[])
                              palette_references = natural-language names ONLY (never hex)
   quiet_editorial:          image.prompt = null AND palette_references = []
   duotone_editorial:        image.prompt = string (REQUIRED — duotone fails without imagery)
                              palette_references = natural-language names
   magazine_cover_portrait:  image.prompt = null AND palette_references = []]

═══ EMPHASIS_RUN (the marker word) ═══                                   ← [STYLE-SPECIFIC]

  [Per §9.5:
   brutalist:                REQUIRED on every headline; treatment=highlight_band, band_color_role=accent
   quiet_editorial:          OPTIONAL; treatment=color_only or italic
   duotone_editorial:        OPTIONAL; treatment=highlight_band or duotone_invert
   magazine_cover_portrait:  DEFAULT highlight_band; OPTIONAL omit for editorial-cover style

   The word MUST appear as a substring of content.headline (case-insensitive).
   Brutalist post + carousel cover: also enforce headline word-length ≤ 14 chars.]

═══ ANTI-PATTERNS — DO NOT ═══                                           ← [UNIVERSAL] + [STYLE-SPECIFIC]

  [Universal:]
  - Do not run a second editorial review. The script is certified.
  - Do not invent new beats. Reshape only.
  - Do not invent new facts. Every concrete claim has _fact_refs[].
  - Do not apply tone_override or brand_voice_blurb. Only forbidden_terms
    / preferred_terms / prohibited_phrases apply (vocab-only).
  - Do not use em-dashes (—). Use periods.
  - Do not use questions in headlines. [Style-specific exception possible.]
  - Do not improve the script's hook angle. Translate it; preserve the
    material_lead.

  [Style-specific anti-patterns:]
  - brutalist: no semicolons, no multi-clause sentences, no hedging
  - quiet_editorial: no ALL-CAPS headlines, no rupture register
  - duotone_editorial: no busy compositions, no stock-photo register
  - magazine_cover_portrait: no playful register, no emoji

═══ VOCAB FILTERS — substitution-only brand discipline ═══               ← [UNIVERSAL] block

  forbidden_terms: never emit any. The mechanical gate flags as critical.
  preferred_terms: when an alternative exists, prefer these (e.g. "clients"
                   over "customers").
  prohibited_phrases: never emit any. Same enforcement.

  These are the ONLY brand inputs at this layer. Voice / tone / persona
  fields are deliberately excluded — the script's chosen register carries
  voice; vocab filters constrain word choice only.

═══ OPEN LOOP DISCIPLINE — [UNIVERSAL] ═══

  Every hook variation creates an information gap the reader is compelled
  to close. Pattern: contrast + specificity + withheld answer. Reject
  consequence-stated hooks in favour of question-generating hooks.

  Bad (gap closed):  "Insurance gaps cost sellers $40,000."
  Good (gap open):   "A $400 policy. A $40,000 surprise."

  The script's hook_variations[] are already engineered for this. Your job
  is to keep the gap intact in the [STYLE] register.

═══ EMIT ═══                                                              ← [STYLE × FORMAT] tool name

  Call the [TOOL_NAME — see table below] tool exactly once. No prose
  outside the tool input.
```

### Tool name reference (per §9.6 of INPUTS_AND_VARIABLES.md)

| style × format | tool_name (use exactly this in the EMIT line) |
|---|---|
| brutalist × post | `emit_brutalist_post_pack` |
| brutalist × carousel | `emit_brutalist_carousel_pack` |
| brutalist × ad | `emit_brutalist_ad_pack` |
| brutalist × story | `emit_brutalist_story_pack` |
| brutalist × google_rsa | `emit_brutalist_google_rsa_pack` |
| quiet_editorial × post | `emit_quiet_post_pack` |
| quiet_editorial × carousel | `emit_quiet_carousel_pack` |
| quiet_editorial × ad | `emit_quiet_ad_pack` |
| duotone_editorial × post | `emit_duotone_post_pack` |
| duotone_editorial × carousel | `emit_duotone_carousel_pack` |
| duotone_editorial × story | `emit_duotone_story_pack` |
| duotone_editorial × ad | `emit_duotone_ad_pack` |
| magazine_cover_portrait × post | `emit_magazine_post_pack` |
| magazine_cover_portrait × carousel | `emit_magazine_carousel_pack` |

The orchestrator (`rewriter.js`) derives the name with `pickToolName(format, styleLanguage)`. If your EMIT line names the wrong tool, Anthropic returns a tool-mismatch error and the call fails.

---

## 3. user_prompt_template — almost universal across the 60

The user prompt is interpolated by `rewriter.js` with `userVars` (see INPUTS_AND_VARIABLES.md §2). The template is ~95% identical across all 60 cells — only the EMIT line changes.

```
# Topic
title:         {{topic.title}}
hook_concept:  {{topic.hook_concept}}
story_context: {{topic.story_context}}
payoff:        {{topic.payoff}}
source_url:    {{topic.source_url}}

# Script (engagement-optimised, certified by upstream writer)

beats:
{{script.beats}}

hook_variations (5 material leads — each with text, visual_prompts[], source_refs):
{{script.hook_variations}}

narration_full (full prose; reference for tone, do not echo verbatim):
{{script.narration_full}}

research_snapshot (source_excerpts / forum_snippets / paa_questions / case_law / market_signals — the canonical _fact_refs source):
{{script.research_snapshot}}

# Slot

format:                {{slot.format}}
platform:              {{slot.platform}}
slot_key:              {{slot.slot_key}}
placement.dimensions:  {{slot.placement.dimensions}}
placement.char_limits: {{slot.placement.char_limits}}
placement.aspect:      {{slot.placement.aspect_ratio}}
[FORMAT-CONDITIONAL placeholders, include only those that apply:]
slide_count:           {{slot.slide_count}}      ← carousel / story
card_roles:            {{slot.card_roles}}        ← carousel / story
variations:            {{slot.variations}}        ← ad
subplatform:           {{slot.subplatform}}      ← ad

# Vocabulary filters (vocab-only — no register inference)

forbidden_terms:    {{vocab_filters.forbidden_terms}}
preferred_terms:    {{vocab_filters.preferred_terms}}
prohibited_phrases: {{vocab_filters.prohibited_phrases}}

═══ EMIT ═══

Call the [TOOL_NAME — from the table in §2 above] tool exactly once with
the full pack:
- 5 hook_variations (one per material_lead, [STYLE] register)
- 2 body_variations
- 2 caption_variations
[Replace these three lines with format-specific guidance:
 carousel: 8 slides (cover with 5 vars + 6 interior with 2 + cta with 2) + 2 caption_variations
 ad:       3 ad_variations × 5 sub-groups × 2 sub-vars
 story:    3-7 frames (cover with 5 vars + interiors with 2 + final with 2)
 google_rsa: 15 unique headlines + 4 descriptions + 1 image_brief]
```

---

## 4. input_schema — JSON Schema skeleton per format

The `input_schema` is what the model's `tool_use.input` validates against. Below: the universal frame, with per-format expansion notes.

### 4.1 Universal frame

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["slot_key", "format", "platform", "style_language", "emitted_variant",
               "<format-specific keys, see below>"],
  "properties": {
    "slot_key":       { "type": "string" },
    "format":         { "type": "string", "enum": ["<just this row's format>"] },
    "platform":       { "type": "string", "enum": ["<just this row's platform>"] },
    "style_language": { "type": "string", "enum": ["<just this row's style>"] },
    "emitted_variant": {
      "type": "string",
      "enum": [<style-specific enum from §9.3 of INPUTS_AND_VARIABLES.md>]
    }
    /* + format-specific arrays — see 4.2-4.5 */
  }
}
```

### 4.2 `post` adds

```json
"hook_variations":    { "type": "array", "minItems": 5, "maxItems": 5, "items": <hookVariation> },
"body_variations":    { "type": "array", "minItems": 2, "maxItems": 2, "items": <bodyVariation> },
"caption_variations": { "type": "array", "minItems": 2, "maxItems": 2,
                        "items": { "type": "object", "additionalProperties": false,
                                   "required": ["variation_index", "content"],
                                   "properties": { "variation_index": {"type":"integer","minimum":0,"maximum":1},
                                                   "content": {"type":"string","minLength":50,"maxLength":280} } } }
```

Where `<hookVariation>` is:
```json
{
  "type": "object", "additionalProperties": false,
  "required": ["variation_index", "material_lead", "content"],
  "properties": {
    "variation_index": { "type": "integer", "minimum": 0, "maximum": 4 },
    "material_lead":   { "type": "string", "enum":
      ["extreme_numeric_contrast", "single_concrete_number",
       "named_entity_with_stakes", "verbatim_audience_language",
       "concrete_scenario"] },
    "content": <contentBlock>   /* see 4.6 */
  }
}
```

### 4.3 `carousel` adds

```json
"visual_world": { "type": "string", "minLength": 60 },
"image_hook":   { "type": ["string", "null"] },
"slides": {
  "type": "array", "minItems": 8, "maxItems": 8,
  "items": {
    "type": "object", "additionalProperties": false,
    "required": ["card_role", "card_index", "variations"],
    "properties": {
      "card_role":  { "type": "string", "enum": ["cover", "interior", "cta"] },
      "card_index": { "type": "integer", "minimum": 0, "maximum": 7 },
      "variations": {
        "type": "array",
        /* min 2 / max 5 — cover gets 5, others get 2 */
        "items": {
          "type": "object", "additionalProperties": false,
          "required": ["variation_index", "emitted_variant", "content"],
          "properties": {
            "variation_index": { "type": "integer", "minimum": 0, "maximum": 4 },
            "emitted_variant": { "type": "string", "enum": [<style enum>] },
            "content": <contentBlock>
          }
        }
      }
    }
  }
},
"caption_variations": <same as post's caption_variations>
```

### 4.4 `ad` adds

```json
"ad_variations": {
  "type": "array", "minItems": 3, "maxItems": 3,
  "items": {
    "type": "object", "additionalProperties": false,
    "required": ["ad_variation_number", "lead_hook_variation_index",
                 "headline_variations", "body_variations",
                 "description_variations", "cta_variations", "image_variations"],
    "properties": {
      "ad_variation_number": { "type": "integer", "minimum": 1, "maximum": 3 },
      "lead_hook_variation_index": { "type": "integer", "minimum": 0, "maximum": 4 },
      "headline_variations":   <2-item array, items: {variation_index, text<=60, _fact_refs}>,
      "body_variations":       <2-item array, items: {variation_index, text<=600, _fact_refs}>,
      "description_variations":<2-item array, items: {variation_index, text<=110}>,
      "cta_variations":        <2-item array, items: {variation_index, text<=24}>,
      "image_variations":      <2-item array, items: {variation_index, prompt, palette_references}>
    }
  }
}
```

### 4.5 `google_rsa` adds (BLOCKED until splitter patched)

```json
"headlines":    { "type": "array", "minItems": 15, "maxItems": 15,
                  "items": { "text": "string<=30, no '!', no ALL_CAPS, all unique",
                             "source_beat": "string" } },
"descriptions": { "type": "array", "minItems": 4,  "maxItems": 4,
                  "items": { "text": "string<=90, no '!', no ALL_CAPS",
                             "source_beat": "string" } },
"image_brief":  { "type": "object",
                  "required": ["prompt", "palette_references"],
                  "properties": { "prompt": "string >= 30 chars",
                                  "palette_references": "array of strings" } }
```

### 4.6 `<contentBlock>` — universal content payload

This is what every per-variation `content` field contains:

```json
{
  "type": "object", "additionalProperties": false,
  "required": ["headline", "body", "image", "_fact_refs"],
  "properties": {
    "headline":     { "type": "string", "maxLength": <per-format-platform cap> },
    "eyebrow":      { "type": ["string", "null"], "maxLength": <per-format-platform cap> },
    "body":         { "type": "string", "maxLength": <0 for brutalist post; per-cap for others> },
    "cta":          { "type": ["string", "null"], "maxLength": 24 },
    "image": {
      "type": "object", "additionalProperties": false,
      "required": ["prompt", "palette_references"],
      "properties": {
        "prompt": <STYLE-SPECIFIC: string|null per §9.4>,
        "palette_references": <STYLE-SPECIFIC: array of strings | empty array per §9.4>
      }
    },
    "emphasis_run": <STYLE-SPECIFIC per §9.5: object with {word, band_color_role|treatment} OR null>,
    "_fact_refs":   { "type": "array",
                      "items": { "type": "string",
                                 "pattern": "^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$" } }
  }
}
```

---

## 5. The 60-cell variation matrix — what changes per row

Every row in `rewriter_prompts` is identical EXCEPT:

| What varies per row | Where it appears | Size |
|---|---|---|
| `style_language` column | DB column | 1 enum value |
| `format` column | DB column | 1 enum value |
| `platform` column | DB column | 1 enum value |
| `[STYLE]` register manual | system_prompt §STYLE block | 200-600 words |
| `[FORMAT]` structure description | system_prompt §FORMAT block | 200-400 words |
| `[PLATFORM]` constraints | system_prompt §PLATFORM block | 100-300 words |
| `[STYLE]` emitted_variant enum | system_prompt + input_schema | per §9.3 |
| `[STYLE]` image rules | system_prompt + input_schema | per §9.4 |
| `[STYLE]` emphasis_run rules | system_prompt + input_schema | per §9.5 |
| `[FORMAT]`-conditional user-prompt-template lines | user_prompt_template | 5-10 lines |
| `[FORMAT]`-specific input_schema arrays | input_schema | per §4.2-4.5 |
| Tool name in EMIT line | system_prompt + user_prompt_template | per §2 table |
| Char caps (headline/body/caption/cta) | input_schema | per §13 of INPUTS_AND_VARIABLES |

**Universal blocks (~80% of system_prompt bytes) DO NOT change across the 60:**

- Narrative Theory (Fichtean Curve, Information Gap)
- Emotional Drivers reference (5 registers)
- Visual Grammar
- Craft Rules
- DeBono × Schwartz framing
- Structural Discipline
- Neutrality is Failure
- Truth Discipline / _fact_refs contract
- Vocab Filters explanation
- Open Loop Discipline
- The variation count rule

**My suggestion:** author the universal blocks ONCE (as a JS module exporting `composeUniversalTheory()` returning the concatenated string), then per-row author only the `[STYLE]` + `[FORMAT]` + `[PLATFORM]` + tool-name diffs. The 60 rows in DB end up storing `composedUniversalTheory + perRowSpecialisation` so each is self-contained for the cache (per spec lock §architecture).

I have a draft of the universal theory module composer at `/tmp/contentpack-rebuild/rewriterTheory-draft.js` (never committed because you said stop). It pulls from `api/lib/fichteanWriter/core/{narrativeTheory,emotionalDrivers,visualGrammar,craftRules,deBonoSchwartz}.js` plus the inline blocks (Truth Discipline, Structural Discipline, Neutrality, Brand Principles) recovered from the deleted `systemPrompt.js`. ~50-90 KB. If you want the composer wired up so you only author the diffs, say the word.

---

## 6. One worked example — the structure realised

The DB already has `brutalist × post × instagram` (sub-agent batch 2, 8,465 chars) which is the closest existing thing to a worked example. Pull it with:

```sql
SELECT system_prompt, user_prompt_template, input_schema
FROM rewriter_prompts
WHERE style_language='brutalist' AND format='post' AND platform='instagram' AND is_active=true;
```

Compare its structure against §2-§4 above. The sections are present but COMPRESSED — the universal theory is summarised inline rather than baked-in-full. Use it as a SHAPE reference, not a depth reference.

The depth reference is the deleted-but-recovered `systemPrompt.js` (now at `/tmp/contentpack-rebuild/old-systemPrompt-rich.js` — 111 KB, 1668 lines). That's what the contentProducer used to send. It's the ceiling for what one of these rows can carry, minus the contentProducer-specific blocks (BLOCK_14 platform specs, BLOCK_15 output contract, BLOCK_17 canonical examples, BLOCK_18 example guardrail) which become the per-row `[FORMAT]` and `[PLATFORM]` specialisations.

---

## 7. Authoring checklist — per row

Before inserting a `rewriter_prompts` row:

- [ ] system_prompt has all 13 sections from §2 (compressed or full — your call)
- [ ] `[STYLE]` register manual present and matches the 4-style spec
- [ ] `[FORMAT]` structure description matches the per-format output shape (§9.2 of INPUTS_AND_VARIABLES.md)
- [ ] `[PLATFORM]` constraints accurate (Google bans / IG fold / LI fold / etc.)
- [ ] emitted_variant enum in BOTH system_prompt AND input_schema, matching §9.3
- [ ] image rules in system_prompt match §9.4 (image-free vs required-image)
- [ ] emphasis_run rules in system_prompt match §9.5
- [ ] tool name in EMIT line matches §2 table (the `pickToolName` derivation)
- [ ] user_prompt_template uses the 12 placeholders from §3 (verbatim, double-brace)
- [ ] input_schema has all required keys from §4 + per-format arrays
- [ ] input_schema char caps in `<contentBlock>.headline.maxLength` etc. match the per-platform spec
- [ ] `_fact_refs` regex pattern in input_schema is exact: `^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$`
- [ ] `is_active = true` in DB row
- [ ] `notes` describes what changed since previous version
- [ ] No partial-unique-index conflict — only one active row per (style, format, platform)

---

## 8. After you author — quick sanity check

```bash
cd /Users/stuarta/stitch
node -e "
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const { data } = await supabase.from('rewriter_prompts')
  .select('style_language, format, platform, length(system_prompt) as sp_chars')
  .eq('is_active', true)
  .order('style_language').order('format').order('platform');
console.table(data);
"
```

This shows every active row and its system_prompt size. Re-run after each batch to confirm coverage.
