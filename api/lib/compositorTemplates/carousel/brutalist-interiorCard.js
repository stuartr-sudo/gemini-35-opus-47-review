/**
 * api/lib/compositorTemplates/carousel/brutalist/interiorCard.js
 *
 * Brutalist — Interior card (role=interior, index 1..N-2 or 1..N-1 when no CTA).
 *
 * Substance. One idea per card. This is where brutalist's ground rotation
 * earns its keep — interior 1 ink, interior 2 paper, interior 3 accent,
 * interior 4 ink. Rhythm without chaos.
 *
 * Four strategy-driven variants (per CAROUSEL_CONVENTIONS §5.2):
 *   - list       (plan.strategy === 'numbered_list')    · numbered rows, body split on " · " up to 4 items
 *   - quote      (plan.strategy === 'pull_quote')       · oversized serif-ish blockquote, mono attribution
 *   - stat       (plan.strategy === 'stat_callout')     · massive numeric_callout + supporting headline beneath
 *   - classic    (default / any other strategy)         · headline + body paragraph, brutalist single-frame anatomy
 *
 * Carousel-specific contract:
 *   - Ground via resolveCardGround({role:'interior', index}) — rotates through ground_rotation.
 *   - Headline ratio locked to carouselTheme.headline_size_canvas_ratio (§4.5),
 *     but interior gets 0.9× multiplier — cover earns more impact than substance cards.
 *   - Index mark top-right (`04 / 07` mono) — brutalist has the "mark" idiom so this is kept.
 *     Page counter bottom-right carries the same info; the top mark is the language,
 *     the bottom counter is the continuity. Yes they're redundant — that's the point for brutalist.
 *   - Body rendered in all cases except `stat` (stat's body is the digit).
 *
 * Consumes:
 *   - content.headline
 *   - content.body                                  (required except for `stat` variant)
 *   - plan.strategy                                 (variant selector)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.typography.body.{size_canvas_ratio, line_height, max_width_canvas_ratio, emphasis_runs}
 *   - plan.typography.numeric_callout               (stat variant only — size_canvas_ratio, weight)
 *   - plan.image_treatment.{style, background_flood_color}
 *   - plan.image_url                                (optional — interior may include a photo)
 *   - plan.logo
 *   - plan._meta.placement_id
 *   - brand.colors, brand.logo_url
 *   - placement.dimensions
 *   - carouselTheme.{palette_lock, headline_size_canvas_ratio, campaign_slug, page_counter}
 *   - cardIndex, totalCards
 *
 * Ignores:
 *   - content.cta                                   (interior never carries CTA)
 *   - plan.layout.*                                 (fixed per variant)
 *   - plan.image_treatment.{grade, gradient_wash}
 *
 * Note on body.emphasis_runs: interior passes them through renderHeadlineWithBand
 * with a REDUCED band height (0.30) since body type doesn't want the 45% shout —
 * it'd overwhelm the reading flow. Same helper, different ratio.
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

const BAND_HEIGHT_RATIO_HEADLINE = 0.45;
const BAND_HEIGHT_RATIO_BODY     = 0.30;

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

function selectVariant(plan) {
  const s = plan.strategy || '';
  if (s === 'numbered_list') return 'list';
  if (s === 'pull_quote')    return 'quote';
  if (s === 'stat_callout')  return 'stat';
  return 'classic';
}

// Resolve fg + markerCol + logoIsOnDark from the ground colour. Shared logic
// with cover — same rule, different ground source.
function resolveInkFromGround(bg, colors, markerOverride) {
  const bgLower = String(bg).toLowerCase();
  const primaryLower = colors.primary.toLowerCase();
  const paperLower = colors.paper.toLowerCase();

  if (bgLower === primaryLower) {
    return { fg: colors.shadow, markerCol: markerOverride || colors.paper, logoIsOnDark: isDarkHex(colors.primary) };
  }
  if (bgLower === paperLower) {
    return { fg: colors.shadow, markerCol: markerOverride || colors.primary, logoIsOnDark: false };
  }
  return { fg: colors.paper, markerCol: markerOverride || colors.primary, logoIsOnDark: true };
}

export default function renderBrutalistInterior({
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

  // ── ground via §4.4 — interior rotates through ground_rotation when present ──
  const bg = resolveCardGround({
    role: 'interior',
    index: cardIndex,
    carouselTheme,
    colors,
  });

  const markerOverride = carouselTheme.palette_lock?.marker_color;
  const { fg, markerCol, logoIsOnDark } = resolveInkFromGround(bg, colors, markerOverride);

  const variant = selectVariant(plan);

  // ── spacing ────────────────────────────────────────────────────────────
  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.018);

  // ── typography resolve ────────────────────────────────────────────────
  // Interior headline = locked ratio × 0.9 — substance, not hook.
  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.12) * 0.9, 0.055, 0.14);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.035em';
  const headlineLineHeight = headlineBlock.line_height || 0.9;

  const bodyBlock = plan.typography?.body || {};
  const bodyPx = Math.max(14, Math.round(height * clamp(bodyBlock.size_canvas_ratio || 0.020, 0.014, 0.030)));
  const bodyLineHeight = bodyBlock.line_height || 1.35;
  const bodyMaxWidthRatio = clamp(bodyBlock.max_width_canvas_ratio || 0.85, 0.15, 1.0);

  // ── logo ──────────────────────────────────────────────────────────────
  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.045,
      width,
      height,
    })};filter:${logoFilter};z-index:4;"/>
  ` : '';

  // ── index mark top-right (brutalist idiom) ──────────────────────────
  const monoPx = Math.max(11, Math.round(height * 0.011));
  const indexMarkHtml = `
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
    ">${String(cardIndex + 1).padStart(2, '0')} / ${String(totalCards).padStart(2, '0')}</div>
  `;

  // ── chrome (page counter + running footer + optional bottom strategy row) ──
  const pcCfg = carouselTheme.page_counter || {};
  const pcShow = pcCfg.show !== false;
  const pcPosition = pcCfg.position || 'bottom-right';
  const pageCounterHtml = pcShow
    ? renderPageCounter({ index: cardIndex, total: totalCards, position: pcPosition, fg, height, width, pad })
    : '';

  const runningFooterHtml = renderRunningFooter({
    slug: carouselTheme.campaign_slug,
    brand,
    fg,
    width,
    height,
    pad,
  });

  // ── eyebrow ───────────────────────────────────────────────────────────
  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.013, 0.010, 0.020)) : 0;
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

  // ── headline html (all variants except stat reuse this) ───────────────
  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.95),
    maxLines: 4,
    minSizePx: Math.round(height * 0.045),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_HEADLINE,
  });

  // ── body html (passed through band renderer for inline emphasis) ──────
  const bodyEmphasis = (bodyBlock.emphasis_runs || [])[0];
  const bodyHtml = content.body ? renderHeadlineWithBand({
    text: content.body,
    emphasisRun: bodyEmphasis,
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_BODY,
  }) : '';

  // ─────────────────────────────────────────────────────────────────────
  // Variant bodies
  // ─────────────────────────────────────────────────────────────────────
  let contentInner = '';

  if (variant === 'list') {
    const rawItems = (content.body || '').split(' · ').map(s => s.trim()).filter(Boolean).slice(0, 4);
    const itemPx = Math.max(14, Math.round(height * 0.022));
    const numPx  = Math.max(18, Math.round(height * 0.030));

    contentInner = `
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
        margin-bottom:${gap * 1.6}px;
      ">${headlineHtml}</div>
      <div style="display:flex; flex-direction:column; gap:${Math.round(gap * 0.8)}px; border-top:1px solid ${fg}; padding-top:${gap}px;">
        ${rawItems.map((txt, i) => `
          <div style="display:flex; align-items:baseline; gap:${gap}px; color:${fg};">
            <span style="
              font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
              font-weight:700;
              font-size:${numPx}px;
              line-height:1;
              min-width:${Math.round(numPx * 1.8)}px;
              letter-spacing:0.05em;
              opacity:0.85;
            ">${String(i + 1).padStart(2, '0')}</span>
            <span style="
              font-family:'Archivo', sans-serif;
              font-weight:500;
              font-size:${itemPx}px;
              line-height:1.35;
              text-wrap:balance;
            ">${escapeHtml(txt)}</span>
          </div>
        `).join('')}
      </div>
    `;
  } else if (variant === 'quote') {
    const quotePx = Math.round(targetHeadlinePx * 1.1);
    const quoteFit = fitTextToBox({
      text: content.body || content.headline,
      fontFamily: 'Archivo',
      fontWeight: 700,
      letterSpacing: '-0.025em',
      targetSizePx: quotePx,
      boxWidthPx: Math.round((width - pad * 2) * 0.95),
      maxLines: 5,
      minSizePx: Math.round(height * 0.045),
    });
    const quoteBodyHtml = renderHeadlineWithBand({
      text: content.body || content.headline,
      emphasisRun: bodyEmphasis || headlineBlock.emphasis_runs?.[0],
      bandColor: markerCol,
      bandHeightRatio: BAND_HEIGHT_RATIO_HEADLINE,
    });

    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
        font-size:${Math.max(20, Math.round(height * 0.040))}px;
        line-height:1;
        color:${fg};
        opacity:0.3;
        margin-bottom:${gap * 0.5}px;
      ">"</div>
      <div style="
        font-family:'Archivo', sans-serif;
        font-weight:700;
        font-size:${quoteFit.sizePx}px;
        line-height:1.05;
        letter-spacing:-0.025em;
        text-wrap:balance;
        color:${fg};
        margin-bottom:${gap * 1.4}px;
      ">${quoteBodyHtml}</div>
      <div style="
        width:${Math.round(width * 0.12)}px;
        height:2px;
        background:${fg};
        opacity:0.6;
        margin-bottom:${gap * 0.6}px;
      "></div>
      <div style="
        font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
        font-size:${monoPx}px;
        letter-spacing:0.18em;
        text-transform:uppercase;
        color:${fg};
        opacity:0.6;
      ">${escapeHtml(content.headline)}</div>
    `;
  } else if (variant === 'stat') {
    const numericBlock = plan.typography?.numeric_callout || {};
    const numericRatio = clamp(numericBlock.size_canvas_ratio || 0.25, 0.15, 0.40);
    const numericText = (content.body && /[\d$€£%]/.test(content.body)) ? content.body.split(/\s+/)[0] : (content.headline.match(/[\$€£]?[\d,.]+[KkMm%]?/)?.[0] || content.headline);
    // Auto-fit numeric so long strings ($42,500 etc) don't overflow — matches
    // the fit pattern used by classic/list/quote variants for consistency.
    const numericFit = fitTextToBox({
      text: numericText,
      fontFamily: 'Archivo',
      fontWeight: numericBlock.weight || 900,
      letterSpacing: '-0.05em',
      targetSizePx: Math.round(height * numericRatio),
      boxWidthPx: Math.round((width - pad * 2) * 0.95),
      maxLines: 1,
      minSizePx: Math.round(height * 0.08),
    });

    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Archivo', sans-serif;
        font-weight:${numericBlock.weight || 900};
        font-size:${numericFit.sizePx}px;
        line-height:0.85;
        letter-spacing:-0.05em;
        color:${markerCol};
        margin-bottom:${gap * 1.2}px;
        text-wrap:balance;
      ">${escapeHtml(numericText)}</div>
      <div style="
        font-family:'Archivo', sans-serif;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-transform:uppercase;
        text-wrap:balance;
        color:${fg};
        max-width:${Math.round(width * bodyMaxWidthRatio)}px;
      ">${headlineHtml}</div>
    `;
  } else {
    // classic — headline + body paragraph
    contentInner = `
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
        margin-bottom:${gap * 1.4}px;
      ">${headlineHtml}</div>
      ${bodyHtml ? `
        <div style="
          font-family:'Archivo', sans-serif;
          font-weight:400;
          font-size:${bodyPx}px;
          line-height:${bodyLineHeight};
          color:${fg};
          opacity:0.88;
          max-width:${Math.round(width * bodyMaxWidthRatio)}px;
          text-wrap:pretty;
        ">${bodyHtml}</div>
      ` : ''}
    `;
  }

  // ── optional bottom strategy row (suppressed when running footer present) ──
  const bottomStrategyRow = runningFooterHtml ? '' : `
    <div style="
      position:absolute;
      left:${pad}px;
      right:${pad}px;
      bottom:${pad}px;
      z-index:3;
      padding-top:${Math.round(height * 0.008)}px;
      border-top:1px solid ${fg};
      opacity:0.55;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.14em;
      text-transform:uppercase;
      color:${fg};
    ">${escapeHtml(prettifyStrategy(plan.strategy || 'A NOTE'))}</div>
  `;

  // ── image (optional; interior may carry a photo, same treatment as single-frame) ──
  const treatmentStyle = plan.image_treatment?.style || 'image_free';
  const hasImage = treatmentStyle !== 'image_free' && !!plan.image_url;
  const imageStackHtml = hasImage ? `
    <img src="${escapeAttr(plan.image_url)}" alt="" style="
      position:absolute; inset:0;
      width:100%; height:100%;
      object-fit:cover; object-position:center;
      filter:grayscale(1) contrast(0.85) brightness(0.7);
      mix-blend-mode:screen;
      opacity:0.55;
      z-index:1;
    "/>
    <div style="position:absolute; inset:0; background:${bg}; opacity:0.62; z-index:2;"></div>
  ` : '';

  // ── content block bounds ───────────────────────────────────────────────
  // Reserve vertical space for chrome rows (top mark + bottom strategy/footer/counter).
  const reservedTop = pad + Math.round(height * 0.025);
  const reservedBottom = pad + Math.round(height * 0.035);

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
  ${indexMarkHtml}

  <div style="
    position:absolute;
    left:${pad}px;
    right:${pad}px;
    top:${reservedTop + pad}px;
    bottom:${reservedBottom + pad}px;
    z-index:3;
    display:flex;
    flex-direction:column;
    justify-content:center;
    overflow:hidden;
    box-sizing:border-box;
  ">${contentInner}</div>

  ${bottomStrategyRow}
  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
