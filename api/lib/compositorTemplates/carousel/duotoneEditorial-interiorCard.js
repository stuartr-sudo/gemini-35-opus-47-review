/**
 * api/lib/compositorTemplates/carousel/duotoneEditorial/interiorCard.js
 *
 * Duotone Editorial — Interior card (role=interior).
 *
 * Photo-forward substance cards. Same duotone stack as cover but with a
 * lighter scrim (0.35–0.45) so the image reads more. Interior rotation (§4.4)
 * can alternate which brand colour acts as `light_color` — the planner sets
 * this in the card's plan.image_treatment.duotone.light_color.
 *
 * Three variants driven by plan.strategy:
 *   - classic (default)   · headline + body, anchored bottom-left, photo shows
 *   - split               · top 40% photo, bottom 60% flood (duoDark) with type
 *   - stat                · massive numeric_callout punched through a dark block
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

const BAND_HEIGHT_RATIO_HEADLINE = 0.45;
const BAND_HEIGHT_RATIO_BODY     = 0.30;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function selectVariant(plan) {
  const s = plan.strategy || '';
  if (s === 'split_horizontal' || s === 'top_strip') return 'split';
  if (s === 'stat_callout') return 'stat';
  return 'classic';
}

export default function renderDuotoneInterior({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // ground rotation may swap the duotone light colour card-to-card
  resolveCardGround({ role: 'interior', index: cardIndex, carouselTheme, colors });
  const duotoneDark  = plan.image_treatment?.duotone?.dark_color  || colors.shadow;
  const duotoneLight = plan.image_treatment?.duotone?.light_color || colors.primary;
  const scrimOpacity = clamp(plan.image_treatment?.duotone?.scrim_opacity ?? 0.55, 0, 1);

  const fg = colors.paper;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
  const variant = selectVariant(plan);

  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.020);

  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.11) * 0.9, 0.055, 0.14);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 800;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.03em';
  const headlineLineHeight = headlineBlock.line_height || 0.95;

  const bodyBlock = plan.typography?.body || {};
  const bodyPx = Math.max(14, Math.round(height * clamp(bodyBlock.size_canvas_ratio || 0.020, 0.014, 0.028)));
  const bodyLineHeight = bodyBlock.line_height || 1.38;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.92),
    maxLines: 4,
    minSizePx: Math.round(height * 0.040),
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
      opacity:0.82;
      margin-bottom:${gap}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.045,
      width, height,
    })};filter:brightness(0) invert(1);z-index:4;"/>
  ` : '';

  const monoPx = Math.max(11, Math.round(height * 0.011));
  const indexMarkHtml = `
    <div style="
      position:absolute;
      top:${pad}px;
      right:${pad}px;
      z-index:3;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.2em;
      opacity:0.65;
      color:${fg};
    ">${String(cardIndex + 1).padStart(2, '0')} / ${String(totalCards).padStart(2, '0')}</div>
  `;

  const makeImageStack = (opts = {}) => {
    const op = opts.scrim ?? scrimOpacity;
    if (!plan.image_url) {
      return `<div style="position:absolute; inset:0; background:${duotoneDark}; z-index:1;"></div>`;
    }
    return `
      <div style="position:absolute; inset:0; background:${duotoneDark}; z-index:1;"></div>
      <div style="
        position:absolute; inset:0;
        background-image:url('${escapeAttr(plan.image_url)}');
        background-size:cover; background-position:center;
        filter:grayscale(1) contrast(1.1) brightness(0.95);
        mix-blend-mode:screen;
        z-index:2;
      "></div>
      <div style="
        position:absolute; inset:0;
        background:${duotoneLight};
        mix-blend-mode:multiply;
        opacity:0.85;
        z-index:2;
      "></div>
      <div style="
        position:absolute; inset:0;
        background:${duotoneDark};
        opacity:${op};
        z-index:2;
      "></div>
    `;
  };

  const pcCfg = carouselTheme.page_counter || {};
  const pcShow = pcCfg.show !== false;
  const pageCounterHtml = pcShow
    ? renderPageCounter({ index: cardIndex, total: totalCards, position: 'bottom-left', fg, height, width, pad })
    : '';
  const runningFooterHtml = renderRunningFooter({
    slug: carouselTheme.campaign_slug, brand, fg, width, height, pad,
  });

  let body = '';

  if (variant === 'split') {
    body = `
      <div style="position:absolute; inset:0 0 60% 0; overflow:hidden; z-index:1;">
        ${makeImageStack({ scrim: 0.2 })}
      </div>
      <div style="position:absolute; inset:40% 0 0 0; background:${duotoneDark}; z-index:2;"></div>
      ${logoHtml}
      ${indexMarkHtml}
      <div style="
        position:absolute;
        left:${pad}px;
        right:${pad}px;
        top:${Math.round(height * 0.44)}px;
        bottom:${pad * 2}px;
        z-index:3;
        display:flex;
        flex-direction:column;
        justify-content:flex-start;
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
          margin-bottom:${gap * 1.2}px;
        ">${headlineHtml}</div>
        ${bodyHtml ? `
          <div style="
            font-family:'Archivo', sans-serif;
            font-weight:400;
            font-size:${bodyPx}px;
            line-height:${bodyLineHeight};
            color:${fg};
            opacity:0.88;
            max-width:${Math.round(width * 0.85)}px;
            text-wrap:pretty;
          ">${bodyHtml}</div>
        ` : ''}
      </div>
    `;
  } else if (variant === 'stat') {
    const numericBlock = plan.typography?.numeric_callout || {};
    const numericRatio = clamp(numericBlock.size_canvas_ratio || 0.28, 0.15, 0.45);
    const numericText = (content.body && /[\d$€£%]/.test(content.body)) ? content.body.split(/\s+/)[0] : (content.headline.match(/[\$€£]?[\d,.]+[KkMm%]?/)?.[0] || content.headline);
    body = `
      ${makeImageStack({ scrim: 0.75 })}
      ${logoHtml}
      ${indexMarkHtml}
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
      ">
        ${eyebrowHtml}
        <div style="
          font-family:'Archivo', sans-serif;
          font-weight:900;
          font-size:${Math.round(height * numericRatio)}px;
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
          max-width:${Math.round(width * 0.85)}px;
        ">${headlineHtml}</div>
      </div>
    `;
  } else {
    body = `
      ${makeImageStack()}
      ${logoHtml}
      ${indexMarkHtml}
      <div style="
        position:absolute;
        left:${pad}px;
        right:${pad}px;
        bottom:${Math.round(height * 0.12)}px;
        z-index:3;
        display:flex;
        flex-direction:column;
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
          margin-bottom:${gap * 1.2}px;
        ">${headlineHtml}</div>
        ${bodyHtml ? `
          <div style="
            font-family:'Archivo', sans-serif;
            font-weight:400;
            font-size:${bodyPx}px;
            line-height:${bodyLineHeight};
            color:${fg};
            opacity:0.92;
            max-width:${Math.round(width * 0.85)}px;
            text-wrap:pretty;
          ">${bodyHtml}</div>
        ` : ''}
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html>
<head>${head}</head>
<body style="margin:0;padding:0;">
<div style="
  position:relative;
  width:${width}px;
  height:${height}px;
  overflow:hidden;
  background:${duotoneDark};
  font-family:'Archivo', sans-serif;
  color:${fg};
">
  ${body}
  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
