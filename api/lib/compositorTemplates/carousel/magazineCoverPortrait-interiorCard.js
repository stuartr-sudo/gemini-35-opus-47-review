/**
 * api/lib/compositorTemplates/carousel/magazineCoverPortrait/interiorCard.js
 *
 * Magazine Cover Portrait — Interior card (role=interior).
 *
 * Masthead retained on every interior (continuity). Variants via plan.strategy:
 *   - classic (default)   · headline + body paragraph, left-aligned with drop-cap option
 *   - two_column          · headline top, dropcap body in single column beneath (portrait-safe)
 *   - pull_quote          · big italic pull-quote with left rule + byline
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

const BAND_HEIGHT_RATIO_HEADLINE = 0.35;
const BAND_HEIGHT_RATIO_BODY     = 0.25;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function selectVariant(plan) {
  const s = plan.strategy || '';
  if (s === 'pull_quote') return 'pull_quote';
  if (s === 'two_column' || s === 'dropcap') return 'two_column';
  return 'classic';
}

function renderMasthead({ brand, fg, height, issueNo, cardIndex, totalCards }) {
  const monoPx = Math.max(11, Math.round(height * 0.011));
  return `
    <div style="
      display:flex;
      justify-content:space-between;
      align-items:center;
      border-top:2px solid ${fg};
      border-bottom:1px solid ${fg};
      padding:${Math.round(height * 0.010)}px 0;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      color:${fg};
      letter-spacing:0.22em;
      text-transform:uppercase;
    ">
      <span>${escapeHtml(brand.brand_name || 'brand')} · Dispatch</span>
      <span>Page ${cardIndex + 1} · No. ${escapeHtml(String(issueNo || '12'))}</span>
    </div>
  `;
}

export default function renderMagazineInterior({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = resolveCardGround({ role: 'interior', index: cardIndex, carouselTheme, colors });
  const fg = colors.shadow;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
  const variant = selectVariant(plan);

  const pad = Math.round(Math.min(width, height) * 0.040);
  const gap = Math.round(height * 0.020);

  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.10) * 0.85, 0.045, 0.12);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.03em';
  const headlineLineHeight = headlineBlock.line_height || 0.95;

  const bodyBlock = plan.typography?.body || {};
  const bodyPx = Math.max(14, Math.round(height * clamp(bodyBlock.size_canvas_ratio || 0.020, 0.014, 0.028)));
  const bodyLineHeight = bodyBlock.line_height || 1.5;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.94),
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
      letter-spacing:${eyebrow.letter_spacing || '0.20em'};
      text-transform:${eyebrow.transform || 'uppercase'};
      color:${fg};
      opacity:0.7;
      margin-bottom:${gap * 0.8}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-right',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.035,
      width, height,
    })};filter:brightness(0);z-index:4;"/>
  ` : '';

  let contentInner = '';

  if (variant === 'two_column') {
    const firstChar = (content.body || content.headline).trim().charAt(0) || 'T';
    const restBody = (content.body || '').trim().slice(1);
    const dropCapPx = Math.round(bodyPx * 4.5);
    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Fraunces', serif;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-wrap:balance;
        color:${fg};
        margin-bottom:${gap * 1.4}px;
        text-align:left;
      ">${headlineHtml}</div>
      ${content.body ? `
        <div style="
          font-family:'Fraunces', serif;
          font-weight:400;
          font-size:${bodyPx}px;
          line-height:${bodyLineHeight};
          color:${fg};
          opacity:0.92;
          text-wrap:pretty;
          max-width:${Math.round(width * 0.9)}px;
        ">
          <span style="
            float:left;
            font-family:'Fraunces', serif;
            font-weight:900;
            font-size:${dropCapPx}px;
            line-height:0.85;
            padding:${Math.round(bodyPx * 0.2)}px ${Math.round(bodyPx * 0.35)}px 0 0;
            color:${markerCol};
          ">${escapeHtml(firstChar)}</span>${escapeHtml(restBody)}
        </div>
      ` : ''}
    `;
  } else if (variant === 'pull_quote') {
    const quotePx = Math.round(targetHeadlinePx * 1.1);
    const quoteFit = fitTextToBox({
      text: content.body || content.headline,
      fontFamily: 'Fraunces',
      fontWeight: 400,
      letterSpacing: '-0.02em',
      targetSizePx: quotePx,
      boxWidthPx: Math.round((width - pad * 2) * 0.90),
      maxLines: 5,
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
        display:flex;
        gap:${gap}px;
        align-items:stretch;
      ">
        <div style="
          width:3px;
          background:${markerCol};
          flex-shrink:0;
        "></div>
        <div style="flex:1;">
          <div style="
            font-family:'Fraunces', serif;
            font-style:italic;
            font-weight:400;
            font-size:${quoteFit.sizePx}px;
            line-height:1.15;
            letter-spacing:-0.02em;
            text-wrap:balance;
            color:${fg};
            margin-bottom:${gap}px;
          ">&ldquo;${quoteHtml}&rdquo;</div>
          <div style="
            font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
            font-size:${Math.max(11, Math.round(height * 0.012))}px;
            letter-spacing:0.22em;
            text-transform:uppercase;
            color:${fg};
            opacity:0.65;
          ">— ${escapeHtml(content.headline)}</div>
        </div>
      </div>
    `;
  } else {
    contentInner = `
      ${eyebrowHtml}
      <div style="
        font-family:'Fraunces', serif;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-wrap:balance;
        color:${fg};
        margin-bottom:${gap * 1.4}px;
      ">${headlineHtml}</div>
      ${bodyHtml ? `
        <div style="
          font-family:'Fraunces', serif;
          font-weight:400;
          font-size:${bodyPx}px;
          line-height:${bodyLineHeight};
          color:${fg};
          opacity:0.90;
          max-width:${Math.round(width * 0.9)}px;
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
  const issueNo = plan._meta?.issue_number || '12';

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
  <div style="
    position:absolute;
    top:${pad}px;
    left:${pad}px;
    right:${pad}px;
    z-index:3;
  ">
    ${renderMasthead({ brand, fg, height, issueNo, cardIndex, totalCards })}
  </div>

  ${logoHtml}

  <div style="
    position:absolute;
    left:${pad}px;
    right:${pad}px;
    top:${Math.round(pad * 3.5)}px;
    bottom:${Math.round(pad * 3)}px;
    z-index:3;
    display:flex;
    flex-direction:column;
    justify-content:center;
    overflow:hidden;
    box-sizing:border-box;
  ">${contentInner}</div>

  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
