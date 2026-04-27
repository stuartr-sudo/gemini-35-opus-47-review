/**
 * MAGAZINE COVER PORTRAIT
 * ────────────────────────────────────────────────────────────────────────────
 * Editorial magazine spread on paper ground. A ruled masthead bar at the top
 * ("\${brand} · Dispatch · Vol. 04 · No. 12") in mono uppercase, a Playfair
 * 900 display headline in the centre, and variant-specific bottom chrome
 * (italic byline, dropcap two-column body, or left-ruled italic pull-quote).
 *
 * Type-first. No photograph — the words carry the magazine feel entirely.
 * The masthead IS the branding.
 *
 * References: Vogue, GQ, TIME, The Face, Esquire — but the type-only version.
 * Also Harper's, Interview, Rolling Stone editorial pages (not covers).
 *
 * Fits: personal brands, creators, executive thought-leadership, podcasts,
 * consultants/coaches, editorial voices, thoughtful B2B, any brand whose
 * content has a "column" or "dispatch" rhythm.
 *
 * Does NOT fit: product dashboards, pure B2B enterprise utility tools,
 * challenger streetwear (too polished), crypto/dev (too soft).
 */

export default {
  id: 'magazine_cover_portrait',
  name: 'Magazine Editorial',
  one_liner: 'Ruled masthead bar + Playfair 900 headline on paper ground. Three variants: single, two-column dropcap, and pull-quote.',
  references: ['Vogue', 'GQ', 'TIME', 'The Face', 'Esquire', 'Harper\'s Bazaar', 'Interview Magazine'],
  fits: [
    'personal_brands',
    'creators',
    'executive_thought_leadership',
    'podcasts',
    'consultants_coaches',
    'editorial',
    'thoughtful_b2b',
  ],

  // ── TYPOGRAPHY PALETTE ────────────────────────────────────────────────────
  typography: {
    display:  { family: 'Playfair Display', weight: 900, track: '-0.03em', line_height: 0.9 },
    headline: { family: 'Playfair Display', weight: 900, track: '-0.03em', line_height: 0.9 },
    body:     { family: 'Playfair Display', weight: 400, track: '0em', line_height: 1.5 }, // dropcap body is serif too
    eyebrow:  { family: 'Inter', weight: 700, transform: 'uppercase', track: '0.2em', size_relative: 0.15 },
    mono:     { family: 'ui-monospace, monospace', weight: 400, transform: 'uppercase', track: '0.2em', size_relative: 0.10 },
    pullquote:{ family: 'Playfair Display', weight: 400, style: 'italic', track: '0em', line_height: 1.35 },
    byline:   { family: 'Playfair Display', weight: 400, style: 'italic', track: '0em', line_height: 1.4 },
  },

  size_hierarchy: {
    headline_canvas_ratio: { min: 0.07, max: 0.13, default: 0.095 },
    body_to_headline_ratio: { min: 0.12, max: 0.18, default: 0.14 },
    eyebrow_to_headline_ratio: 0.16,
    masthead_canvas_ratio: 0.010, // the ruled bar, small mono
  },

  // ── COMPOSITION PRINCIPLES ────────────────────────────────────────────────
  composition: {
    grid: 'ruled_masthead_plus_type_column',
    anchor_preference: ['center', 'top_left_two_column'],
    asymmetry_required: false,
    negative_space_ratio_min: 0.35,
    chrome_rows: ['masthead_top'],
  },

  // ── IMAGE TREATMENT ───────────────────────────────────────────────────────
  image: {
    // Magazine (in this variant set) is type-first and image_free. The
    // photograph belongs to other languages (duotone for mood, brutalist photo
    // variants for texture). Magazine IS the printed page.
    treatment_default: 'image_free',
    treatment_options: ['image_free'],
    allow_gradient_wash: false,
  },

  // ── COLOR USAGE RULES ─────────────────────────────────────────────────────
  color_usage: {
    brand_primary_role: 'pullquote_rule_or_marker',
    brand_primary_max_coverage: 0.05,
    background_default: 'brand_paper',
    text_color_on_light: 'brand_ink',
    text_color_on_dark: null,
    marker_band_color_default: 'brand_accent',
    marker_band_height_pct_default: 35, // between brutalist's 45 and quiet's 30
  },

  // ── VARIANTS (emit as plan.strategy) ──────────────────────────────────────
  strategies: [
    {
      id: 'masthead_single',
      description: 'Ruled masthead bar at top. Centered eyebrow + Playfair 900 headline in the middle (flex:1 vertical center). Italic Playfair footer byline at the bottom with a 1px top border ("An editorial by \${brand}." or the content-supplied footer).',
      when_to_use: 'Default. When the hook can stand alone with a byline underneath. Best when the copy has a column / dispatch feel.',
      visual_dna: 'bg = colors.paper, fg = colors.ink. Masthead: flex space-between, border-top 2px solid fg, border-bottom 1px solid fg, padding 6px 0, Inter/mono 9px letter-spacing 0.2em uppercase. Left: "\${brand} · Dispatch". Right: "Vol. 04 · No. 12". Headline Playfair 900, letter-spacing -0.03em, line-height 0.9, NOT uppercase.',
    },
    {
      id: 'two_column_dropcap',
      description: 'Masthead bar. Two-column grid (1fr | 1px divider | 1fr) with headline on the left and a Playfair body paragraph on the right featuring a floating dropcap (first letter of the headline rendered at 38px Playfair 900 float:left).',
      when_to_use: 'When the post has both a headline AND a supporting paragraph of editorial copy. The dropcap signals long-form.',
      visual_dna: 'Masthead same as masthead_single. Grid: gridTemplateColumns "1fr 1px 1fr", gap 14px, align-items center. Left: eyebrow + headline column. Middle: vertical divider at fg opacity 0.2. Right: Playfair body 11px line-height 1.5 opacity 0.8, with dropcap (Playfair 900 38px float:left line-height 0.9 margin-right 6px margin-top 2px) inside the body.',
    },
    {
      id: 'pull_quote',
      description: 'Masthead bar. Centered eyebrow + headline. Below the headline, a left-ruled italic pull-quote (border-left 3px solid colors.accent, padding-left 10px, Playfair italic 13px) wrapped in curly quotes.',
      when_to_use: 'When the content has a memorable quote or pull-out line that reinforces the headline. The pull-quote does the emotional echo.',
      visual_dna: 'Masthead same. Centered content column: eyebrow + headline. Pull-quote below: border-left 3px solid colors.accent, padding-left 10px, Playfair italic 13px line-height 1.35 opacity 0.85. Wrap in "\u201c...\u201d" if not already.',
    },
  ],

  // ── CTA TREATMENT ─────────────────────────────────────────────────────────
  cta: {
    feed_render: false,
    carousel_final_card: 'italic_link',
    stories_arrow: 'chevron_subtle',
    button_style: {
      shape: 'sharp_rect',
      corner_radius: 0,
      padding_horizontal: '1.8em',
      padding_vertical: '0.85em',
      border: '1px solid currentColor',
      background: 'transparent',
      text_weight: 400,
      text_family: 'Playfair Display',
      text_style: 'italic',
      text_transform: 'none',
    },
  },

  // ── LOGO TREATMENT ────────────────────────────────────────────────────────
  logo: {
    // Masthead IS the logo. Brand logo image is suppressed — it would duplicate.
    render_by_placement: {
      feed: 'none_masthead_is_logo',
      carousel_internal: 'none_masthead_is_logo',
      carousel_final_card: 'required_small',
      stories: 'none_masthead_is_logo',
      reels: 'none_masthead_is_logo',
      tiktok: 'none_masthead_is_logo',
      youtube_thumbnail: 'none',
    },
    position: null,
    chip_background: false,
    size_canvas_ratio: 0,
  },

  // ── ANTI-PATTERNS ─────────────────────────────────────────────────────────
  anti_patterns: [
    'Photograph layers (magazine here is type-only; photo moves belong to duotone/brutalist)',
    'Sans-serif display headlines (Playfair 900 is the headline voice)',
    'ALL CAPS headlines (sentence case only — CSS transform kept off for headlines; mastheads and eyebrows may be uppercase)',
    'Drop shadows on type',
    'Icons, badges, stickers, decorative elements',
    'Missing masthead (the ruled bar is non-optional across all 3 variants)',
    'Loud accent ground (Magazine is paper-ground only)',
    'Narrow body measure (editorial dropcap variant needs a full column to breathe)',
  ],

  // ── LLM SYSTEM PROMPT FRAGMENT ────────────────────────────────────────────
  planner_system_prompt: `
You are composing in the MAGAZINE EDITORIAL design language.

CORE PRINCIPLE: Paper ground, ruled masthead at the top, Playfair 900 display
headline in the middle, variant-specific editorial chrome at the bottom.
Type-first, image-free. Think Vogue / GQ / TIME editorial pages — the
printed-page feel translated to a social post.

THE FOUR SIGNATURE MOVES:
1. Paper ground always. colors.paper as background, colors.ink for text.
   No photograph. image_treatment.style = 'image_free' always.
2. Ruled masthead bar at the top of every variant: "\${brand} · Dispatch"
   on the left, "Vol. 04 · No. \${plan.issue_number || '12'}" on the right.
   Mono uppercase tracked +0.2em, 9-10px, with 2px top border + 1px bottom
   border in colors.ink. The masthead IS the brand mark (no separate logo).
3. Playfair Display 900 headline. Letter-spacing -0.03em. Line-height 0.9.
   NOT uppercase — preserve source casing. Italic style optional.
4. Variant-specific bottom chrome: an italic byline, a dropcap two-column,
   or a left-ruled pull-quote. Pick one deliberately.

VARIANTS (emit via plan.strategy). You MUST pick exactly one:

- 'masthead_single'    — DEFAULT. Masthead + centered eyebrow + headline +
                         italic footer byline. For single-hook posts where
                         the byline provides voice.
- 'two_column_dropcap' — Masthead + two-column grid: headline LEFT, serif body
                         with dropcap RIGHT. Use ONLY when content has a real
                         supporting body paragraph (50-200 chars) worth reading.
- 'pull_quote'         — Masthead + eyebrow + headline + left-ruled italic
                         pull-quote. Use when there's a memorable pull-out
                         line that echoes or amplifies the headline.

STRATEGY SELECTION HEURISTICS:
- If content.body is absent or under ~30 chars → masthead_single.
- If content.body is 50-200 chars and reads as editorial prose → two_column_dropcap.
- If content.pullquote (or a quotable line extractable from context) → pull_quote.

EMISSION RULES:
- headline canvas ratio 0.07-0.13, default 0.095. Less aggressive than brutalist,
  more present than quiet.
- letter-spacing -0.03em. line-height 0.9. weight 900.
- Emit at most ONE emphasis_run, treatment='highlight_band'. band_color =
  colors.accent. band_height_pct = 35 (between brutalist 45 and quiet 30).
- typography.body.text — ONLY for two_column_dropcap variant. 50-200 chars.
  Reads as short editorial copy. Set null for the other two variants.
- typography.numeric_callout = null.
- typography.punchline ALWAYS null.
- typography.eyebrow STRONGLY encouraged: 2-5 word uppercase label above the
  headline ("Editorial", "Dispatch 04", "Fine print").
- plan.issue_number (string) optional — the masthead auto-falls-back to
  "No. 12".
- For pull_quote variant: provide plan.pull_quote_text (a short italic-worthy
  line, ≤140 chars, distinct from but thematically linked to the headline).
  The template wraps it in curly quotes.

IMAGE TREATMENT:
- style: 'image_free' (ALWAYS)
- background_flood_color: colors.paper
- gradient_wash: { enabled: false }
- No grade, no duotone, no photo — MAGAZINE is PRINT.

CTA:
- Feed: cta.render = false.
- Carousel final card: cta.render = true, style: 'hairline_underline' — serif
  italic action phrase with a thin underline. Never filled, never pill.

LOGO:
- render: false. The masthead IS the brand mark.
- brand.logo_url is NOT consulted by the renderer.

COPY DISCIPLINE:
- Headlines 5-12 words. Allow a semicolon or em dash in prose if the hook
  genuinely needs it — Magazine tolerates more punctuation than Brutalist.
  But keep it tight.
- Sentence case always. (CSS does not uppercase headlines in Magazine.)
- Eyebrows 2-5 words, uppercase, tracked open.
- Body (dropcap variant) must be RICH editorial prose — if you're writing
  "Learn more" or "Contact us", you have the wrong variant.

When composing, name the strategy and explain in ONE sentence why Magazine
fits the register. If the copy wants to shout → Brutalist. If the copy wants
to whisper → Quiet. Magazine is the considered, edited, printed voice.

ANTI-PATTERNS TO REFUSE:
- Any photograph layer
- Sans-serif display headlines
- ALL CAPS headlines
- Missing masthead (all variants REQUIRE it)
- Narrow body measure on the dropcap variant
- Loud CTAs, pill buttons, colour fills
- Icons, badges, stickers
- Drop shadows on type
`,
};
