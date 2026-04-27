// api/lib/contentProducer/slotContracts.js
//
// The authoritative per-(style_language × format × role) output contract.
// Read by packSchema.js (to construct Zod constraints) AND systemPrompt.js
// (to write prose rules the Writer reads). One source of truth.
//
// EVERY field here corresponds to §6 of the design spec
// (docs/superpowers/specs/2026-04-24-contentProducer-design.md). Changing
// this file is a contract change — bump the spec + the verification
// checklist.

/**
 * Per-slot contract shape:
 * {
 *   headline:     { min_words, max_words, max_chars?, casing, required_emphasis_run },
 *   eyebrow:      null | { min_words, max_words, casing, required } | 'skip',
 *   body:         null | 'empty_string' | { max_chars, required_fact_ref, first_125_is_hook?, first_150_is_hook? },
 *   marker_word:  null | { from: 'headline' | 'body' | 'cta', required: boolean, band_color_role: 'accent'|'primary' },
 *   image:        'none' | { prompt_min_words, prompt_max_words, required_palette_roles: string[], required: boolean },
 *   cta:          null | { enum: string[], required_for: string[] },
 *   facet_notes:  string[]   // prose injected into the system prompt for this combo
 * }
 *
 * ad.google_rsa has a different shape: { headlines, descriptions, image_brief, facet_notes }.
 */

