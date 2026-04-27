/**
 * api/lib/compositorTemplates/carousel/brutalist/coverCard.js
 *
 * Brutalist — Cover card (role=cover, always index 0).
 *
 * The hook. Full-bleed ground block, all-caps display sans pushed to max
 * impact, single highlight band on the marker word, mono chrome top + bottom,
 * a single "→" swipe hint bottom-right opposite the page counter.
 *
 * This is brutalist single-frame's DNA, tuned for cover duty:
 *   - Headline ratio nudged up — cover earns more impact than interior.
 *   - No body, no CTA. Cover's job is the swipe.
 *   - Page counter (mandatory per CAROUSEL_CONVENTIONS §4.1) bottom-right by default.
 *   - Running footer (optional, §4.2) bottom-left above strap when campaign_slug present.
 *   - Ground = resolveCardGround(cover) → always carouselTheme.palette_lock.ground_primary.
 *
 * Consumes:
 *   - content.headline                (required — strict, auto-fit)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{size_canvas_ratio*, letter_spacing, line_height, weight, emphasis_runs[0]}
 *     * NOTE: per §4.5, headline size is LOCKED to carouselTheme.headline_size_canvas_ratio
 *       across the whole set; plan-level size_canvas_ratio is ignored for carousel.
 *   - plan.image_treatment.{style, background_flood_color}   (same flood→variant rule as single-frame)
 *   - plan.image_url
 *   - plan.logo
 *   - plan._meta.placement_id                                (serial hash input)
 *   - brand.colors, brand.logo_url, brand.brand_name
 *   - placement.dimensions
 *   - carouselTheme.palette_lock.{ground_primary, marker_color}
 *   - carouselTheme.campaign_slug                            (optional running footer)
 *   - carouselTheme.page_counter.{show, position}            (optional overrides)
 *   - cardIndex (always 0 for cover — defensive passthrough)
 *   - totalCards
 *
 * Ignores:
 *   - content.body, content.cta                              (cover carries neither)
 *   - plan.typography.{body, numeric_callout, punchline}
 *   - plan.layout.*                                          (fixed top/middle/bottom split)
 *   - plan.image_treatment.{grade, gradient_wash}            (language identity)
 *   - carouselTheme.palette_lock.ground_rotation             (cover always uses ground_primary)
 *
 * Variant selection: matches single-frame brutalist exactly —
 * `plan.image_treatment.background_flood_color` picks ink_ground / paper_ground
 * / accent_ground. Same fg/markerCol/logo-filter logic.
 */

import { buildHeadFragment } from '../../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
  renderHeadlineWithBand,
  prettifyStrategy,
  renderPageCounter,
  renderRunningFooter,
  resolveCardGround,
} from '../utils.js';

const BAND_HEIGHT_RATIO = 0.45;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function isDarkHex(hex) {
  if (!hex || typeof hex !== 'string') return false;
  const h = hex.replace('#', '');
  if (h.length !== 3 && h.length !== 6) return false;
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
}

function deriveSerial(placementId, headline) {
  const str = `${placementId || ''}|${headline || ''}`;
  const n = Array.from(str).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 10000, 7);
  return String(n).padStart(4, '0');
}

