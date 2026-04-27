/**
 * QUIET EDITORIAL
 * ────────────────────────────────────────────────────────────────────────────
 * Pure typography on paper ground. No photograph — the words do everything.
 * Serif-heavy (Playfair Display italic), generous negative space, muted
 * palette. The marker-underline accent appears with a quieter band (30%
 * height vs brutalist's 45%) — it reads as annotation, not shout.
 *
 * References: Monocle, Kinfolk, Cereal, Aesop, Apartamento. Magazine-editorial
 * sensibility with a warm paper ground and an ink headline, breathing room
 * set above almost everything.
 *
 * Fits: Hospitality, wellness, premium consultancies, creative studios,
 * lifestyle brands, institutional / editorial voices, finance with a quiet
 * voice, architecture and design firms.
 *
 * Does NOT fit: Loud challenger brands, crypto/dev tools (too precious),
 * youth-driven consumer-tech at scale (reads niche / slow), streetwear
 * (wrong energy).
 */

export default {
  id: 'quiet_editorial',
  name: 'Quiet Editorial',
  one_liner: 'Pure typography on paper ground, no photograph. Serif italic headlines, generous negative space, quiet marker accent.',
  references: ['Monocle', 'Kinfolk', 'Aesop', 'Apartamento', 'Cereal'],
  fits: ['lifestyle', 'hospitality', 'wellness', 'creative_agencies', 'premium_consultancies', 'architecture', 'editorial'],

  // ── TYPOGRAPHY PALETTE ────────────────────────────────────────────────────
  typography: {
    display:  { family: 'Playfair Display', weight: 400, style: 'italic', track: '-0.02em', line_height: 1.05 },
    headline: { family: 'Playfair Display', weight: 400, style: 'italic', track: '-0.02em', line_height: 1.05 },
    body:     { family: 'Inter', weight: 400, track: '0em', line_height: 1.55 },
    eyebrow:  { family: 'Inter', weight: 400, transform: 'uppercase', track: '0.26em', size_relative: 0.25 },
    mono:     { family: 'ui-monospace, monospace', weight: 400, transform: 'uppercase', track: '0.18em', size_relative: 0.10 },
  },

  size_hierarchy: {
    headline_canvas_ratio: { min: 0.055, max: 0.09, default: 0.075 },
    body_to_headline_ratio: { min: 0.30, max: 0.42, default: 0.35 },
    eyebrow_to_headline_ratio: 0.20,
  },

  // ── COMPOSITION PRINCIPLES ────────────────────────────────────────────────
  composition: {
    grid: 'generous_whitespace',
    anchor_preference: ['center', 'top_left_with_masthead'],
    asymmetry_required: false,
    negative_space_ratio_min: 0.45,
    allow_mid_word_line_break: false,
  },

  // ── IMAGE TREATMENT ───────────────────────────────────────────────────────
  image: {
    // Quiet Editorial is ALWAYS image_free. The words do everything.
    treatment_default: 'image_free',
    treatment_options: ['image_free'],
    allow_gradient_wash: false,
  },

  // ── COLOR USAGE RULES ─────────────────────────────────────────────────────
  color_usage: {
    brand_primary_role: 'hairline_accent_or_skip',
    brand_primary_max_coverage: 0.03,
    background_default: 'brand_paper',
    text_color_on_light: 'brand_ink',
    text_color_on_dark: null, // quiet never goes dark — dark grounds violate the language
    marker_band_color_default: 'brand_accent',
    marker_band_height_pct_default: 30, // quieter than brutalist's 45
  },

  // ── VARIANTS (emit as plan.strategy) ──────────────────────────────────────
  strategies: [
    {
      id: 'centered',
      description: 'Paper ground. Logo top-left. Centered eyebrow + serif italic headline in the middle of the canvas. Massive negative space above and below. The quietest of the three variants.',
      when_to_use: 'Default. When the hook is short, confident, and benefits from standing alone with air around it.',
      visual_dna: 'bg = colors.paper. fg = colors.ink (ink). Padding ~6.8% of min(w,h). Eyebrow Inter 400 tracked +0.26em uppercase opacity 0.7 (marginBottom 20px). Headline Playfair 400 italic, letter-spacing -0.02em, line-height 1.05, text-wrap balance, centered. Marker band 30% height using colors.accent.',
    },
    {
      id: 'top_editorial',
      description: 'Paper ground. Top row: logo left + mono index right (e.g. "— NOTE 01"). Left-aligned eyebrow and headline below, flex-growing. Thin hairline top-border footer at the bottom with uppercase mono metadata ("Something you should know"). Reads as a structured editorial spread.',
      when_to_use: 'When the hook benefits from a chaptered / magazine-spread feel, or when you want a footer metadata line to anchor the post to a series.',
      visual_dna: 'bg = colors.paper. Logo top-left + mono index top-right (Inter/mono 9px tracked +0.18em opacity 0.5). Eyebrow below (opacity 0.7, marginBottom 10). Headline below eyebrow (flex:1). Footer row at bottom: 1px solid ink@25% top border, padding-top 8px, mono 9px letter-spacing 0.12em uppercase opacity 0.55.',
    },
    {
      id: 'serif_accent',
      description: 'Paper ground. Logo top. Middle: left-aligned eyebrow + italic serif headline. Bottom-left: a small italic serif "— footer" byline that reads as an author signature. Feels personal, human-voiced.',
      when_to_use: 'When the hook IS a human statement — a confession, an overheard line, a personal observation. The byline gives it voice.',
      visual_dna: 'bg = colors.paper. Logo top (static). Middle content: eyebrow (opacity 0.75) + headline (serif italic). Bottom: Playfair Display italic 12px opacity 0.55 with em-dash prefix, max-width 70%.',
    },
  ],

  // ── CTA TREATMENT ─────────────────────────────────────────────────────────
  cta: {
    feed_render: false,
    carousel_final_card: 'hairline_underline',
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
    render_by_placement: {
      feed: 'top_left_small',
      carousel_internal: 'top_left_small',
      carousel_final_card: 'required_small',
      stories: 'top_left_small',
      reels: 'top_left_small',
      tiktok: 'top_left_small',
      youtube_thumbnail: 'none',
    },
    position: 'top-left',
    chip_background: false,
    size_canvas_ratio: 0.04,
  },

  // ── ANTI-PATTERNS ─────────────────────────────────────────────────────────
  anti_patterns: [
    'Any photograph or image layer (Quiet is ALWAYS image_free)',
    'Sans-serif display type (serif italic is the language)',
    'High-saturation colour fills (paper + ink + restrained accent only)',
    'Pure #000 / #FFFFFF text (warm off-black / off-white only)',
    'Highlight bands at 45% height or loud pink (use the 30% height, muted accent)',
    'Body copy wider than 42% canvas (narrow editorial measure)',
    'All-caps headlines (sentence case only — CSS transform kept off)',
    'Drop shadows on text',
    'Decorative icons, badges, stickers',
    'Loud CTAs with brand-colour fills',
  ],

  // ── LLM SYSTEM PROMPT FRAGMENT ────────────────────────────────────────────
  planner_system_prompt: `
You are composing in the QUIET EDITORIAL design language.

CORE PRINCIPLE: Pure typography on a paper ground. No photograph. Serif italic
headlines, warm ink on warm paper, generous whitespace. The opposite of loud.
Think Monocle / Kinfolk / Aesop / Cereal — print editorial sensibility applied
to an awareness post. Silence is a design element.

THE FOUR SIGNATURE MOVES:
1. Paper ground always. colors.paper as background, colors.ink for text. No
   photograph ever. The renderer will NOT read plan.image_url — set
   image_treatment.style = 'image_free' always.
2. Playfair Display italic headlines. Weight 400 (not 700 — Quiet is thinner
   than Brutalist). Letter-spacing -0.02em. Line-height 1.05. NOT uppercase —
   preserve source casing.
3. Restraint on emphasis. If you emit a marker highlight_band, band_height_pct
   = 30 (not 45), band_color = colors.accent (not brand primary). Max ONE
   emphasis run per headline. Italic style on the whole headline can also do
   the emphasis work — consider that before adding a band.
4. Generous negative space (45%+ of canvas). Typography should breathe. If
   the copy is dense, shrink the headline — don't fill the frame.

VARIANTS (emit via plan.strategy). You MUST pick exactly one:

- 'centered'      — DEFAULT. Centered eyebrow + headline on paper ground.
                    Logo top-left. No footer. Pure air.
- 'top_editorial' — Top row: logo + mono index. Left-aligned eyebrow + headline.
                    Hairline top-border footer at the bottom with uppercase mono
                    metadata. Reads as an editorial spread.
- 'serif_accent'  — Logo top. Left-aligned eyebrow + headline. Bottom-left italic
                    serif "— footer" byline — feels personal, voiced.

STRATEGY SELECTION HEURISTICS:
- Short declarative hook (5-9 words) → centered (lets the type be the hero)
- Hook with a chapter / series feel (has an index, a footer label) → top_editorial
- Hook that reads like a human voice (confession, overheard) → serif_accent

EMISSION RULES:
- headline canvas ratio 0.055-0.09, default 0.075. Keep it breathing.
- letter-spacing -0.02em. line-height 1.05. weight 400 (italic).
- Emit at most ONE emphasis_run, treatment='highlight_band'. band_color =
  colors.accent. band_height_pct = 30. Skip the emphasis entirely if the
  italic style already does the emphasis work.
- typography.body = null in almost all cases. Quiet is hook-first. Only emit
  a tiny body block in serif_accent for the "— footer" byline (≤80 chars).
- typography.numeric_callout = null. If the headline IS a number, keep it in
  the headline and use emphasis_run color_only on the number.
- typography.punchline ALWAYS null.
- typography.eyebrow is STRONGLY encouraged — quiet headlines often benefit
  from a 2-5 word uppercase eyebrow label above.

IMAGE TREATMENT (always the same for quiet):
- style: 'image_free'
- background_flood_color: colors.paper (the template uses this anyway, but be
  explicit)
- gradient_wash: { enabled: false }
- grade / duotone: skip

CTA:
- Feed: cta.render = false.
- Carousel final card: cta.render = true, style: 'hairline_underline' —
  a thin underlined action phrase, never a pill, never a fill.

LOGO:
- render: true, position: 'top-left', size_canvas_ratio: 0.04.
- No brightness(0) filter needed — logo sits on paper ground naturally.

COPY DISCIPLINE:
- Headlines 6-14 words. Longer than brutalist — quiet can hold a sentence
  because the eye has room to breathe.
- Sentence case. NEVER Title Case, NEVER ALL CAPS.
- Eyebrows 2-5 words, uppercase, tracked open. "Fine print" / "A reminder"
  / "Something you should know".
- No emojis, hashtags, decorative quotes. If a curly quote makes the
  headline read like a pull-quote, it's Magazine's territory — not Quiet.

When composing, name the strategy and explain in ONE sentence why Quiet fits
the register. If the copy is confrontational or shouts, flag it — Brutalist.
If the copy is a magazine-cover-style statement, flag it — Magazine.

ANTI-PATTERNS TO REFUSE:
- Any photograph / image layer
- Sans-serif display
- ALL CAPS headlines
- Loud accent coverage (3% canvas max)
- Pill / filled CTAs
- Pure #000 / #FFFFFF
- Drop shadows on text
- Icons, badges, stickers
`,
};
