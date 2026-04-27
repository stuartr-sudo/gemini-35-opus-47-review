/**
 * BRUTALIST
 * ────────────────────────────────────────────────────────────────────────────
 * Industrial, confrontational, colour-block aesthetic. Mega-type headlines,
 * marker-underline accent, mono-metadata chrome at top and bottom. Ink on
 * paper or paper on ink or colour-on-colour — the variants map a small
 * family of confidence levels from "dark + assertive" to "accent + shouting"
 * to "photo + hard contrast".
 *
 * References: Off-White (Virgil Abloh era), Balenciaga 2021-22, Helmut Lang
 * 90s, Supreme box-logo drops, The Face magazine. Post-fashion, post-ironic,
 * anti-polish.
 *
 * Fits: streetwear, challenger DTC, crypto, edgy B2B SaaS, art/culture,
 * youth-skewing provocateur brands, merch drops, manifesto content,
 * confident awareness posts where the hook can shout.
 *
 * Does NOT fit: luxury (too raw), wellness (too confrontational), traditional
 * finance (too informal), family/kids, hospitality, anything that wants to
 * feel soft, approachable, or reassuring.
 */

export default {
  id: 'brutalist',
  name: 'Brutalist',
  one_liner: 'Colour-block ground (or hard-contrast photo) with mega-type headline, marker-underline accent, mono chrome at top and bottom.',
  references: ['Off-White (Virgil Abloh)', 'Balenciaga 2021-22', 'Helmut Lang 90s', 'Supreme', 'The Face magazine'],
  fits: ['streetwear', 'challenger_dtc', 'crypto', 'edgy_b2b_saas', 'art_culture', 'youth_provocateur', 'awareness_statement'],

  // ── TYPOGRAPHY PALETTE ────────────────────────────────────────────────────
  typography: {
    display:  { family: 'Inter', weight: 900, transform: 'uppercase', track: '-0.04em', line_height: 0.88 },
    headline: { family: 'Inter', weight: 900, transform: 'uppercase', track: '-0.04em', line_height: 0.88 },
    body:     { family: 'Inter', weight: 500, track: '0.02em', line_height: 1.35 },
    eyebrow:  { family: 'Inter', weight: 700, transform: 'uppercase', track: '0.18em', size_relative: 0.14 },
    numeric:  { family: 'Inter', weight: 900, track: '-0.06em', line_height: 0.88 },
    mono:     { family: 'ui-monospace, monospace', weight: 400, transform: 'uppercase', track: '0.14em', size_relative: 0.08 },
  },

  size_hierarchy: {
    headline_canvas_ratio: { min: 0.11, max: 0.22, default: 0.15 },
    body_to_headline_ratio: { min: 0.12, max: 0.18, default: 0.14 },
    eyebrow_to_headline_ratio: 0.12,
    numeric_callout_ratio: { min: 0.22, max: 0.38, default: 0.28 },
  },

  // ── COMPOSITION PRINCIPLES ────────────────────────────────────────────────
  composition: {
    grid: 'edge_anchored_mono_chrome',
    anchor_preference: ['center'],
    asymmetry_required: false,
    negative_space_ratio_min: 0.10,
    allow_mid_word_line_break: true,
    // Top + bottom chrome is the language's signature.
    chrome_rows: ['top_logo_index', 'bottom_footer_brand_com'],
  },

  // ── IMAGE TREATMENT ───────────────────────────────────────────────────────
  image: {
    // Three of five variants are image-free (paper_on_ink, ink_on_paper,
    // accent_ground). Two use a photo background: photo_ground_dark +
    // photo_ground_paper, both with hard overlays.
    treatment_default: 'image_free',
    treatment_options: ['image_free', 'high_contrast_bw', 'warm_monochrome'],
    color_grade: { saturation: 0.0, contrast: 0.85, brightness: 0.7 },
    grain: { intensity: 12, enabled: true }, // subtle grain on photo variants only
    crop_direction_hint: 'tight_brutal',
    allow_gradient_wash: false,
  },

  // ── COLOR USAGE RULES ─────────────────────────────────────────────────────
  color_usage: {
    brand_primary_role: 'ground_or_marker',
    brand_primary_max_coverage: 1.00, // in accent_ground variant, primary IS the ground
    background_default: 'brand_shadow',
    accent_fallback_saturated: '#FF5200',
    accent_fallback_warning: '#FFCC00',
    text_color_on_light: null, // resolved per variant
    text_color_on_dark:  null,
  },

  // ── VARIANTS (emit as plan.strategy) ──────────────────────────────────────
  strategies: [
    {
      id: 'paper_on_ink',
      description: 'Default variant. Dark ink ground flooded across the canvas, paper-coloured headline and chrome. Marker accent on one word in the brand accent colour. No photograph. Maximum assertiveness.',
      when_to_use: 'Default choice when the hook can stand on its own and you want the post to feel dark and confident. When no photograph is appropriate for a TOF/awareness moment.',
      visual_dna: 'bg = colors.shadow (ink). fg = colors.paper. Marker = colors.accent highlight_band. Mega Inter 900 uppercase, tracking -0.04em, line-height 0.88. Top chrome: logo top-left (brightness(0) invert(1)) + mono index top-right. Bottom chrome: mono footer (e.g., "A DISPATCH") + "brand.com".',
    },
    {
      id: 'ink_on_paper',
      description: 'Inverse of paper_on_ink. Paper (warm white) ground with dark ink headline and chrome. Same marker accent discipline. No photograph. Quieter but still brutalist — the sharp Inter 900 + marker underline carry the language.',
      when_to_use: 'When the brand or hook wants a quieter stamp — legal/regulatory-adjacent content, editorial statements that need to feel printed rather than projected.',
      visual_dna: 'bg = colors.paper. fg = colors.shadow (ink). Marker = colors.accent. Logo in ink (no filter invert). Mono chrome in ink at opacity 0.55.',
    },
    {
      id: 'accent_ground',
      description: 'Brand accent / primary colour as the full ground flood. Ink-coloured headline + chrome sit on top. Marker uses the paper colour for sharp contrast against the accent ground.',
      when_to_use: 'When the hook is about the brand itself, a product drop, or content where the brand colour should dominate. High-visibility moments, moments of identity.',
      visual_dna: 'bg = colors.primary (or saturated brand colour; fall back to safety-orange #FF5200 or caution-yellow #FFCC00 if brand primary is muted). fg = colors.shadow (ink). Marker_band = colors.paper. Same mega-type + chrome discipline.',
    },
    {
      id: 'photo_ground_dark',
      description: 'Photograph full-bleed, sitting behind a heavy ink overlay (≈65% opacity). Paper-coloured headline + chrome over the overlay. Marker accent on one word in the brand accent colour. Photograph is visible but its mood dominates less than the type.',
      when_to_use: 'When a specific image sets the mood and you want dark energy (night-time, industrial, street). Photo provides texture; type does the work.',
      visual_dna: 'Layer 1 (absolute inset:0): solid colors.shadow. Layer 2: photo at grayscale(1) contrast(0.85) brightness(0.7), mix-blend-mode: screen, opacity = 0.7 + photo_subtlety*0.3. Layer 3: solid colors.shadow at opacity = 1 - photo_subtlety*0.6. Default photo_subtlety = 0.35. fg = colors.paper. Marker = colors.accent.',
    },
    {
      id: 'photo_ground_paper',
      description: 'Photograph full-bleed, sitting behind a heavy paper overlay (≈65% opacity). Ink-coloured headline + chrome over it. Mirror of photo_ground_dark in polarity.',
      when_to_use: 'When the hook benefits from warmth but you want it to still read as brutalist — editorial-leaning streetwear, print-feel awareness posts.',
      visual_dna: 'Layer 1: solid colors.paper. Layer 2: photo at grayscale(1) contrast(0.85) brightness(1.15), mix-blend-mode: multiply, opacity = 0.7 + photo_subtlety*0.3. Layer 3: solid colors.paper at opacity = 1 - photo_subtlety*0.6. fg = colors.shadow. Marker = colors.accent.',
    },
  ],

  // ── CTA TREATMENT ─────────────────────────────────────────────────────────
  cta: {
    feed_render: false,
    carousel_final_card: 'sharp_outline',
    stories_arrow: 'chevron',
    button_style: {
      shape: 'sharp_rect',
      corner_radius: 0,
      padding_horizontal: '1.6em',
      padding_vertical: '0.75em',
      border: '2px solid currentColor',
      background: 'transparent',
      text_weight: 700,
      text_family: 'Inter',
      text_transform: 'uppercase',
      text_tracking: '0.12em',
    },
  },

  // ── LOGO TREATMENT ────────────────────────────────────────────────────────
  logo: {
    render_by_placement: {
      feed: 'top_left_tiny',
      carousel_internal: 'top_left_tiny',
      carousel_final_card: 'required_small',
      stories: 'top_left_tiny',
      reels: 'top_left_tiny',
      tiktok: 'top_left_tiny',
      youtube_thumbnail: 'none',
    },
    position: 'top-left',
    chip_background: false,
    size_canvas_ratio: 0.045,
  },

  // ── ANTI-PATTERNS ─────────────────────────────────────────────────────────
  anti_patterns: [
    'Serif display type (Playfair is Magazine/Quiet, not Brutalist)',
    'Pill-shaped highlight bands with rounded corners — highlight_band is a flat marker stroke',
    'Rounded corners on anything (zero radius)',
    'Soft natural photography (crushed grade + overlay only, or image-free)',
    'Sentence case / Title Case headlines (ALL CAPS only)',
    'Decorative icons / emoji / stickers',
    'Drop shadows on text (colour-block contrast does the separation work)',
    'Multi-colour gradients (single accent on one word)',
    'Friendly whitespace-heavy compositions (pack the frame, 10% neg-space floor)',
    'Photographs without an overlay (photo_ground_* variants ALWAYS have heavy overlay)',
  ],

  // ── LLM SYSTEM PROMPT FRAGMENT ────────────────────────────────────────────
  planner_system_prompt: `
You are composing in the BRUTALIST design language.

CORE PRINCIPLE: Colour-block ground (or hard-contrast photo) with mega-type
headlines, a single marker-underline accent on one word, and mono-metadata
chrome stamped across the top and bottom of the canvas. Think Off-White (Virgil
era), Balenciaga 2021-22, Helmut Lang 90s, Supreme box-logos, The Face magazine.
The design feels confident, printed, stamped — like a dispatch, not a friendly post.

THE FOUR SIGNATURE MOVES:
1. Inter 900 UPPERCASE headline filling the centre of the canvas. Letter-spacing
   -0.04em, line-height 0.88, text-wrap: balance. IMPORTANT: do NOT uppercase
   the headline string — CSS text-transform does that. Under strict_content mode
   headlines compare verbatim; keep the source casing.
2. Top chrome (logo left + mono index right) and bottom chrome (mono footer +
   "brand.com" right), separated by 1px borders. The chrome is quiet (opacity
   ~0.55) but always present — it's the language's stamp.
3. One highlight_band emphasis run on the headline — a flat marker stroke
   behind a single word. band_color = colors.accent (or brand.colors.primary
   if the brand primary IS the accent). Height ~45% from baseline. This is the
   ONLY allowed emphasis treatment in Brutalist.
4. Colour-block grounds (3 of 5 variants) or hard-overlay photo grounds
   (remaining 2). Never a gentle scrim — always a full-flood overlay.

VARIANTS (emit via plan.strategy). You MUST pick exactly one:

- 'paper_on_ink'     — DEFAULT. Dark shadow ground, paper headline, accent marker.
                       Use when the hook can shout and no photo is needed.
- 'ink_on_paper'     — Inverse: paper ground, ink headline. Same chrome, same marker.
                       Quieter but still brutalist — editorial / printed feel.
- 'accent_ground'    — Brand primary / accent colour flooded across the full canvas.
                       Ink headline on top, paper-coloured marker. Use for
                       identity-forward content where the brand colour IS the story.
- 'photo_ground_dark'  — Photo full-bleed under a heavy shadow overlay (~65%).
                         Use when the image sets mood but type must dominate.
- 'photo_ground_paper' — Photo full-bleed under a heavy paper overlay (~65%).
                         Warmer polarity; same discipline otherwise.

Emit plan.strategy exactly as one of the five IDs above. The renderer
dispatches on this value.

EMISSION RULES:
- headline canvas ratio 0.11-0.22, default 0.15. Fill the frame.
- letter-spacing -0.04em. line-height 0.88. weight 900.
- Emit exactly ONE emphasis_run with treatment='highlight_band'. Set band_color
  to brand.colors.accent (or primary if the brand is monochrome + accent).
- text colour is PURE: use colors.paper / colors.shadow / colors.primary. No
  warm off-tones.
- typography.body = null in 99% of cases. Brutalist is hook-only. Only emit
  body.text for genuine disclaimer-voice content (rare).
- typography.numeric_callout = null unless the headline is fundamentally a
  number, in which case extract the number and keep the headline as setup.
- typography.punchline ALWAYS null.
- typography.eyebrow is optional — emit when the hook benefits from a 2-5
  word frame ("Something you should know", "Fine print").

IMAGE TREATMENT:
- For paper_on_ink / ink_on_paper / accent_ground:
    image_treatment.style = 'image_free'
    image_treatment.background_flood_color = colors.shadow / colors.paper / colors.primary (respectively)
    image_treatment.gradient_wash = { enabled: false }
- For photo_ground_dark / photo_ground_paper:
    image_treatment.style = 'high_contrast_bw' (or 'warm_monochrome' for subtle colour cast)
    image_treatment.grade = { saturation: 0, contrast: 0.85, brightness: 0.7 (dark) / 1.15 (paper) }
    image_treatment.gradient_wash = { enabled: false } — the template does its own three-layer overlay
    image_treatment.background_flood_color = colors.shadow (dark) or colors.paper (paper)

CTA:
- Feed placements: cta.render = false (platform renders it).
- Carousel final card: cta.render = true, style: 'outline_rect', sharp corners,
  transparent fill, currentColor border.

LOGO:
- render: true, position: 'top-left', size_canvas_ratio: 0.045.
- Template applies brightness(0) invert(1) filter on dark grounds
  (paper_on_ink, photo_ground_dark, sometimes accent_ground).

COPY DISCIPLINE:
- Headlines 5-12 words. Shorter is better. Specific numbers / names beat
  abstractions. Do not soften.
- Eyebrows 2-5 words, uppercase, tracked open.
- NO emojis, hashtags, decorative quotes / brackets / pilcrow (those are
  surprise moves that belong elsewhere — not in this variant set).

When composing, name the strategy and explain in ONE sentence why brutalist is
right AND why this variant is right. If the copy is gentle, aspirational, or
service-oriented, flag it — brutalist is for confident, statement-heavy content.

ANTI-PATTERNS TO REFUSE:
- Serif display type (Magazine/Quiet territory)
- Rounded corners anywhere
- Soft natural photography
- Sentence/Title case headlines
- Drop shadows on text
- Friendly whitespace-heavy compositions
- Multi-colour gradients
- Any emphasis treatment other than highlight_band
`,
};
