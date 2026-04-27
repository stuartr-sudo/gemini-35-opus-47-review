/**
 * api/lib/compositorTemplates/landscapeVariants.js
 *
 * Landscape 1.91:1 variants — LinkedIn feed, Meta link cards, Twitter/X cards.
 *
 * 1.91:1 (1200×628) is extremely wide and short. The four language files
 * centre their headline vertically in the canvas and let the 0.055×min-dim
 * padding do the layout work — but on 628px tall canvas, min-dim is the
 * height, which gives only ~35px padding. Single-column centred layouts end
 * up cramped, and headlines clip at 3+ lines.
 *
 * This module provides three landscape-native variants selected by
 * `plan.layout.variant`:
 *
 *   | variant               | visual                                    | language  |
 *   |-----------------------|-------------------------------------------|-----------|
 *   | 'land_editorial_50'   | 52% type left, 48% duotone photo right    | magazine  |
 *   | 'land_scrim_left'     | Full-bleed duotone, type locked left      | duotone   |
 *   | 'land_brutalist_wide' | Full colour block, 3-row layout           | brutalist |
 *
 * Consumes:
 *   - content.headline                      (required)
 *   - plan.typography.{eyebrow, headline}
 *   - plan.layout.variant                   (selector)
 *   - plan.image_url, plan.image_treatment  (variant-dependent)
 *   - plan.logo, brand.*, placement.dimensions
 *
 * Ignores:
 *   - plan.cta, plan.typography.body        (awareness only)
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO_BRUTALIST = 0.45;
const BAND_HEIGHT_RATIO_MAGAZINE  = 0.35;
const BAND_HEIGHT_RATIO_DUOTONE   = 0.45;

// ─── helpers ──────────────────────────────────────────────────────────────
function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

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

function renderDuotoneImageStack({ imageUrl, darkColor, lightColor, scrimOpacity, scrimColor, scrimDirection }) {
  const dir = scrimDirection || 'to top';
  return `
    <img src="${escapeAttr(imageUrl)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;filter:grayscale(1) contrast(1.1) brightness(0.95);z-index:1;"/>
    <div style="position:absolute;inset:0;background:${darkColor};mix-blend-mode:lighten;z-index:1;"></div>
    <div style="position:absolute;inset:0;background:${lightColor};mix-blend-mode:multiply;opacity:0.92;z-index:1;"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(${dir}, ${scrimColor} 0%, ${scrimColor} 25%, transparent 70%);opacity:${scrimOpacity};z-index:2;"></div>
  `;
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN ENTRY
// ═══════════════════════════════════════════════════════════════════════
export default function renderLandscapeVariant({ plan, brand, content, placement }) {
  const variant = plan.layout?.variant || 'land_editorial_50';
  switch (variant) {
    case 'land_scrim_left':      return renderLandScrimLeft({ plan, brand, content, placement });
    case 'land_brutalist_wide':  return renderLandBrutalistWide({ plan, brand, content, placement });
    case 'land_editorial_50':
    default:                     return renderLandEditorial50({ plan, brand, content, placement });
  }
}

// ─── VARIANT 1: land_editorial_50 ─────────────────────────────────────────
// 52/48 split — masthead + serif headline + italic caption on the left,
// duotone photo on the right. Language: magazine.
function renderLandEditorial50({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = colors.paper;
  const fg = colors.shadow;
  const markerCol = colors.primary;
  const duotoneDark  = colors.shadow;
  const duotoneLight = colors.paper;

  // Landscape padding — use width-based scaling since height is tight
  const padY = Math.round(height * 0.07);
  const padX = Math.round(width * 0.020);
  const leftColWidth = Math.round(width * 0.52);

  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.095, 0.065, 0.13);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 900;

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: weight,
    letterSpacing: headlineBlock.letter_spacing || '-0.03em',
    targetSizePx: targetPx,
    boxWidthPx: leftColWidth - padX * 2,
    maxLines: 3,
    minSizePx: Math.round(height * 0.045),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_MAGAZINE,
  });

  const masthead = `
    <div style="display:flex;justify-content:space-between;align-items:center;
      border-top:2px solid ${fg};border-bottom:1px solid ${fg};padding:4px 0;
      font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:${Math.max(10, Math.round(height * 0.014))}px;
      color:${fg};letter-spacing:0.2em;text-transform:uppercase;">
      <span>${escapeHtml(plan.typography?.eyebrow?.text || 'Dispatch')}</span>
      <span>Vol. 04</span>
    </div>
  `;

  const caption = `
    <div style="font-family:'Fraunces',serif;font-style:italic;font-size:${Math.max(12, Math.round(height * 0.018))}px;
      color:${fg};opacity:0.7;">${escapeHtml(content.body || 'An editorial by ' + (brand.brand_name || 'Brand') + '.')}</div>
  `;

  const photoRight = plan.image_url ? renderDuotoneImageStack({
    imageUrl: plan.image_url,
    darkColor: duotoneDark,
    lightColor: duotoneLight,
    scrimOpacity: 0.3,
    scrimColor: duotoneDark,
    scrimDirection: 'to left',
  }) : `<div style="position:absolute;inset:0;background:${duotoneDark};z-index:1;"></div>`;

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${bg};font-family:'Archivo',sans-serif;color:${fg};display:flex;">
  <div style="flex:0 0 ${leftColWidth}px;padding:${padY}px ${padX}px;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;overflow:hidden;">
    ${masthead}
    <div style="font-family:'Fraunces',serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:${headlineBlock.line_height || 0.92};letter-spacing:${headlineBlock.letter_spacing || '-0.03em'};
      color:${fg};text-wrap:balance;">${headlineHtml}</div>
    ${caption}
  </div>
  <div style="flex:1;position:relative;overflow:hidden;">
    ${photoRight}
  </div>
</div></body></html>`;
}

// ─── VARIANT 2: land_scrim_left ───────────────────────────────────────────
// Full-bleed duotone, type pinned left with gradient scrim. Language: duotone.
function renderLandScrimLeft({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  const duotoneDark  = flood === colors.primary.toLowerCase() ? colors.primary : colors.shadow;
  const duotoneLight = colors.paper;
  const markerCol    = colors.primary;
  const fg           = colors.paper;

  const padY = Math.round(height * 0.07);
  const padX = Math.round(width * 0.020);

  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.105, 0.075, 0.145);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 800;

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: weight,
    letterSpacing: headlineBlock.letter_spacing || '-0.03em',
    targetSizePx: targetPx,
    boxWidthPx: Math.round(width * 0.56) - padX,
    maxLines: 3,
    minSizePx: Math.round(height * 0.055),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_DUOTONE,
  });

  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.max(11, Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.022, 0.016, 0.030))) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="font-family:'Archivo',sans-serif;font-size:${eyebrowPx}px;font-weight:${eyebrow.weight || 700};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};text-transform:uppercase;color:${fg};opacity:0.9;">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const logoSize = Math.round(Math.max(28, Math.min(140, height * (plan.logo?.size_canvas_ratio || 0.10))));
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="position:absolute;top:${padY}px;left:${padX}px;
      height:${logoSize}px;width:auto;filter:brightness(0) invert(1);z-index:4;"/>
  ` : '';

  const imageLayer = plan.image_url ? renderDuotoneImageStack({
    imageUrl: plan.image_url,
    darkColor: duotoneDark,
    lightColor: duotoneLight,
    scrimOpacity: 0.65,
    scrimColor: duotoneDark,
    scrimDirection: 'to right',
  }) : `<div style="position:absolute;inset:0;background:${duotoneDark};z-index:1;"></div>`;

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${duotoneDark};font-family:'Archivo',sans-serif;color:${fg};">
  ${imageLayer}
  <div style="position:absolute;inset:0;background:linear-gradient(to right, ${duotoneDark}f0 0%, ${duotoneDark}b0 35%, transparent 60%);z-index:2;"></div>
  ${logoHtml}
  <div style="position:absolute;left:${padX}px;top:${padY}px;bottom:${padY}px;width:56%;
    display:flex;flex-direction:column;justify-content:center;gap:${Math.round(height * 0.020)}px;z-index:3;overflow:hidden;">
    ${eyebrowHtml}
    <div style="font-family:'Archivo',sans-serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:${headlineBlock.line_height || 0.92};letter-spacing:${headlineBlock.letter_spacing || '-0.03em'};
      text-transform:uppercase;text-wrap:balance;color:${fg};">${headlineHtml}</div>
  </div>
</div></body></html>`;
}

// ─── VARIANT 3: land_brutalist_wide ───────────────────────────────────────
// Full colour block, 3-row layout (logo/chip top, headline middle, chrome bottom).
// Language: brutalist.
function renderLandBrutalistWide({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  let bg, fg, markerCol, logoIsOnDark;
  if (flood === colors.primary.toLowerCase()) {
    bg = colors.primary; fg = colors.shadow; markerCol = colors.paper; logoIsOnDark = false;
  } else if (flood === colors.paper.toLowerCase()) {
    bg = colors.paper; fg = colors.shadow; markerCol = colors.primary; logoIsOnDark = false;
  } else {
    bg = colors.shadow; fg = colors.paper; markerCol = colors.primary; logoIsOnDark = true;
  }

  const padY = Math.round(height * 0.070);
  const padX = Math.round(width * 0.023);

  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.135, 0.09, 0.18);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 900;
  const letterSpacing = headlineBlock.letter_spacing || '-0.04em';

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: weight,
    letterSpacing,
    targetSizePx: targetPx,
    boxWidthPx: Math.round(width * 0.80),
    maxLines: 3,
    minSizePx: Math.round(height * 0.070),
  });
  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_BRUTALIST,
  });

  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.max(11, Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.022, 0.016, 0.030))) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="font-family:'Archivo',sans-serif;font-size:${eyebrowPx}px;font-weight:${eyebrow.weight || 700};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};text-transform:uppercase;color:${fg};opacity:0.75;
      margin-bottom:${Math.round(height * 0.016)}px;">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoSize = Math.round(Math.max(28, Math.min(140, height * (plan.logo?.size_canvas_ratio || 0.10))));
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="height:${logoSize}px;width:auto;filter:${logoFilter};"/>
  ` : '';

  const monoPx = Math.max(11, Math.round(height * 0.018));
  const topRightChip = 'A DISPATCH';
  const bottomLeftChip = String(plan.strategy || 'FYI').toUpperCase().slice(0, 40);
  const bottomRightChip = `${(brand.brand_name || 'brand').toLowerCase()}.com`;

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;background:${bg};padding:${padY}px ${padX}px;
  display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;box-sizing:border-box;
  font-family:'Archivo',sans-serif;color:${fg};">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;">
    ${logoHtml}
    <div style="font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:${monoPx}px;color:${fg};opacity:0.55;letter-spacing:0.2em;">${escapeHtml(topRightChip)}</div>
  </div>
  <div style="display:flex;flex-direction:column;max-width:80%;">
    ${eyebrowHtml}
    <div style="font-family:'Archivo',sans-serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:${headlineBlock.line_height || 0.88};letter-spacing:${letterSpacing};
      text-transform:uppercase;text-wrap:balance;color:${fg};">${headlineHtml}</div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:baseline;
    border-top:1px solid ${fg};padding-top:${Math.round(height * 0.010)}px;
    font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:${monoPx}px;
    color:${fg};opacity:0.55;letter-spacing:0.14em;text-transform:uppercase;">
    <span>${escapeHtml(bottomLeftChip)}</span><span>${escapeHtml(bottomRightChip)}</span>
  </div>
</div></body></html>`;
}
