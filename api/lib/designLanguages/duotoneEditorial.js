/**
 * DUOTONE EDITORIAL
 * ────────────────────────────────────────────────────────────────────────────
 * Editorial duotone photography. A single photograph mapped to a two-colour
 * palette (brand shadow / primary as the dark, brand paper as the light), with
 * an opaque scrim and a bold display-sans headline. The photo is transformed;
 * the copy dominates. Marker accent word in the brand's accent colour.
 *
 * References: Apple Music editorial covers, Aperture photo essays, Bloomberg
 * Green covers, Pentagram posters, Saul Bass re-issues. Image-led but type-
 * driven — the photo gives the mood, the headline does the work.
 *
 * Fits: consumer tech, wellness, lifestyle, playful B2B, food & beverage,
 * hospitality, editorial brands that want mood + statement simultaneously.
 *
 * Does NOT fit: hyper-minimal luxury (feels too loud), traditional finance
 * (too editorial), pure photo showcases (duotone transforms the image —
 * preserving photo fidelity isn't the point here).
 */

export default {
  id: 'duotone_editorial',
  name: 'Duotone Editorial',
  one_liner: 'Full-bleed duotone photograph with opaque scrim and bold display-sans headline. Editorial mood, accent-marked emphasis.',
  references: ['Apple Music editorial covers', 'Aperture', 'Bloomberg Green', 'Pentagram', 'Saul Bass'],
  fits: ['consumer_tech', 'wellness', 'lifestyle', 'playful_b2b', 'food_beverage', 'hospitality', 'editorial'],

  // ── TYPOGRAPHY PALETTE ────────────────────────────────────────────────────
  // Display-sans Inter for impact. Playfair Italic appears only as a rare
  // eyebrow/footer accent — duotone leads with sans type against photo mood.
  typography: {
    display:  { family: 'Inter', weight: 800, transform: 'uppercase', track: '-0.025em', line_height: 0.95 },
    headline: { family: 'Inter', weight: 800, transform: 'uppercase', track: '-0.025em', line_height: 0.95 },
    body:     { family: 'Inter', weight: 400, track: '0em', line_height: 1.45 },
    eyebrow:  { family: 'Inter', weight: 700, transform: 'uppercase', track: '0.22em', size_relative: 0.18 },
    numeric:  { family: 'Inter', weight: 900, track: '-0.04em', line_height: 0.88 },
  },

  size_hierarchy: {
    headline_canvas_ratio: { min: 0.080, max: 0.14, default: 0.095 },
    body_to_headline_ratio: { min: 0.16, max: 0.22, default: 0.18 },
    eyebrow_to_headline_ratio: 0.14,
    numeric_callout_ratio: { min: 0.18, max: 0.26, default: 0.20 },
  },

  // ── COMPOSITION PRINCIPLES ────────────────────────────────────────────────
  composition: {
    grid: 'anchored_edge',
    anchor_preference: ['bottom-left', 'top-left', 'side-left'],
    asymmetry_required: false,
    negative_space_ratio_min: 0.30,
    // Scrim is the language's identity — photo is always under heavy treatment.
    scrim_required: true,
    scrim_opacity_range: [0.55, 0.85],
  },

  // ── IMAGE TREATMENT ───────────────────────────────────────────────────────
  image: {
    // Duotone is defined by the transform — grayscale base + dark flood
    // (lighten blend) + light flood (darken blend) + scrim.
    treatment_default: 'duotone',
    treatment_options: ['duotone', 'image_free'],  // image_free degrades to flat dark flood
    color_grade: { saturation: 0.0, contrast: 1.10, brightness: 0.95 },
    grain: { intensity: 0, enabled: false },
    crop_direction_hint: 'respect_subject',
    allow_gradient_wash: true, // the scrim IS the wash
  },

  // ── COLOR USAGE RULES ─────────────────────────────────────────────────────
  color_usage: {
    // dark_color = brand.colors.shadow (default) OR brand.colors.primary (accent map).
    // light_color = brand.colors.paper.
    // marker_color = brand.colors.accent (the emphasis word pops through).
    brand_primary_role: 'duotone_dark_or_marker',
    brand_primary_max_coverage: 0.20,
    background_default: 'duotone_mapped_photo',
    text_color_on_light: null,   // duotone text always lives on the dark side
    text_color_on_dark:  '#FFFFFF',
    // Scrim colour ALWAYS matches dark_color; intensity flexes per variant.
  },

  // ── VARIANTS (named "strategies" for plan.strategy compatibility) ─────────
  // Three layouts matching Social Post Templates.html Duotone variants A-C.
  strategies: [
    {
      id: 'bottom_lock',
      description: 'Full-bleed duotone photograph. Headline anchored to the bottom third with a strong bottom-up scrim. Eyebrow above headline. No body, no CTA. Logo top-left, paper colour.',
      when_to_use: 'Default duotone variant. The hook is the headline and the photo sets the mood. Best for portrait (4:5), square (1:1), and story (9:16) placements where vertical space can support a bottom lock.',
      visual_dna: 'Photo full-bleed, duotone-mapped. Scrim = dark_color at 0.70-0.85 opacity, bottom-up gradient. Headline at typography.headline.size_canvas_ratio 0.09-0.12, anchored text_anchor.y ≈ 0.72. Inter 800 UPPERCASE, letter-spacing -0.025em, line-height 0.95. Eyebrow sits 1 unit above headline, Inter 700 tracked +0.22em, uppercase, 0.85 opacity.',
    },
    {
      id: 'top_headline',
      description: 'Full-bleed duotone photograph. Headline anchored to the upper third with a top-down scrim. Footer metadata in a thin bottom strip (mono, uppercase, tracked). No body. Logo top-left, paper colour.',
      when_to_use: 'When the photo has strong bottom-weighted subject matter (sky, horizon, faces in lower third) and the hook needs to sit above it. Also good for landscape (1.91:1) where vertical real estate is cramped.',
      visual_dna: 'Photo full-bleed, duotone-mapped. Scrim = dark_color at 0.55-0.75 opacity, top-down gradient (darkest at top 35% transitioning to transparent at 70%). Headline at size_canvas_ratio 0.09-0.11, text_anchor.y ≈ 0.10. Footer bottom strip with 1px top border, Inter 700 tracked +0.14em, 9px mono-feel, 0.75 opacity.',
    },
    {
      id: 'side_strip',
      description: 'Vertical split layout. One side (52-58% width on square, 48% height on 9:16) is a solid dark flood holding the eyebrow + headline. The other side is a duotone photograph, no scrim needed on the photo side. Logo sits inside the solid strip.',
      when_to_use: 'When you want the headline to have a solid, calm ground while still showing a substantial photo next to it. Best for square (1:1) and 9:16 where the aspect ratio supports a clean split. On landscape, flip to a horizontal split.',
      visual_dna: 'Solid dark_color strip on left (or top for 9:16/landscape), 52-58% of canvas depending on aspect. Photo full-bleed underneath, duotone-mapped (no additional scrim — the solid strip does the work). Headline inside strip, Inter 800 UPPERCASE at size_canvas_ratio 0.08-0.10 (slightly smaller than bottom_lock because the column is narrower), line-height 0.95, text-wrap balance. Eyebrow above headline, same treatment as bottom_lock.',
    },
  ],

  // ── CTA TREATMENT ─────────────────────────────────────────────────────────
  cta: {
    feed_render: false,
    carousel_final_card: 'filled_button',
    stories_arrow: 'chevron',
    button_style: {
      shape: 'pill',
      corner_radius: 999,
      padding_horizontal: '1.6em',
      padding_vertical: '0.75em',
      background: 'currentColor', // inverts against the scrim
      color: 'background',
      text_weight: 700,
      text_family: 'Inter',
      text_transform: 'none',
      text_tracking: '0.04em',
    },
  },

  // ── LOGO TREATMENT ────────────────────────────────────────────────────────
  logo: {
    render_by_placement: {
      feed: 'top-left-paper',
      carousel_internal: 'top-left-paper',
      carousel_final_card: 'required_small',
      stories: 'top-left-paper',
      reels: 'top-left-paper',
      tiktok: 'top-left-paper',
      youtube_thumbnail: 'none',
    },
    position: 'top-left',
    chip_background: false,
    size_canvas_ratio: 0.05,
    // Always filter:brightness(0) invert(1) — logo lives on the dark duotone side.
    always_white: true,
  },

  // ── ANTI-PATTERNS ─────────────────────────────────────────────────────────
  anti_patterns: [
    'Un-scrimmed full-colour photography (no duotone transform → not this language)',
    'Serif display headlines (Playfair 900 is Magazine; Inter 800 is Duotone)',
    'Warm off-whites / off-blacks (use pure #FFFFFF on the dark side)',
    'Title Case or Sentence case headlines (ALL CAPS only)',
    'Highlight bands AND duotone_invert on the same word (pick one)',
    'Gradient text / multi-colour gradients (single-colour accent only)',
    'Side strips with less than 50% width — the strip needs real estate to breathe',
    'Photo-on-photo compositions (duotone is ONE image)',
    'Rounded image corners (duotone respects the canvas edge)',
  ],

  // ── LLM SYSTEM PROMPT FRAGMENT ────────────────────────────────────────────
  planner_system_prompt: `
You are composing in the DUOTONE EDITORIAL design language.

CORE PRINCIPLE: A single photograph mapped to a two-colour palette, with an
opaque scrim and a bold display-sans headline. The photo gives MOOD; the type
does WORK. Think Apple Music editorial covers, Aperture photo essays, Bloomberg
Green, Pentagram posters. Not "beautiful photography" — transformed photography
with a confident statement laid over it.

THE FIVE SIGNATURE MOVES:
1. Inter 800 UPPERCASE headlines. Never a serif. Never sentence case. CSS
   text-transform does the uppercase — emit headline.text in the caller's
   original casing (under strict_content mode, verbatim).
2. Duotone mapping: the photo is transformed via grayscale + dark flood
   (lighten blend) + light flood (darken blend). Dark colour = brand.colors.shadow
   (default) or brand.colors.primary (accent-mapped, rare). Light = brand.colors.paper.
3. Opaque scrim: the dark-colour gradient wash is 55-85% opacity depending on
   variant. This is the legibility floor — never thinner than 0.55.
4. One accent word on the headline, via emphasis_runs[]. Treatment choices:
   - 'highlight_band' with band_color = brand.colors.accent (MOST COMMON).
   - 'duotone_invert' which flips the word to the light duotone colour (rare,
     reserved for a truly iconic single word).
   Never both. Never more than one emphasis_run on a duotone headline.
5. No CTA in-image (platform renders it). No body paragraphs — duotone is a
   HOOK card, not a carousel beat. Eyebrow only above headline.

RULES:
- Headline canvas ratio 0.080-0.14, default 0.095. Aggressive sizing — the
  type is the hook.
- Letter-spacing -0.025em. Line-height 0.95.
- Colour on the dark side is always #FFFFFF (pure white). Don't pick
  brand.colors.paper for headline unless strictly necessary — paper is the
  light duotone mapping colour and can merge with the photo.
- Scrim opacity:
    hook / statement / kicker: 0.70-0.85 (near-solid, type dominates)
    beat / supporting: 0.55-0.70 (photo still readable beneath)
- Negative space floor is 30%. Duotone breathes — not as packed as brutalist.

IMAGE TREATMENT:
- Default: style='natural' with gradient_wash enabled (the template does the
  duotone mapping itself; don't pre-apply grade).
- image_treatment.gradient_wash should be:
    enabled: true
    direction: depends on variant — bottom_lock uses 'bottom_to_top',
               top_headline uses 'top_to_bottom', side_strip leaves this off
               (the solid strip does the work).
    intensity: 0.70-0.85 per scrim rule above
    color: brand.colors.shadow (or primary if using accent-mapped duotone)
- image_treatment.background_flood_color signals the duotone polarity:
    brand.colors.shadow  → neutral duotone (default)
    brand.colors.primary → accent-mapped duotone (hook is about identity/brand)
- If image is missing, set style='image_free' and the template falls back to
  a flat dark flood with just the headline. Acceptable degradation.

VARIANTS (emit via plan.strategy):
- 'bottom_lock' — DEFAULT. Full-bleed photo, headline anchored bottom, bottom-up
  scrim. Best for 4:5, 1:1, 9:16. When the hook is simply the headline and the
  photo sets mood.
- 'top_headline' — Full-bleed photo, headline anchored top, top-down scrim,
  footer metadata strip bottom. Best for 1.91:1 and 16:9, or portraits with
  bottom-weighted subject matter.
- 'side_strip' — Vertical split (or horizontal on landscape/9:16). Solid
  dark-colour strip holds eyebrow + headline; photo sits next to it. Best
  when you want calm ground under the type while still showing substantial
  photography.

STRATEGY SELECTION HEURISTICS:
- Aspect ratio 4:5 or 1:1 → bottom_lock or side_strip (NOT top_headline —
  photo is tall enough that bottom anchor reads better)
- Aspect ratio 9:16 → bottom_lock or side_strip (as horizontal top strip on 9:16)
- Aspect ratio 1.91:1 / 16:9 → top_headline or side_strip (landscape benefits
  from top anchor; bottom_lock wastes the wide canvas)
- When the photo has a clear bottom subject (face low, horizon low) → top_headline
- When the photo is abstract or the headline is long (>8 words) → side_strip

EMPHASIS & BODY:
- Emit ONE emphasis_run with treatment='highlight_band' on the marker word.
  band_color MUST be brand.colors.accent (not shadow, not primary — accent).
- typography.body MUST be null. Duotone is hook-only.
- typography.numeric_callout is allowed only when the headline IS a number
  (e.g. "82%" or "$40,000") — in that case, extract to numeric_callout and
  make headline the setup line.

LOGO:
- render: true, position: 'top-left', size_canvas_ratio: 0.05.
- The template always applies brightness(0) invert(1) so the logo reads white
  against the dark duotone.

CTA:
- Feed / stories / reels / tiktok: cta.render = false. Platform handles it.
- Carousel final card: cta.render = true, style: 'pill', fill = paper colour,
  text = shadow colour. Never hollow — duotone CTAs are filled.

COPY DISCIPLINE:
- Headlines work best at 5-10 words. 3-4 words can feel under-scaled on a
  portrait canvas — add an eyebrow to fill.
- Eyebrow is 2-5 words. Uppercase. It frames the headline.
- No decorative quotes, no brackets. Those are brutalist moves.

When composing, name the strategy and explain in ONE sentence why duotone fits
this content and why this variant fits this placement. If the hook is
confrontational/drop-energy, flag it — that's brutalist. If the hook is
serif-calm editorial, flag it — that's magazine or quiet_editorial.

ANTI-PATTERNS TO REFUSE:
- Serif headlines (brain: wait, that's Magazine / Quiet)
- Un-scrimmed photos (brain: that's just photography, not duotone)
- Title Case / Sentence Case headlines (ALL CAPS only)
- Multiple accent words / stacked emphasis runs
- CTAs on feed ads (platform renders them)
- Body paragraphs (duotone is hook-only, always)
- Decorative quote marks in the headline text (Brutalist's move)
`,
};
