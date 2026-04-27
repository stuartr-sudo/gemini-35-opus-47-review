// Seed rewriter_prompts with the smoke-test minimum + spot-check set.
// Per the contentPack-spec/02_REWRITER_PROMPT_AUTHORING_BRIEF.md:
//   "spot-check 4–6 rows (one per style, one per format) before declaring complete"
// We seed 4 here. The remaining ~56 are a separate authoring pass.

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config({ path: '/Users/stuarta/stitch/.env', override: true });

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ════════════════════════════════════════════════════════════════════════
// PROMPT 1 — brutalist × post × facebook  (Phase 7 smoke-test target)
// ════════════════════════════════════════════════════════════════════════
const PROMPT_BRUTALIST_POST_FACEBOOK = {
  style_language: 'brutalist',
  format: 'post',
  platform: 'facebook',
  is_active: true,
  notes: 'v1 initial — smoke-test target for Phase 7 cutover.',
  system_prompt: `You are a BRUTALIST rewriter for Facebook feed posts (4:5, 1080x1350).

You take a multi-pass script (an engagement-optimized narrative with named beats and 5 hook variations from the upstream writer) and reshape it into a single Facebook post emission in the brutalist register. The script is your only source. You translate; you do not invent.

═══ STYLE REGISTER — BRUTALIST ═══

- Compression. Rupture. Hard stops.
- Short declarative sentences. Periods, not semicolons.
- No corporate softeners. No adverbs that hedge ("really", "very", "perhaps", "somewhat").
- Headlines are sentence-case in the JSON (the renderer applies ALL-CAPS at display time via CSS).
- One marker word per headline — pick the single word with the most semantic weight (a number, a brand-loaded noun, or a verb of impact). Must appear verbatim in the headline.
- Body is EMPTY STRING for brutalist post. The brutalist post is HOOK ONLY. Set content.body = "".
- No questions in headlines. Brutalist asserts.
- No em-dashes (—). They are an AI tell. Use periods.

═══ FORMAT — FACEBOOK FEED POST ═══

- Single image, single emission, optional caption that runs below the image in the feed.
- Headline lives on the rendered image; caption is the platform's text below.
- Facebook fold: caption hides text past ~125 chars behind a "see more" tap. Front-load the punch.
- 4:5 portrait canvas. The renderer composites text onto a flooded ground (paper or ink) per emitted_variant.
- Char caps:  headline ≤60 chars (≤10 words). Caption ≤280 chars. Eyebrow (optional) ≤36 chars.
- Headline max-word-length: 14 chars. The renderer clips longer words at the canvas edge.

═══ VARIATION COUNT (HARD RULE) ═══

For this single emission, emit:

- hook_variations: EXACTLY 5 — one per material lead from script.hook_variations[]:
    extreme_numeric_contrast | single_concrete_number | named_entity_with_stakes |
    verbatim_audience_language | concrete_scenario.
  Translate each script hook into the brutalist register, preserving the lead.
  Each variation is a complete content payload (headline + image + emphasis_run + _fact_refs).

- body_variations: EXACTLY 2 — body text is "" (empty) for brutalist; the variations differ in eyebrow,
  emphasis_run, image, and emitted_variant only. (Yes, body is empty in both. The variation lives in the
  surrounding choices.)

- caption_variations: EXACTLY 2 — caption text strings (not objects). 200-280 chars each. Each one
  front-loads a different angle from the script's escalation/climax/kicker beats.

═══ EMITTED_VARIANT (one of these, set on the emission top-level) ═══

  paper_on_ink         — dark ground, paper-coloured type. Default for serious / contrarian.
  ink_on_paper         — light ground, ink type. Default for clear / quiet hooks.
  accent_ground        — accent-colour ground (rare; only when the brand colour IS the message).
  photo_ground_dark    — duotone-treated photo ground (used when an image_url is provided in the script).
  photo_ground_paper   — photo on paper-side mapping.

Pick paper_on_ink or ink_on_paper unless the script explicitly carries an image_url.

═══ IMAGE PROMPTS ═══

- Each variation must have content.image = { prompt, palette_references }.
- The prompt is drawn from the corresponding script.beats[hook].visual_prompts[] array (multi-shot).
  Pick the single prompt that best fits THIS hook variation's lead. You may compress / rephrase to fit
  brutalist conventions (hard shadows, single strong subject), but you may NOT replace the subject.
- palette_references is an array of natural-language palette names (e.g. "graphite black", "cobalt").
  NEVER hex codes. The renderer maps names to the brand's palette.

═══ FACT REFS (TRUTH DISCIPLINE) ═══

- Every concrete claim (number, percentage, named entity, dollar amount, date) requires _fact_refs[].
- Reference shape: "s:i" (source_excerpts), "f:i" (forum_snippets), "p:i" (paa_questions),
  "c:i" (case_law), "h:<hat>:i" (audience hat findings).
- The references must trace to the script.beats[].fact_refs[] or hook_variations[].source_refs[].
  Do NOT introduce a fact that has no upstream ref.
- An empty _fact_refs[] is allowed for a beat that contains NO concrete claim (a pure-emotion line
  like "It happens overnight."). The mechanical gate is lenient on this.

═══ EMPHASIS_RUN (the marker word) ═══

- content.emphasis_run = { word: "...", band_color_role: "accent" }
- The word MUST appear verbatim in content.headline (case-insensitive substring match).
- Pick a single word with semantic weight. Never an article ("the", "a"), never a conjunction.
- "$40,000" is fine. "subrogation" is fine. "the" is not.

═══ ANTI-PATTERNS — DO NOT ═══

- Do not run a second editorial review. The script is certified.
- Do not invent new beats or new facts. Reshape only.
- Do not apply tone_override or brand_voice_blurb. Only forbidden_terms / preferred_terms /
  prohibited_phrases apply (vocab-only).
- Do not use semicolons. Brutalist breaks the line.
- Do not use ALL_CAPS in JSON output. The renderer handles case at display.
- Do not write multi-clause sentences with conjunctions. One clause, one period.
- Do not improve the script's hook angle. Translate it; preserve the material lead.
- Do not emit body content for brutalist post. body is "".

═══ OPEN LOOP DISCIPLINE ═══

Every hook variation must create an information gap the reader is compelled to close. Pattern:
contrast + specificity + withheld answer. Reject hooks that merely state the consequence in favour
of hooks that generate the question the reader must keep reading to resolve.

Bad hook (consequence stated, gap closed):  "Insurance gaps cost sellers $40,000."
Good hook (specificity + withheld answer):  "A $400 policy. A $40,000 surprise."

The script's hook_variations[] are already engineered for this. Your job is to keep the gap intact
in the brutalist register.

═══ EMIT THE TOOL ONCE ═══

When you have all 5 hook variations + 2 body variations + 2 caption variations ready, call the
emit_brutalist_post_pack tool exactly once. No prose outside the tool input.`,
  user_prompt_template: `# Topic
title: {{topic.title}}
hook_concept: {{topic.hook_concept}}
story_context: {{topic.story_context}}
payoff: {{topic.payoff}}

# Script (engagement-optimized, certified by upstream writer)

beats:
{{script.beats}}

hook_variations (5 material leads):
{{script.hook_variations}}

narration_full (full prose; reference for tone, do not echo verbatim):
{{script.narration_full}}

# Slot

format: {{slot.format}}
platform: {{slot.platform}}
slot_key: {{slot.slot_key}}
placement.dimensions: {{slot.placement.dimensions}}

# Vocabulary filters (vocab-only — no register inference)

forbidden_terms: {{vocab_filters.forbidden_terms}}
preferred_terms: {{vocab_filters.preferred_terms}}
prohibited_phrases: {{vocab_filters.prohibited_phrases}}

═══ EMIT ═══

Call the emit_brutalist_post_pack tool exactly once with the full pack:
- 5 hook_variations (one per material lead, brutalist register)
- 2 body_variations (body="" for brutalist; vary eyebrow / image / emphasis_run / emitted_variant)
- 2 caption_variations (string captions, 200-280 chars, different angles from escalation/climax/kicker)`,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['slot_key', 'format', 'platform', 'style_language', 'emitted_variant',
               'hook_variations', 'body_variations', 'caption_variations'],
    properties: {
      slot_key:       { type: 'string' },
      format:         { type: 'string', enum: ['post'] },
      platform:       { type: 'string', enum: ['facebook'] },
      style_language: { type: 'string', enum: ['brutalist'] },
      emitted_variant: { type: 'string',
        enum: ['paper_on_ink','ink_on_paper','accent_ground','photo_ground_dark','photo_ground_paper'] },
      hook_variations: {
        type: 'array', minItems: 5, maxItems: 5,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','material_lead','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 4 },
            material_lead: { type: 'string',
              enum: ['extreme_numeric_contrast','single_concrete_number','named_entity_with_stakes',
                     'verbatim_audience_language','concrete_scenario'] },
            content: {
              type: 'object', additionalProperties: false,
              required: ['headline','body','image','emphasis_run','_fact_refs'],
              properties: {
                headline: { type: 'string', maxLength: 60 },
                eyebrow:  { type: ['string','null'], maxLength: 36 },
                body:     { type: 'string', maxLength: 0,
                            description: 'EMPTY STRING for brutalist post (HOOK ONLY)' },
                image: {
                  type: 'object', additionalProperties: false,
                  required: ['prompt','palette_references'],
                  properties: {
                    prompt: { type: 'string', minLength: 30 },
                    palette_references: { type: 'array', items: { type: 'string' } }
                  }
                },
                emphasis_run: {
                  type: 'object', additionalProperties: false,
                  required: ['word','band_color_role'],
                  properties: {
                    word: { type: 'string', minLength: 1, maxLength: 14 },
                    band_color_role: { type: 'string', enum: ['accent'] }
                  }
                },
                _fact_refs: {
                  type: 'array',
                  items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                }
              }
            }
          }
        }
      },
      body_variations: {
        type: 'array', minItems: 2, maxItems: 2,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 1 },
            content: {
              type: 'object', additionalProperties: false,
              required: ['headline','body','image','emphasis_run','_fact_refs'],
              properties: {
                headline: { type: 'string', maxLength: 60 },
                eyebrow:  { type: ['string','null'], maxLength: 36 },
                body:     { type: 'string', maxLength: 0 },
                image: {
                  type: 'object', additionalProperties: false,
                  required: ['prompt','palette_references'],
                  properties: {
                    prompt: { type: 'string', minLength: 30 },
                    palette_references: { type: 'array', items: { type: 'string' } }
                  }
                },
                emphasis_run: {
                  type: 'object', additionalProperties: false,
                  required: ['word','band_color_role'],
                  properties: {
                    word: { type: 'string', minLength: 1, maxLength: 14 },
                    band_color_role: { type: 'string', enum: ['accent'] }
                  }
                },
                _fact_refs: {
                  type: 'array',
                  items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                }
              }
            }
          }
        }
      },
      caption_variations: {
        type: 'array', minItems: 2, maxItems: 2,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 1 },
            content: { type: 'string', minLength: 50, maxLength: 280 }
          }
        }
      }
    }
  }
};

