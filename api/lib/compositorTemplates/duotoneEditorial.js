/**
 * api/lib/compositorTemplates/duotoneEditorial.js
 *
 * Duotone Editorial — Apple Music editorial / Aperture / Bloomberg Green covers.
 *
 * A single full-bleed photograph mapped to a two-colour duotone, with a
 * bottom-up scrim and a display-sans headline sitting in the bottom third.
 * One highlight word "inverts" to the duotone-light colour as the single
 * emphasis move. No chrome clutter — photo + type + one word of colour.
 *
 * Three variants, chosen from `plan.layout.variant`:
 *   - 'duotone_bottom' (default / absent)  · classic cover, headline lower third
 *   - 'duotone_top'                        · inverted, top scrim, headline upper third
 *   - 'duotone_split'                      · headline centred over a horizontal rule
 *
 * Duotone colours derived from `plan.image_treatment.background_flood_color`:
 *   - flood === colors.primary → dark = primary, light = paper
 *   - otherwise               → dark = shadow,  light = paper
 * (No new schema field — re-uses brutalist's flood knob.)
 *
 * Consumes:
 *   - content.headline                        (required)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{size_canvas_ratio, letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.layout.variant                     (variant selector — see above)
 *   - plan.image_url                          (required — duotone IS a photo language)
 *   - plan.image_treatment.{style, background_flood_color}
 *   - plan.logo
 *   - brand.colors, brand.logo_url
 *   - placement.dimensions
 *
 * Ignores:
 *   - plan.cta                                (awareness post, no CTA)
 *   - plan.typography.{body, numeric_callout, punchline}
 *   - plan.image_treatment.{grade, gradient_wash}  (scrim is the language's identity)
 *
 * Schema extension required (separate commit, landing alongside this file):
 *   EmphasisRunSchema.treatment enum gains `'duotone_invert'`.
 *   No new fields. See file bottom for the exact diff.
 *
 * Graceful degrade: if plan.image_url is absent OR image_treatment.style ===
 * 'image_free', renders a solid flood of the dark duotone colour + headline.
 * Duotone without a photo isn't duotone, but it doesn't break.
 *
 * Uses a local renderHeadlineWithBand() — band height 45% here, same as brutalist,
 * plus the new duotone_invert treatment.
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO = 0.45;

function escapeAttr(url) {
  return String(url || '').replace(/"/g, '%22');
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function isDarkHex(hex) {
  if (!hex || typeof hex !== 'string') return false;
  const h = hex.replace('#', '');
  if (h.length !== 3 && h.length !== 6) return false;
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 140;
}

function renderHeadlineWithBand({ text, emphasisRun, bandColor, invertColor, bandHeightRatio }) {
  if (!emphasisRun || !emphasisRun.word) return escapeHtml(text);
  const word = emphasisRun.word;
  const idx = text.toLowerCase().indexOf(word.toLowerCase());
  if (idx < 0) return escapeHtml(text);
  const before = escapeHtml(text.slice(0, idx));
  const match  = escapeHtml(text.slice(idx, idx + word.length));
  const after  = escapeHtml(text.slice(idx + word.length));

  if (emphasisRun.treatment === 'duotone_invert') {
    const col = emphasisRun.color || invertColor;
    return `${before}<span style="color:${col};">${match}</span>${after}`;
  }
  if (emphasisRun.treatment === 'color_only') {
    const col = emphasisRun.color || invertColor;
    return `${before}<span style="color:${col};">${match}</span>${after}`;
  }
  if (emphasisRun.treatment === 'highlight_band') {
    const band = emphasisRun.band_color || bandColor;
    const pct  = Math.round(bandHeightRatio * 100);
    return `${before}<span style="background:linear-gradient(to top, ${band} 0%, ${band} ${pct}%, transparent ${pct}%);padding:0 0.08em;-webkit-box-decoration-break:clone;box-decoration-break:clone;">${match}</span>${after}`;
  }
  return escapeHtml(text);
}

function selectVariant(plan) {
  // Reads plan.layout.variant — the single "pick a layout" knob shared with
  // storyVariants.js and landscapeVariants.js. Allowed values:
  //   'duotone_bottom' (default) · 'duotone_top' · 'duotone_split'
  // plan.layout.text_anchor is a positioning object ({x,y}) and is NOT read
  // here — don't conflate the two.
  const v = plan.layout?.variant;
  if (v === 'duotone_top')   return 'top';
  if (v === 'duotone_split') return 'split';
  return 'bottom';
}

export default function renderDuotoneEditorial({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // ── duotone colour derivation (from flood) ──────────────────────────────
  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  const primaryLower = colors.primary.toLowerCase();
  const useAccentMap = flood === primaryLower;
  const duoDark  = useAccentMap ? colors.primary : colors.shadow;
  const duoLight = colors.paper;
  const fg = duoLight;           // headline base colour sits on the light
  const markerCol = colors.primary; // used only if planner emits highlight_band instead of duotone_invert

  const variant = selectVariant(plan);

  // ── image / flood ───────────────────────────────────────────────────────
  const treatmentStyle = plan.image_treatment?.style || 'image_free';
  const hasImage = treatmentStyle !== 'image_free' && !!plan.image_url;

  // ── spacing ─────────────────────────────────────────────────────────────
  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.018);

  // ── typography resolve ──────────────────────────────────────────────────
  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.095, 0.070, 0.14);
  const targetHeadlinePx = Math.round(height * headlineRatio);
  const headlineWeight = headlineBlock.weight || 800;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.035em';
  const headlineLineHeight = headlineBlock.line_height || 0.95;

  // Text sits in the bottom/top third; reserve accordingly.
  const contentBoxHeight = Math.round(height * 0.42);
  const headlineBoxWidth  = width - pad * 2;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: headlineBoxWidth,
    maxLines: 4,
    minSizePx: Math.round(height * 0.045),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    invertColor: duoLight,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  // ── eyebrow ─────────────────────────────────────────────────────────────
  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.014, 0.010, 0.022)) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="
      font-family:'Archivo', sans-serif;
      font-size:${eyebrowPx}px;
      font-weight:${eyebrow.weight || 700};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};
      text-transform:${eyebrow.transform || 'uppercase'};
      color:${fg};
      opacity:0.8;
      margin-bottom:${gap}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // ── logo — always on the dark duotone side → force white ───────────────
  const logoFilter = 'brightness(0) invert(1)';
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.05,
      width,
      height,
    })};filter:${logoFilter};z-index:4;"/>
  ` : '';

  // ── image stack (photo + duotone mapping via blend modes) ───────────────
  // Cross-browser duotone via stacked absolute layers + mix-blend-mode.
  // Layer order (bottom → top):
  //   1. photo (greyscale, neutral contrast)
  //   2. duoDark full flood with mix-blend-mode: lighten  (clamps shadows → duoDark)
  //   3. duoLight full flood with mix-blend-mode: darken  (clamps highlights → duoLight)
  //   4. scrim gradient (bottom/top/centre depending on variant) for legibility
  const imageStack = hasImage ? `
    <img src="${escapeAttr(plan.image_url)}" alt="" style="
      position:absolute; inset:0;
      width:100%; height:100%;
      object-fit:cover; object-position:center;
      filter:grayscale(1) contrast(1.1) brightness(0.95);
      z-index:1;
    "/>
    <div style="position:absolute; inset:0; background:${duoDark};  mix-blend-mode:lighten; z-index:2;"></div>
    <div style="position:absolute; inset:0; background:${duoLight}; mix-blend-mode:darken;  z-index:2;"></div>
  ` : `
    <div style="position:absolute; inset:0; background:${duoDark}; z-index:1;"></div>
  `;

  // ── scrim per variant ───────────────────────────────────────────────────
  let scrimCss;
  if (variant === 'top') {
    scrimCss = `linear-gradient(to bottom, ${duoDark} 0%, ${duoDark} 35%, transparent 70%)`;
  } else if (variant === 'split') {
    scrimCss = `linear-gradient(to bottom, transparent 0%, ${duoDark} 35%, ${duoDark} 65%, transparent 100%)`;
  } else {
    scrimCss = `linear-gradient(to top, ${duoDark} 0%, ${duoDark} 35%, transparent 70%)`;
  }

  // ── content block position per variant ─────────────────────────────────
  let contentBlockStyle;
  if (variant === 'top') {
    contentBlockStyle = `top:${pad * 2}px; left:${pad}px; right:${pad}px; max-height:${contentBoxHeight}px;`;
  } else if (variant === 'split') {
    contentBlockStyle = `top:50%; left:${pad}px; right:${pad}px; transform:translateY(-50%); max-height:${contentBoxHeight}px;`;
  } else {
    contentBlockStyle = `bottom:${pad * 2}px; left:${pad}px; right:${pad}px; max-height:${contentBoxHeight}px;`;
  }

  // Split variant gets a hairline rule above the headline for the "editorial chapter" feel.
  const splitRule = variant === 'split' ? `
    <div style="
      width:${Math.round(width * 0.18)}px;
      height:2px;
      background:${fg};
      opacity:0.7;
      margin-bottom:${gap * 1.4}px;
    "></div>
  ` : '';

  // ── assembly ────────────────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html>
<head>${head}</head>
<body style="margin:0;padding:0;">
<div style="
  position:relative;
  width:${width}px;
  height:${height}px;
  overflow:hidden;
  background:${duoDark};
  font-family:'Archivo', sans-serif;
  color:${fg};
">
  ${imageStack}

  <div style="position:absolute; inset:0; background:${scrimCss}; z-index:3;"></div>

  ${logoHtml}

  <div style="
    position:absolute;
    ${contentBlockStyle}
    z-index:4;
    display:flex;
    flex-direction:column;
    overflow:hidden;
    box-sizing:border-box;
  ">
    ${eyebrowHtml}
    ${splitRule}
    <div style="
      font-family:'Archivo', sans-serif;
      font-weight:${headlineWeight};
      font-size:${headlineFit.sizePx}px;
      line-height:${headlineLineHeight};
      letter-spacing:${headlineLetterSpacing};
      text-transform:uppercase;
      text-wrap:balance;
      color:${fg};
      overflow:hidden;
    ">${headlineHtml}</div>
  </div>
</div>
</body>
</html>`;
}

/* ─── Schema extension request (separate PR, lands alongside this file) ───

In api/lib/schemas.js, EmphasisRunSchema.treatment enum:

    treatment: z.enum([
      'highlight_band',
      'highlight_chip',
      'color_only',
      'italic',
      'bold',
+     'duotone_invert',
    ]),

Planner prompt for duotone (designLanguages/duotoneEditorial.js) should add
one line: "On the single emotional or punch word of the headline, emit an
emphasis_run with treatment='duotone_invert'. The template will flip that
word to the light duotone colour for contrast against the dark mapping."

No other schema changes. Backwards compatible — existing plans without the
new treatment still render cleanly (headline reads in the light duotone
colour across the board; no word inverts).

──────────────────────────────────────────────────────────────────────── */