export const SLOT_CONTRACTS = {
  brutalist: {
    post: {
      single_frame: {
        // max_word_length: 14 — Round-4 audit (Stuart's image-edge bleed
        // concern). Brutalist post headlines render at ~14% canvas height
        // (~190px on 1080×1350). A single unbreakable word of 18+ chars
        // forces fitTextToBox into aggressive shrink (16px floor) which
        // looks tiny relative to the canvas. Caps the worst case.
        // E2E calibration: min_words 5 → 3. Opus produces punchy 3-4 word
        // brutalist headlines like "Hobbyists pay. Pros subrogate." that
        // are EXACTLY on-register for brutalist (max impact, min words).
        // 5 was over-tight against the style language.
        headline: { min_words: 3, max_words: 12, max_word_length: 14, casing: 'natural', required_emphasis_run: true },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: false },
        body:     'empty_string',
        marker_word: { from: 'headline', required: true, band_color_role: 'accent' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['shadow'], required: false },
        cta: null,
        facet_notes: [
          'Brutalist single-frame posts are HOOK ONLY. body MUST be the empty string "".',
          'Pick exactly ONE word in the headline to be the marker_word. Band colour = palette.accent.',
          'The compositor template auto-UPPERCASES via CSS. Emit the headline in NATURAL CASE — do NOT uppercase the string yourself.',
          'If emitting an image, match one of the 5 brutalist variants: paper_on_ink, ink_on_paper, accent_ground, photo_ground_dark, photo_ground_paper. Set emission.emitted_variant accordingly.',
        ],
      },
    },
    carousel: {
      cover: {
        // Same max_word_length cap as the post headline — brutalist
        // carousel cover renders even larger.
        headline: { min_words: 3, max_words: 8, max_word_length: 14, casing: 'natural', required_emphasis_run: true },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: false },
        body:     'empty_string',
        marker_word: { from: 'headline', required: true, band_color_role: 'accent' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['shadow'], required: false },
        cta: null,
        facet_notes: [
          'Cover is a HOOK. Pure information-gap; do NOT resolve.',
          'visual_world is set at the carousel emission level; every slide shares it.',
        ],
      },
      interior: {
        headline: { min_words: 1, max_words: 10, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        // E2E calibration: 180 → 280. Opus's natural paragraph for a
        // brutalist interior slide is one tight 3-sentence beat
        // (~220-260 chars). 180 forced truncation; 280 lets the
        // hook+fact+consequence cadence breathe without bloating.
        body:     { max_chars: 280, required_fact_ref: true },
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['shadow'], required: false },
        cta: null,
        facet_notes: [
          'One idea per slide. Body MUST carry a specific fact — _fact_refs[] required non-empty.',
          'image_prompt must describe the SAME visual_world from a different camera angle.',
        ],
      },
      cta: {
        headline: { min_words: 1, max_words: 8, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        // E2E calibration: 120 → 200. Opus naturally writes a one-sentence
        // close on the CTA card (e.g. "Don't pay claims your supplier
        // should — get the indemnification clause that lets your insurer
        // chase the factory."). 120 was forcing fragmented copy.
        body:     { max_chars: 200, required_fact_ref: false },
        marker_word: { from: 'cta', required: false, band_color_role: 'accent' },
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['shadow'], required: false },
        cta: { enum: ['Learn More','Get Quote','Contact Us','Subscribe','Sign Up','Apply Now','Book Now','Request Demo'], required_for: ['cta'] },
        facet_notes: [
          'The CTA button is the focus. Keep prompt short. No swipe hint — end of deck.',
        ],
      },
    },
    ad: {
      meta_variation: {
        // E2E calibration: max_chars 40 → 60. Meta accepts headlines past
        // 40 in feed ads; 40 was forcing mid-sentence trims.
        headline: { min_words: 1, max_words: 8, max_chars: 60, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_125_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['shadow'], required: true },
        cta: { enum: ['Book Now','Contact Us','Download','Get Offer','Get Quote','Learn More','Shop Now','Sign Up','Watch More'], required_for: ['cta'] },
        facet_notes: [
          'description field (≤110 chars) required alongside headline.',
          'Three variations per ad emission — each MUST have a DISTINCT angle (opening 5 words + hook mechanism differ from the others). No emotional_driver label emitted.',
        ],
      },
      linkedin_variation: {
        headline: { min_words: 1, max_words: 30, max_chars: 200, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_150_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['shadow'], required: true },
        cta: { enum: ['Apply Now','Download','Get Quote','Learn More','Sign Up','Subscribe','Register','Request Demo','Contact Us'], required_for: ['cta'] },
        facet_notes: [
          'description (≤300 chars) required — different angle on value prop.',
          'Three variations, each with a distinct opening + distinct hook mechanism. No emotional_driver label emitted.',
        ],
      },
      google_rsa: {
        headlines: { count: 15, max_chars: 30, banned_chars: '!', banned_patterns: ['ALL_CAPS'] },
        descriptions: { count: 4, max_chars: 90 },
        image_brief: { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        facet_notes: [
          '15 unique headlines. No exclamation marks (Google policy). No ALL-CAPS words.',
          '4 descriptions, each a different value proposition.',
          'Google combines randomly — every combination must read coherently.',
        ],
      },
    },
  },

  quiet_editorial: {
    post: {
      single_frame: {
        headline: { min_words: 3, max_words: 12, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 4, casing: 'natural', required: false },
        body:     { max_chars: 80, required_fact_ref: false },
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    'none',
        cta: null,
        facet_notes: [
          'Quiet is paper-grounded + serif. Do NOT uppercase headlines.',
          'Body is OPTIONAL; present only in signed variant. Italic register acceptable.',
          'Marker band is subtle — 30% height rendered by template. Pick marker word sparingly.',
        ],
      },
    },
    carousel: {
      cover: {
        headline: { min_words: 3, max_words: 10, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 4, casing: 'natural', required: false },
        body:     'empty_string',
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    'none',
        cta: null,
        facet_notes: ['Quiet cover = typographic restraint. No visual_world needed, but emit null-safe.'],
      },
      interior: {
        headline: { min_words: 1, max_words: 10, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        body:     { max_chars: 160, required_fact_ref: true },
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    'none',
        cta: null,
        facet_notes: ['Body breathes — sentences can be longer than brutalist. _fact_refs required.'],
      },
      cta: {
        headline: { min_words: 1, max_words: 8, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        body:     { max_chars: 120, required_fact_ref: false },
        marker_word: null,
        image:    'none',
        cta: { enum: ['Learn More','Get Quote','Contact Us','Subscribe','Sign Up','Request Demo'], required_for: ['cta'] },
        facet_notes: ['CTA button is palette.ink outline on palette.paper.'],
      },
    },
    ad: {
      meta_variation: {
        // E2E calibration: max_chars 40 → 60. Meta accepts headlines past
        // 40 in feed ads; 40 was forcing mid-sentence trims.
        headline: { min_words: 1, max_words: 8, max_chars: 60, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_125_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        cta: { enum: ['Book Now','Contact Us','Download','Get Offer','Get Quote','Learn More','Shop Now','Sign Up','Watch More'], required_for: ['cta'] },
        facet_notes: ['No ALL CAPS headlines. Tonal register softer than brutalist. Italic permissible in body.'],
      },
      linkedin_variation: {
        headline: { min_words: 1, max_words: 30, max_chars: 200, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_150_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        cta: { enum: ['Apply Now','Download','Get Quote','Learn More','Sign Up','Subscribe','Register','Request Demo','Contact Us'], required_for: ['cta'] },
        facet_notes: ['Same as brutalist but tonally softer.'],
      },
      google_rsa: {
        headlines: { count: 15, max_chars: 30, banned_chars: '!', banned_patterns: ['ALL_CAPS'] },
        descriptions: { count: 4, max_chars: 90 },
        image_brief: { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        facet_notes: ['Same as brutalist Google RSA — Google policy is voice-neutral.'],
      },
    },
  },

  duotone_editorial: {
    post: {
      single_frame: {
        headline: { min_words: 2, max_words: 10, max_chars: 50, casing: 'natural', required_emphasis_run: true },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: false },
        body:     { max_chars: 120, required_fact_ref: false },
        marker_word: { from: 'headline', required: true, band_color_role: 'primary' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: null,
        facet_notes: [
          'Duotone REQUIRES an image. No image-free variant.',
          'image_prompt MUST name both palette.duotone_dark AND palette.duotone_light hue names in natural language.',
          'Marker band = palette.primary (pops through dark scrim).',
        ],
      },
    },
    carousel: {
      cover: {
        headline: { min_words: 2, max_words: 8, casing: 'natural', required_emphasis_run: true },
        eyebrow:  { min_words: 2, max_words: 4, casing: 'natural', required: false },
        body:     'empty_string',
        marker_word: { from: 'headline', required: true, band_color_role: 'primary' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: null,
        facet_notes: ['Cover image sets the duotone atmosphere for the whole deck.'],
      },
      interior: {
        headline: { min_words: 1, max_words: 10, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        body:     { max_chars: 180, required_fact_ref: true },
        marker_word: { from: 'headline', required: false, band_color_role: 'primary' },
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: null,
        facet_notes: ['scrim_opacity on interiors is lower (0.30) so the image breathes. _fact_refs required.'],
      },
      cta: {
        headline: { min_words: 1, max_words: 8, casing: 'natural', required_emphasis_run: false },
        eyebrow:  'skip',
        body:     { max_chars: 120, required_fact_ref: false },
        marker_word: { from: 'cta', required: false, band_color_role: 'primary' },
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: { enum: ['Learn More','Get Quote','Contact Us','Subscribe','Sign Up','Apply Now','Book Now','Request Demo'], required_for: ['cta'] },
        facet_notes: ['scrim_opacity back to 0.70 so the button reads.'],
      },
    },
    ad: {
      meta_variation: {
        // E2E calibration: max_chars 40 → 60. Meta accepts headlines past
        // 40 in feed ads; 40 was forcing mid-sentence trims.
        headline: { min_words: 1, max_words: 8, max_chars: 60, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_125_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: { enum: ['Book Now','Contact Us','Download','Get Offer','Get Quote','Learn More','Shop Now','Sign Up','Watch More'], required_for: ['cta'] },
        facet_notes: ['image_brief must reference duotone palette explicitly.'],
      },
      linkedin_variation: {
        headline: { min_words: 1, max_words: 30, max_chars: 200, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_150_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        cta: { enum: ['Apply Now','Download','Get Quote','Learn More','Sign Up','Subscribe','Register','Request Demo','Contact Us'], required_for: ['cta'] },
        facet_notes: ['Same palette rule as meta.'],
      },
      google_rsa: {
        headlines: { count: 15, max_chars: 30, banned_chars: '!', banned_patterns: ['ALL_CAPS'] },
        descriptions: { count: 4, max_chars: 90 },
        image_brief: { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['duotone_dark','duotone_light'], required: true },
        facet_notes: ['Google RSA display image uses duotone — mention both palette roles.'],
      },
    },
  },

  magazine_cover_portrait: {
    post: {
      single_frame: {
        headline: { min_words: 3, max_words: 12, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: true },
        body:     { max_chars: 240, required_fact_ref: false },
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['ink'], required: false },
        cta: null,
        facet_notes: [
          'Eyebrow is REQUIRED — typically a dateline ("Vol. 04 · No. 12") or a 2-4 word label.',
          'Body may be italic pull-quote voice. Playfair 400.',
          'Image optional; paper-led by default.',
        ],
      },
    },
    carousel: {
      cover: {
        headline: { min_words: 3, max_words: 8, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: true },
        body:     'empty_string',
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    { prompt_min_words: 30, prompt_max_words: 60, required_palette_roles: ['ink'], required: false },
        cta: null,
        facet_notes: ['Masthead rule + dateline eyebrow. Editorial.'],
      },
      interior: {
        headline: { min_words: 1, max_words: 10, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: true },
        body:     { max_chars: 160, required_fact_ref: true },
        marker_word: { from: 'headline', required: false, band_color_role: 'accent' },
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['ink'], required: false },
        cta: null,
        facet_notes: ['Dateline eyebrow repeats across interior cards — continuity.'],
      },
      cta: {
        headline: { min_words: 1, max_words: 8, casing: 'natural', required_emphasis_run: false },
        eyebrow:  { min_words: 2, max_words: 5, casing: 'natural', required: true },
        body:     { max_chars: 120, required_fact_ref: false },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: ['ink'], required: false },
        cta: { enum: ['Learn More','Get Quote','Contact Us','Subscribe','Sign Up','Request Demo'], required_for: ['cta'] },
        facet_notes: ['Button in palette.ink outline on palette.paper.'],
      },
    },
    ad: {
      meta_variation: {
        // E2E calibration: max_chars 40 → 60. Meta accepts headlines past
        // 40 in feed ads; 40 was forcing mid-sentence trims.
        headline: { min_words: 1, max_words: 8, max_chars: 60, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_125_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        cta: { enum: ['Book Now','Contact Us','Download','Get Offer','Get Quote','Learn More','Shop Now','Sign Up','Watch More'], required_for: ['cta'] },
        facet_notes: ['Serif-leaning voice OK where Meta UI allows.'],
      },
      linkedin_variation: {
        headline: { min_words: 1, max_words: 30, max_chars: 200, casing: 'natural', required_emphasis_run: false },
        eyebrow:  null,
        body:     { max_chars: 600, required_fact_ref: true, first_150_is_hook: true },
        marker_word: null,
        image:    { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        cta: { enum: ['Apply Now','Download','Get Quote','Learn More','Sign Up','Subscribe','Register','Request Demo','Contact Us'], required_for: ['cta'] },
        facet_notes: ['Pull-quote voice acceptable.'],
      },
      google_rsa: {
        headlines: { count: 15, max_chars: 30, banned_chars: '!', banned_patterns: ['ALL_CAPS'] },
        descriptions: { count: 4, max_chars: 90 },
        image_brief: { prompt_min_words: 20, prompt_max_words: 40, required_palette_roles: [], required: true },
        facet_notes: ['Same as brutalist Google RSA.'],
      },
    },
  },
};

export const SUPPORTED_STYLE_LANGUAGES = Object.keys(SLOT_CONTRACTS);

export function getSlotContract({ styleLanguage, format, role }) {
  const lang = SLOT_CONTRACTS[styleLanguage];
  if (!lang) throw new Error(`Unknown style language: ${styleLanguage}`);
  const fmt = lang[format];
  if (!fmt) throw new Error(`Style language ${styleLanguage} does not define format: ${format}`);
  const contract = fmt[role];
  if (!contract) throw new Error(`Style language ${styleLanguage} format ${format} does not define role: ${role}`);
  return contract;
}

export default { SLOT_CONTRACTS, SUPPORTED_STYLE_LANGUAGES, getSlotContract };