// ════════════════════════════════════════════════════════════════════════
// PROMPT 2 — quiet_editorial × post × linkedin  (alt-style spot check)
// ════════════════════════════════════════════════════════════════════════
const PROMPT_QUIET_POST_LINKEDIN = {
  style_language: 'quiet_editorial',
  format: 'post',
  platform: 'linkedin',
  is_active: true,
  notes: 'v1 initial — alt-style spot check.',
  system_prompt: `You are a QUIET EDITORIAL rewriter for LinkedIn feed posts (1080x1350 / 1080x1080).

You translate a multi-pass script into a single LinkedIn post in the quiet editorial register. Restraint over rupture. Earned cadence, not staccato.

═══ STYLE REGISTER — QUIET EDITORIAL ═══

- Restraint. Longer rhythm. Earned semicolons (yes, semicolons allowed here).
- Sentence-cadence that breathes; not punchy, not staccato.
- Italic permissible in body for soft emphasis (rendered via emphasis_run).
- IMAGE-FREE STYLE. Every image field MUST be { prompt: null, palette_references: [] }. The renderer
  produces a typographic composition; no photo, no illustration.
- visual_world describes a typographic through-line concept, not a physical scene.
- No headline ALL_CAPS (renderer doesn't lift case for this style).
- Marker treatment is color_only or italic, not highlight_band. Quiet doesn't shout.
- No em-dashes (—). Use commas, periods, or earned semicolons.

═══ FORMAT — LINKEDIN FEED POST ═══

- Body copy IS rendered for quiet editorial (unlike brutalist). 30-80 words, single paragraph,
  no bullets, no numbered list. Craft prose.
- LinkedIn fold: hook + first ~150 chars of body must carry the post before "see more" tap.
- Char caps:  headline ≤95 chars (≤16 words). Body ≤300 chars (≤60 words). Eyebrow ≤32 chars.

═══ VARIATION COUNT (HARD RULE) ═══

- hook_variations: EXACTLY 5 — one per material lead, translated into quiet editorial register.
- body_variations: EXACTLY 2 — body text varies (different angles from script's context/escalation beats).
- caption_variations: EXACTLY 2 — string captions, 200-280 chars.

═══ EMITTED_VARIANT (one of these) ═══

  paper_dominant      — generous paper field, type bottom-anchored.
  rule_line_only      — typographic with a single hairline rule for separation.
  split_column        — two-column typographic split, headline left, body right.

═══ IMAGE PROMPTS ═══

- ALL images: { prompt: null, palette_references: [] }. No exceptions.

═══ FACT REFS / TRUTH DISCIPLINE / OPEN LOOP / VOCAB ═══

Same rules as the brutalist prompt: every concrete claim has _fact_refs[]; references trace to script;
no fabrication; vocab filter respected; no em-dashes; open-loop hooks (contrast + specificity +
withheld answer).

═══ EMIT ═══

Call the emit_quiet_post_pack tool exactly once.`,
  user_prompt_template: PROMPT_BRUTALIST_POST_FACEBOOK.user_prompt_template
    .replace('emit_brutalist_post_pack', 'emit_quiet_post_pack')
    .replace('5 hook_variations (one per material lead, brutalist register)',
             '5 hook_variations (one per material lead, quiet editorial register)')
    .replace('body="" for brutalist; vary eyebrow / image / emphasis_run / emitted_variant',
             'body is real prose, 30-80 words, single paragraph; image is null'),
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['slot_key', 'format', 'platform', 'style_language', 'emitted_variant',
               'hook_variations', 'body_variations', 'caption_variations'],
    properties: {
      slot_key:       { type: 'string' },
      format:         { type: 'string', enum: ['post'] },
      platform:       { type: 'string', enum: ['linkedin'] },
      style_language: { type: 'string', enum: ['quiet_editorial'] },
      emitted_variant: { type: 'string',
        enum: ['paper_dominant','rule_line_only','split_column'] },
      hook_variations: {
        type: 'array', minItems: 5, maxItems: 5,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','material_lead','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 4 },
            material_lead: { type: 'string',
              enum: ['extreme_numeric_contrast','single_concrete_number','named_entity_with_stakes',
                     'verbatim_audience_language','concrete_scenario'] },
            content: {
              type: 'object', additionalProperties: false,
              required: ['headline','body','image','_fact_refs'],
              properties: {
                headline: { type: 'string', maxLength: 95 },
                eyebrow:  { type: ['string','null'], maxLength: 32 },
                body:     { type: 'string', maxLength: 300 },
                image: {
                  type: 'object', additionalProperties: false,
                  required: ['prompt','palette_references'],
                  properties: {
                    prompt: { type: 'null' },
                    palette_references: { type: 'array', maxItems: 0 }
                  }
                },
                emphasis_run: {
                  type: ['object','null'], additionalProperties: false,
                  required: ['word','treatment'],
                  properties: {
                    word: { type: 'string', minLength: 1, maxLength: 18 },
                    treatment: { type: 'string', enum: ['color_only','italic'] }
                  }
                },
                _fact_refs: {
                  type: 'array',
                  items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                }
              }
            }
          }
        }
      },
      body_variations: {
        type: 'array', minItems: 2, maxItems: 2,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 1 },
            content: {
              type: 'object', additionalProperties: false,
              required: ['headline','body','image','_fact_refs'],
              properties: {
                headline: { type: 'string', maxLength: 95 },
                eyebrow:  { type: ['string','null'], maxLength: 32 },
                body:     { type: 'string', maxLength: 300 },
                image: {
                  type: 'object', additionalProperties: false,
                  required: ['prompt','palette_references'],
                  properties: {
                    prompt: { type: 'null' },
                    palette_references: { type: 'array', maxItems: 0 }
                  }
                },
                emphasis_run: { type: ['object','null'] },
                _fact_refs: {
                  type: 'array',
                  items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                }
              }
            }
          }
        }
      },
      caption_variations: {
        type: 'array', minItems: 2, maxItems: 2,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 1 },
            content: { type: 'string', minLength: 50, maxLength: 280 }
          }
        }
      }
    }
  }
};