export default function renderBrutalistCover({
  plan,
  brand,
  content,
  placement,
  carouselTheme,
  cardIndex,
  totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // ── ground (§4.4 via resolveCardGround — cover always ground_primary) ──
  const bg = resolveCardGround({
    role: 'cover',
    index: cardIndex,
    carouselTheme,
    colors,
  });

  // ── fg + marker + logo filter, driven by ground (same rule as single-frame) ──
  const bgLower = String(bg).toLowerCase();
  const primaryLower = colors.primary.toLowerCase();
  const paperLower = colors.paper.toLowerCase();

  let fg, markerCol, logoIsOnDark;
  if (bgLower === primaryLower) {
    fg = colors.shadow;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.paper;
    logoIsOnDark = isDarkHex(colors.primary);
  } else if (bgLower === paperLower) {
    fg = colors.shadow;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
    logoIsOnDark = false;
  } else {
    // shadow / default ink ground
    fg = colors.paper;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
    logoIsOnDark = true;
  }

  // ── image layer (same flood rule as single-frame brutalist) ───────────
  const treatmentStyle = plan.image_treatment?.style || 'image_free';
  const hasImage = treatmentStyle !== 'image_free' && !!plan.image_url;

  // ── spacing ────────────────────────────────────────────────────────────
  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.018);

  // ── headline typography — SIZE LOCKED PER §4.5 ─────────────────────────
  const headlineBlock = plan.typography?.headline || {};
  // Cover gets the carousel ratio as a ceiling; brutalist cover can sit at
  // the high end of the lock since its whole job is hook-impact.
  const lockedRatio = clamp(carouselTheme.headline_size_canvas_ratio || 0.12, 0.06, 0.16);
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.04em';
  const headlineLineHeight = headlineBlock.line_height || 0.88;

  const chromeRows = Math.round(height * 0.020) * 2;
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

  // ── eyebrow ────────────────────────────────────────────────────────────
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

  // ── chrome rows ────────────────────────────────────────────────────────
  const monoPx = Math.max(11, Math.round(height * 0.011));
  const serial = deriveSerial(plan._meta?.placement_id, content.headline);
  const topRightChip = `${serial} · COVER`;
  const bottomLeftChip = prettifyStrategy(plan.strategy || 'A DISPATCH');

  // ── logo ───────────────────────────────────────────────────────────────
  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.05,
      width,
      height,
    })};filter:${logoFilter};z-index:4;"/>
  ` : '';

  // ── page counter (§4.1 — mandatory unless explicitly disabled) ─────────
  const pcCfg = carouselTheme.page_counter || {};
  const pcShow = pcCfg.show !== false;
  const pcPosition = pcCfg.position || 'bottom-right';
  const pageCounterHtml = pcShow
    ? renderPageCounter({ index: cardIndex, total: totalCards, position: pcPosition, fg, height, width, pad })
    : '';

  // ── running footer (§4.2 — optional, when campaign_slug present) ───────
  const runningFooterHtml = renderRunningFooter({
    slug: carouselTheme.campaign_slug,
    brand,
    fg,
    width,
    height,
    pad,
  });

  // ── swipe hint — single "→", bottom corner opposite page counter ──────
  // Page counter bottom-right → arrow bottom-left. Page counter top-right → arrow bottom-right.
  const arrowBottomLeft = pcPosition === 'bottom-right';
  const swipeHintHtml = `
    <div style="
      position:absolute;
      ${arrowBottomLeft ? `left:${pad}px;` : `right:${pad}px;`}
      bottom:${pad}px;
      z-index:3;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${Math.max(14, Math.round(height * 0.018))}px;
      letter-spacing:0.1em;
      color:${fg};
      opacity:0.45;
    ">→</div>
  `;

  // ── image stack (when present — same treatment as single-frame brutalist) ──
  const imageStackHtml = hasImage ? `
    <img src="${escapeAttr(plan.image_url)}" alt="" style="
      position:absolute; inset:0;
      width:100%; height:100%;
      object-fit:cover; object-position:center;
      filter:grayscale(1) contrast(0.85) brightness(0.7);
      mix-blend-mode:screen;
      opacity:0.65;
      z-index:1;
    "/>
    <div style="position:absolute; inset:0; background:${bg}; opacity:0.55; z-index:2;"></div>
  ` : '';

  // ── strategy chip top-right (carousel note: COVER marker replaces FYI) ──
  const topRightHtml = `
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
  `;

  // ── bottom strategy chip — brutalist's single-frame bottom row.
  //    For carousel we show it ONLY when no running footer, to avoid stacking.
  const bottomStrategyRow = runningFooterHtml ? '' : `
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
      <span>&nbsp;</span>
    </div>
  `;

  // ── assembly ───────────────────────────────────────────────────────────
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
  ${imageStackHtml}

  ${logoHtml}
  ${topRightHtml}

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

  ${bottomStrategyRow}
  ${runningFooterHtml}
  ${swipeHintHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
