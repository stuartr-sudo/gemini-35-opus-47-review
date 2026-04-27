/**
 * api/lib/compositorTemplates/carousel/quietEditorial/coverCard.js
 *
 * Quiet Editorial — Cover card (role=cover).
 *
 * Pure typography on paper. Serif display, generous white space, marker band
 * at 30% height (annotation, not shout). The cover's job here is to invite —
 * not to demand. Swipe hint is a lowercase "→ more" in mono, not a glyph alone.
 *
 * Per CAROUSEL_CONVENTIONS §7: quiet ALWAYS grounds to paper. No rotation.
 * Every card is a page of the same issue.
 *
 * Consumes:
 *   - content.headline                (required)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.logo
 *   - brand.colors, brand.logo_url, brand.brand_name
 *   - placement.dimensions
 *   - carouselTheme.{palette_lock, headline_size_canvas_ratio, campaign_slug, page_counter}
 *   - cardIndex, totalCards
 *
 * Ignores:
 *   - content.body, content.cta
 *   - plan.image_url / image_treatment (quiet is image_free always)
 *   - plan.layout.*
 */

import { buildHeadFragment } from '../../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
  renderHeadlineWithBand,
  renderPageCounter,
  renderRunningFooter,
  resolveCardGround,
} from '../utils.js';

const BAND_HEIGHT_RATIO = 0.30;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

export default function renderQuietCover({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = resolveCardGround({ role: 'cover', index: cardIndex, carouselTheme, colors });
  const fg = colors.shadow;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;

  const pad = Math.round(Math.min(width, height) * 0.068);
  const gap = Math.round(height * 0.02);

  // Quiet runs at the LOW end of the locked ratio — restraint is the identity.
  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.09) * 0.95, 0.055, 0.11);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 400;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.02em';
  const headlineLineHeight = headlineBlock.line_height || 1.05;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.88),
    maxLines: 5,
    minSizePx: Math.round(height * 0.040),
  });
  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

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
      opacity:0.55;
      margin-bottom:${gap * 1.2}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.040,
      width, height,
    })};filter:brightness(0);z-index:4;"/>
  ` : '';

  const monoPx = Math.max(10, Math.round(height * 0.011));
  const swipeHintHtml = `
    <div style="
      position:absolute;
      left:${pad}px;
      bottom:${pad}px;
      z-index:3;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.18em;
      text-transform:lowercase;
      color:${fg};
      opacity:0.5;
    ">read on →</div>
  `;

  const pcCfg = carouselTheme.page_counter || {};
  const pcShow = pcCfg.show !== false;
  const pcPosition = pcCfg.position || 'bottom-right';
  const pageCounterHtml = pcShow
    ? renderPageCounter({ index: cardIndex, total: totalCards, position: pcPosition, fg, height, width, pad })
    : '';
  const runningFooterHtml = renderRunningFooter({
    slug: carouselTheme.campaign_slug, brand, fg, width, height, pad,
  });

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
  font-family:'Fraunces', serif;
  color:${fg};
">
  ${logoHtml}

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
    align-items:center;
    text-align:center;
    overflow:hidden;
    box-sizing:border-box;
  ">
    ${eyebrowHtml}
    <div style="
      font-family:'Fraunces', serif;
      font-weight:${headlineWeight};
      font-style:italic;
      font-size:${headlineFit.sizePx}px;
      line-height:${headlineLineHeight};
      letter-spacing:${headlineLetterSpacing};
      text-wrap:balance;
      color:${fg};
      max-width:${Math.round(width * 0.82)}px;
    ">${headlineHtml}</div>
  </div>

  ${swipeHintHtml}
  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