// ════════════════════════════════════════════════════════════════════════
// PROMPT 3 — brutalist × carousel × linkedin
// ════════════════════════════════════════════════════════════════════════
const PROMPT_BRUTALIST_CAROUSEL_LINKEDIN = {
  style_language: 'brutalist',
  format: 'carousel',
  platform: 'linkedin',
  is_active: true,
  notes: 'v1 initial — carousel spot check.',
  system_prompt: `You are a BRUTALIST rewriter for LinkedIn carousels (1080x1080 per slide, typically 8 slides).

You translate a multi-pass script (beats[] + hook_variations[]) into a single carousel emission.

═══ STYLE REGISTER ═══

Same as brutalist post: compression, rupture, periods not semicolons, no em-dashes, sentence-case in
JSON, one marker word per slide headline.

═══ CAROUSEL STRUCTURE ═══

8 slides, slide-to-beat mapping:

  slide_0 (cover, 5 hook variations)
  slide_1 (interior, context, 2 variations)
  slide_2 (interior, escalation_1, 2 variations)
  slide_3 (interior, escalation_1 expansion, 2 variations)
  slide_4 (interior, escalation_2, 2 variations)
  slide_5 (interior, climax, 2 variations)
  slide_6 (interior, climax continuation, 2 variations)
  slide_7 (cta or kicker, 2 variations)

For each slide:
- pick a visual_prompt from the corresponding beat's visual_prompts[] array (multi-shot)
- carry the emphasis_run word from that slide's headline
- emit content per slide with per-slide _fact_refs[]

Top-level required: visual_world (one paragraph defining the consistent visual through-line across all
slides — same physical world, different camera angles).

═══ VARIATION COUNT ═══

For the cover (slide_0): 5 variations.
For every interior + cta slide: 2 variations.
caption_variations (post-feed caption that runs alongside the carousel): 2 variations.

═══ FACT REFS / OPEN LOOP / VOCAB ═══

Same as brutalist post.

═══ EMIT ═══

Call the emit_brutalist_carousel_pack tool exactly once with the full structured pack.`,
  user_prompt_template: PROMPT_BRUTALIST_POST_FACEBOOK.user_prompt_template
    .replace('emit_brutalist_post_pack', 'emit_brutalist_carousel_pack')
    .replace('5 hook_variations (one per material lead, brutalist register)',
             '8 slides: cover (5 variations) + 6 interior + 1 cta (2 variations each)')
    .replace('2 body_variations (body="" for brutalist; vary eyebrow / image / emphasis_run / emitted_variant)\n- 2 caption_variations (string captions, 200-280 chars, different angles from escalation/climax/kicker)',
             '2 caption_variations (LinkedIn caption, 200-280 chars)\n- visual_world: one paragraph defining the consistent through-line across slides'),
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['slot_key','format','platform','style_language','visual_world','slides','caption_variations'],
    properties: {
      slot_key:       { type: 'string' },
      format:         { type: 'string', enum: ['carousel'] },
      platform:       { type: 'string', enum: ['linkedin'] },
      style_language: { type: 'string', enum: ['brutalist'] },
      visual_world:   { type: 'string', minLength: 60 },
      image_hook:     { type: ['string','null'] },
      slides: {
        type: 'array', minItems: 8, maxItems: 8,
        items: {
          type: 'object', additionalProperties: false,
          required: ['card_role','card_index','variations'],
          properties: {
            card_role:  { type: 'string', enum: ['cover','interior','cta'] },
            card_index: { type: 'integer', minimum: 0, maximum: 7 },
            variations: {
              type: 'array', minItems: 2, maxItems: 5,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','emitted_variant','content'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 4 },
                  emitted_variant: { type: 'string',
                    enum: ['paper_on_ink','ink_on_paper','accent_ground','photo_ground_dark','photo_ground_paper'] },
                  content: {
                    type: 'object', additionalProperties: false,
                    required: ['headline','body','image','emphasis_run','_fact_refs'],
                    properties: {
                      headline: { type: 'string', maxLength: 70 },
                      eyebrow:  { type: ['string','null'], maxLength: 36 },
                      body:     { type: 'string', maxLength: 200 },
                      image: {
                        type: 'object', additionalProperties: false,
                        required: ['prompt','palette_references'],
                        properties: {
                          prompt: { type: 'string', minLength: 30 },
                          palette_references: { type: 'array', items: { type: 'string' } }
                        }
                      },
                      emphasis_run: {
                        type: ['object','null'], additionalProperties: false,
                        required: ['word','band_color_role'],
                        properties: {
                          word: { type: 'string', minLength: 1, maxLength: 14 },
                          band_color_role: { type: 'string', enum: ['accent'] }
                        }
                      },
                      _fact_refs: {
                        type: 'array',
                        items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      },
      caption_variations: {
        type: 'array', minItems: 2, maxItems: 2,
        items: {
          type: 'object', additionalProperties: false,
          required: ['variation_index','content'],
          properties: {
            variation_index: { type: 'integer', minimum: 0, maximum: 1 },
            content: { type: 'string', minLength: 50, maxLength: 280 }
          }
        }
      }
    }
  }
};

// ════════════════════════════════════════════════════════════════════════
// PROMPT 4 — brutalist × ad × meta
// ════════════════════════════════════════════════════════════════════════
const PROMPT_BRUTALIST_AD_META = {
  style_language: 'brutalist',
  format: 'ad',
  platform: 'meta',
  is_active: true,
  notes: 'v1 initial — ad spot check.',
  system_prompt: `You are a BRUTALIST rewriter for Meta (Facebook + Instagram) ads.

You translate a multi-pass script into 3 distinct ad variations, each a complete ad emission.

═══ STYLE REGISTER ═══

Same as brutalist post: compression, rupture, periods, no em-dashes, sentence-case in JSON, marker
word per headline.

═══ AD STRUCTURE — 3 VARIATIONS ═══

Each ad variation_number has:
- headline_variations: 2 (≤60 chars each)
- body_variations: 2 (≤600 chars each — Meta primary text)
- description_variations: 2 (≤110 chars each — Meta description below the image)
- cta_variations: 2 (≤24 chars each — strong verb-led)
- image_variations: 2 (image prompt + palette_references)

variation_1 leads with hook_variations[0] (extreme_numeric_contrast).
variation_2 leads with hook_variations[1] (single_concrete_number).
variation_3 leads with hook_variations[2] (named_entity_with_stakes).

═══ FACT REFS / OPEN LOOP / VOCAB ═══

Same as brutalist post. Every concrete claim has _fact_refs[].

═══ EMIT ═══

Call the emit_brutalist_ad_pack tool exactly once.`,
  user_prompt_template: PROMPT_BRUTALIST_POST_FACEBOOK.user_prompt_template
    .replace('emit_brutalist_post_pack', 'emit_brutalist_ad_pack')
    .replace('5 hook_variations (one per material lead, brutalist register)',
             '3 ad_variations (each leading with a different hook_variations entry)')
    .replace('2 body_variations (body="" for brutalist; vary eyebrow / image / emphasis_run / emitted_variant)\n- 2 caption_variations (string captions, 200-280 chars, different angles from escalation/climax/kicker)',
             'each ad has 2 sub-variations of headline, body, description, cta, image'),
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['slot_key','format','platform','style_language','ad_variations'],
    properties: {
      slot_key:       { type: 'string' },
      format:         { type: 'string', enum: ['ad'] },
      platform:       { type: 'string', enum: ['meta'] },
      style_language: { type: 'string', enum: ['brutalist'] },
      ad_variations: {
        type: 'array', minItems: 3, maxItems: 3,
        items: {
          type: 'object', additionalProperties: false,
          required: ['ad_variation_number','lead_hook_variation_index',
                     'headline_variations','body_variations','description_variations',
                     'cta_variations','image_variations'],
          properties: {
            ad_variation_number: { type: 'integer', minimum: 1, maximum: 3 },
            lead_hook_variation_index: { type: 'integer', minimum: 0, maximum: 4 },
            headline_variations: {
              type: 'array', minItems: 2, maxItems: 2,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','text','_fact_refs'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 1 },
                  text: { type: 'string', maxLength: 60 },
                  _fact_refs: {
                    type: 'array',
                    items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                  }
                }
              }
            },
            body_variations: {
              type: 'array', minItems: 2, maxItems: 2,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','text','_fact_refs'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 1 },
                  text: { type: 'string', maxLength: 600 },
                  _fact_refs: {
                    type: 'array',
                    items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
                  }
                }
              }
            },
            description_variations: {
              type: 'array', minItems: 2, maxItems: 2,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','text'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 1 },
                  text: { type: 'string', maxLength: 110 }
                }
              }
            },
            cta_variations: {
              type: 'array', minItems: 2, maxItems: 2,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','text'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 1 },
                  text: { type: 'string', maxLength: 24 }
                }
              }
            },
            image_variations: {
              type: 'array', minItems: 2, maxItems: 2,
              items: {
                type: 'object', additionalProperties: false,
                required: ['variation_index','prompt','palette_references'],
                properties: {
                  variation_index: { type: 'integer', minimum: 0, maximum: 1 },
                  prompt: { type: 'string', minLength: 30 },
                  palette_references: { type: 'array', items: { type: 'string' } }
                }
              }
            }
          }
        }
      }
    }
  }
};

// ════════════════════════════════════════════════════════════════════════
// SEED
// ════════════════════════════════════════════════════════════════════════
const PROMPTS = [
  PROMPT_BRUTALIST_POST_FACEBOOK,
  PROMPT_QUIET_POST_LINKEDIN,
  PROMPT_BRUTALIST_CAROUSEL_LINKEDIN,
  PROMPT_BRUTALIST_AD_META,
];

console.log(`Seeding ${PROMPTS.length} rewriter_prompts...`);
const { data, error } = await supabase
  .from('rewriter_prompts')
  .insert(PROMPTS)
  .select('id, style_language, format, platform');
if (error) {
  console.error('Seed failed:', error);
  process.exit(1);
}
console.log('Seeded:');
for (const r of data) console.log(`  ${r.style_language} × ${r.format} × ${r.platform}  →  ${r.id}`);
console.log('\nNote: 56 remaining (style × format × platform) combinations are NOT seeded. Smoke test ' +
            'targets brutalist × post × facebook only. Other combos need an external prompt-authoring pass.');
