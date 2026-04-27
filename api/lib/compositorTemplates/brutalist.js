/**
 * api/lib/compositorTemplates/brutalist.js
 *
 * Brutalist — Off-White / Balenciaga / Helmut Lang / The Face.
 *
 * Full-bleed colour block, all-caps display sans pushed to maximum impact,
 * marker highlight band as the single emphasis move, mono metadata top-and-bottom
 * chrome that reads like newsprint/industrial labelling.
 *
 * Three variants, chosen from `plan.image_treatment.background_flood_color`:
 *   - ink_ground    (default) — colors.shadow flood, paper foreground
 *   - paper_ground           — colors.paper flood, shadow foreground
 *   - accent_ground          — colors.primary flood, shadow foreground
 *
 * When `plan.image_treatment.style !== 'image_free'` the photo appears behind
 * a heavy desaturated multiply overlay — type always dominates.
 *
 * Consumes:
 *   - content.headline        (required — escape, auto-fit)
 *   - content.body            (not rendered — brutalist is post-mode only)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{size_canvas_ratio, letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.image_treatment.{style, background_flood_color}
 *   - plan.image_url
 *   - plan.logo
 *   - brand.colors, brand.logo_url, brand.brand_name
 *   - placement.dimensions
 *
 * Ignores:
 *   - plan.layout.*           (brutalist has fixed top/middle/bottom split)
 *   - plan.cta                (awareness post, no CTA)
 *   - plan.typography.{body, numeric_callout, punchline}
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO = 0.45;

// Deterministic per-post serial so the top-right chip varies across renders
// without requiring a schema change. Same inputs → same output.
function deriveSerial(placementId, headline) {
  const str = `${placementId || ''}|${headline || ''}`;
  const n = Array.from(str).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 10000, 7);
  return String(n).padStart(4, '0');
}

// Wrap a URL for use in an HTML attribute value. escapeHtml is overkill for URLs,
// but prevents quote-break in the off chance a brand logo URL contains one.
function escapeAttr(url) {
  return String(url || '').replace(/"/g, '%22');
}

// Headline with one highlight_band emphasis run. Multi-run headlines fall back
// to the plain string — keeps the brutalist mark visually singular.
function renderHeadlineWithBand({ text, emphasisRun, bandColor, bandHeightRatio }) {
  if (!emphasisRun || emphasisRun.treatment !== 'highlight_band' || !emphasisRun.word) {
    return escapeHtml(text);
  }
  const word = emphasisRun.word;
  const idx = text.toLowerCase().indexOf(word.toLowerCase());
  if (idx < 0) return escapeHtml(text);
  const before = escapeHtml(text.slice(0, idx));
  const match  = escapeHtml(text.slice(idx, idx + word.length));
  const after  = escapeHtml(text.slice(idx + word.length));
  const band   = emphasisRun.band_color || bandColor;
  const pct    = Math.round(bandHeightRatio * 100);
  return `${before}<span style="background:linear-gradient(to top, ${band} 0%, ${band} ${pct}%, transparent ${pct}%);padding:0 0.08em;-webkit-box-decoration-break:clone;box-decoration-break:clone;">${match}</span>${after}`;
}

export default function renderBrutalist({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // ── variant selection from flood color ──────────────────────────────────
  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  const primaryLower = colors.primary.toLowerCase();
  const paperLower   = colors.paper.toLowerCase();

  let bg, fg, markerCol, logoIsOnDark;
  if (flood === primaryLower) {
    // accent_ground — rare, used when the hook is about the brand colour itself
    bg = colors.primary; fg = colors.shadow; markerCol = colors.paper;
    logoIsOnDark = isDarkHex(colors.primary);
  } else if (flood === paperLower) {
    // paper_ground — quieter, still all-caps
    bg = colors.paper; fg = colors.shadow; markerCol = colors.primary;
    logoIsOnDark = false;
  } else {
    // ink_ground — the default. Dark flood, paper type, primary marker.
    bg = colors.shadow; fg = colors.paper; markerCol = colors.primary;
    logoIsOnDark = true;
  }

  // ── image layer ─────────────────────────────────────────────────────────
  const treatmentStyle = plan.image_treatment?.style || 'image_free';
  const hasImage = treatmentStyle !== 'image_free' && !!plan.image_url;

  // ── dimensions & spacing ────────────────────────────────────────────────
  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.018);

  // ── typography resolve ──────────────────────────────────────────────────
  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.11, 0.08, 0.16);
  const targetHeadlinePx = Math.round(height * headlineRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.04em';
  const headlineLineHeight = headlineBlock.line_height || 0.88;

  // Auto-fit to the canvas box (minus pad and chrome rows). Chrome takes ~2× pad
  // top and bottom plus two mono rows; headline lives in whatever remains.
  const chromeRows = Math.round(height * 0.020) * 2;          // ~top + bottom mono rows
  const headlineBoxHeight = height - pad * 2 - chromeRows - gap * 2;
  const headlineBoxWidth  = width - pad * 2;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: headlineBoxWidth,
    maxLines: 4,
    minSizePx: Math.round(height * 0.050),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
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
      opacity:0.75;
      margin-bottom:${gap}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // ── chrome (top-right serial, bottom-left strategy, bottom-right brand) ──
  const monoPx = Math.max(11, Math.round(height * 0.011));
  const serial = deriveSerial(plan._meta?.placement_id, content.headline);
  const topRightChip = `${serial} · FYI`;
  const bottomLeftChip  = String(plan.strategy || 'A DISPATCH').toUpperCase().slice(0, 40);
  const bottomRightChip = `${(brand.brand_name || 'brand').toLowerCase()}.com`;

  // ── logo ────────────────────────────────────────────────────────────────
  // logoPositionCss emits its own position/height/width; we only append the
  // aesthetic filter + z-index.
  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.05,
      width,
      height,
    })};filter:${logoFilter};z-index:4;"/>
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
  background:${bg};
  font-family:'Archivo', sans-serif;
  color:${fg};
">
  ${hasImage ? `
    <img src="${escapeAttr(plan.image_url)}" style="
      position:absolute; inset:0;
      width:100%; height:100%;
      object-fit:cover; object-position:center;
      filter:grayscale(1) contrast(0.85) brightness(0.7);
      mix-blend-mode:screen;
      opacity:0.65;
      z-index:1;
    "/>
    <div style="position:absolute; inset:0; background:${bg}; opacity:0.55; z-index:2;"></div>
  ` : ''}

  ${logoHtml}

  <!-- Top-right serial — sits on the top chrome row, above everything bar the logo -->
  <div style="
    position:absolute;
    top:${pad}px;
    right:${pad}px;
    z-index:3;
    font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size:${monoPx}px;
    letter-spacing:0.18em;
    opacity:0.55;
    color:${fg};
  ">${escapeHtml(topRightChip)}</div>

  <!-- Centred content — headline + optional eyebrow, vertically centred with overflow hidden -->
  <div style="
    position:absolute;
    left:${pad}px;
    right:${pad}px;
    top:${pad * 2}px;
    bottom:${pad * 2}px;
    z-index:3;
    display:flex;
    flex-direction:column;
    justify-content:center;
    overflow:hidden;
    box-sizing:border-box;
  ">
    ${eyebrowHtml}
    <div style="
      font-family:'Archivo', sans-serif;
      font-weight:${headlineWeight};
      font-size:${headlineFit.sizePx}px;
      line-height:${headlineLineHeight};
      letter-spacing:${headlineLetterSpacing};
      text-transform:uppercase;
      text-wrap:balance;
      color:${fg};
      max-height:${headlineBoxHeight}px;
      overflow:hidden;
    ">${headlineHtml}</div>
  </div>

  <!-- Bottom chrome rule + split mono row -->
  <div style="
    position:absolute;
    left:${pad}px;
    right:${pad}px;
    bottom:${pad}px;
    z-index:3;
    display:flex;
    justify-content:space-between;
    align-items:baseline;
    padding-top:${Math.round(height * 0.008)}px;
    border-top:1px solid ${fg};
    opacity:0.6;
    font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size:${monoPx}px;
    letter-spacing:0.14em;
    text-transform:uppercase;
    color:${fg};
  ">
    <span>${escapeHtml(bottomLeftChip)}</span>
    <span>${escapeHtml(bottomRightChip)}</span>
  </div>
</div>
</body>
</html>`;
}

// ── local utilities ──────────────────────────────────────────────────────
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
  // Luma — ITU-R BT.601
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma < 140;
}
