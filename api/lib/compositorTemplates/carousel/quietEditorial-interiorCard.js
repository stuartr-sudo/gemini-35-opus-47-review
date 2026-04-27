/**
 * api/lib/compositorTemplates/carousel/quietEditorial/interiorCard.js
 *
 * Quiet Editorial — Interior card (role=interior).
 *
 * A page of the issue. Serif headline, optional body paragraph in serif regular.
 * No index mark (quiet earns identity by restraint — skip the mark, per §5).
 * Three variants driven by plan.strategy:
 *   - classic (default)   · headline + body paragraph, centred stack
 *   - list                · short numbered list, serif numerals, hairline rules
 *   - quote               · large italic pull-quote with byline
 *
 * Ground is LOCKED to paper across all cards (§7). No rotation.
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

const BAND_HEIGHT_RATIO_HEADLINE = 0.30;
const BAND_HEIGHT_RATIO_BODY     = 0.22;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function selectVariant(plan) {
  const s = plan.strategy || '';
  if (s === 'numbered_list') return 'list';
  if (s === 'pull_quote')    return 'quote';
  return 'classic';
}

export default function renderQuietInterior({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = resolveCardGround({ role: 'interior', index: cardIndex, carouselTheme, colors });
  const fg = colors.shadow;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
  const variant = selectVariant(plan);

  const pad = Math.round(Math.min(width, height) * 0.068);
  const gap = Math.round(height * 0.02);

  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.09) * 0.85, 0.045, 0.10);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 400;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.02em';
  const headlineLineHeight = headlineBlock.line_height || 1.08;

  const bodyBlock = plan.typography?.body || {};
  const bodyPx = Math.max(14, Math.round(height * clamp(bodyBlock.size_canvas_ratio || 0.020, 0.014, 0.028)));
  const bodyLineHeight = bodyBlock.line_height || 1.55;
  const bodyMaxWidthRatio = clamp(bodyBlock.max_width_canvas_ratio || 0.70, 0.3, 0.95);

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.88),
    maxLines: 4,
    minSizePx: Math.round(height * 0.035),
  });
  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_HEADLINE,
  });
  const bodyEmphasis = (bodyBlock.emphasis_runs || [])[0];
  const bodyHtml = content.body ? renderHeadlineWithBand({
    text: content.body,
    emphasisRun: bodyEmphasis,
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO_BODY,
  }) : '';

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
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.038,
      width, height,
    })};filter:brightness(0);z-index:4;"/>
  ` : '';

  let contentInner = '';

  if (variant === 'list') {
    const rawItems = (content.body || '').split(' · ').map(s => s.trim()).filter(Boolean).slice(0, 5);
    const itemPx = Math.max(14, Math.round(height * 0.022));
    const numPx  = Math.max(18, Math.round(height * 0.028));
    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Fraunces', serif;
        font-style:italic;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-wrap:balance;
        color:${fg};
        margin-bottom:${gap * 2}px;
        max-width:${Math.round(width * 0.82)}px;
      ">${headlineHtml}</div>
      <div style="display:flex; flex-direction:column; gap:${Math.round(gap)}px; max-width:${Math.round(width * 0.78)}px;">
        ${rawItems.map((txt, i) => `
          <div style="display:flex; align-items:baseline; gap:${gap}px; border-top:1px solid ${fg}; opacity:1; padding-top:${Math.round(gap * 0.6)}px; color:${fg};">
            <span style="
              font-family:'Fraunces', serif;
              font-style:italic;
              font-weight:400;
              font-size:${numPx}px;
              min-width:${Math.round(numPx * 1.6)}px;
              opacity:0.55;
            ">${String(i + 1).padStart(2, '0')}</span>
            <span style="
              font-family:'Fraunces', serif;
              font-weight:400;
              font-size:${itemPx}px;
              line-height:1.45;
              text-wrap:balance;
            ">${escapeHtml(txt)}</span>
          </div>
        `).join('')}
      </div>
    `;
  } else if (variant === 'quote') {
    const quotePx = Math.round(targetHeadlinePx * 1.15);
    const quoteFit = fitTextToBox({
      text: content.body || content.headline,
      fontFamily: 'Fraunces',
      fontWeight: 400,
      letterSpacing: '-0.02em',
      targetSizePx: quotePx,
      boxWidthPx: Math.round((width - pad * 2) * 0.85),
      maxLines: 6,
      minSizePx: Math.round(height * 0.035),
    });
    const quoteHtml = renderHeadlineWithBand({
      text: content.body || content.headline,
      emphasisRun: bodyEmphasis || headlineBlock.emphasis_runs?.[0],
      bandColor: markerCol,
      bandHeightRatio: BAND_HEIGHT_RATIO_HEADLINE,
    });
    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Fraunces', serif;
        font-style:italic;
        font-weight:400;
        font-size:${quoteFit.sizePx}px;
        line-height:1.2;
        letter-spacing:-0.02em;
        text-wrap:balance;
        color:${fg};
        max-width:${Math.round(width * 0.80)}px;
        margin-bottom:${gap * 1.4}px;
      ">&ldquo;${quoteHtml}&rdquo;</div>
      <div style="
        font-family:'Archivo', sans-serif;
        font-size:${Math.max(11, Math.round(height * 0.012))}px;
        letter-spacing:0.22em;
        text-transform:uppercase;
        color:${fg};
        opacity:0.55;
      ">— ${escapeHtml(content.headline)}</div>
    `;
  } else {
    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Fraunces', serif;
        font-style:italic;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-wrap:balance;
        color:${fg};
        margin-bottom:${gap * 1.6}px;
        max-width:${Math.round(width * 0.82)}px;
      ">${headlineHtml}</div>
      ${bodyHtml ? `
        <div style="
          font-family:'Fraunces', serif;
          font-weight:400;
          font-size:${bodyPx}px;
          line-height:${bodyLineHeight};
          color:${fg};
          opacity:0.85;
          max-width:${Math.round(width * bodyMaxWidthRatio)}px;
          text-wrap:pretty;
        ">${bodyHtml}</div>
      ` : ''}
    `;
  }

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
  ">${contentInner}</div>

  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
