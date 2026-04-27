/**
 * api/lib/compositorTemplates/carousel/magazineCoverPortrait/ctaCard.js
 *
 * Magazine Cover Portrait — CTA card (role=cta).
 *
 * Masthead retained. Short italic serif prompt, restrained filled button,
 * brand signoff in mono beneath. Closes the "issue" feel — this is the
 * back cover address.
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

const BAND_HEIGHT_RATIO = 0.35;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function renderMasthead({ brand, fg, height, issueNo }) {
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
      <span>Back Cover · No. ${escapeHtml(String(issueNo || '12'))}</span>
    </div>
  `;
}

export default function renderMagazineCta({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = resolveCardGround({ role: 'cta', index: cardIndex, carouselTheme, colors });
  const fg = colors.shadow;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;

  const pad = Math.round(Math.min(width, height) * 0.040);
  const gap = Math.round(height * 0.024);

  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.10) * 0.75, 0.045, 0.10);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 700;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.02em';
  const headlineLineHeight = headlineBlock.line_height || 1.05;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.90),
    maxLines: 3,
    minSizePx: Math.round(height * 0.035),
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
      letter-spacing:${eyebrow.letter_spacing || '0.20em'};
      text-transform:${eyebrow.transform || 'uppercase'};
      color:${fg};
      opacity:0.7;
      margin-bottom:${gap}px;
      text-align:center;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const ctaLabel = (content.cta || plan.cta?.label || 'Subscribe').toString();
  const buttonPx = Math.max(14, Math.round(height * 0.020));
  const buttonPaddingY = Math.round(height * 0.024);
  const buttonPaddingX = Math.round(width * 0.05);
  const buttonHtml = `
    <div style="
      display:inline-flex;
      align-items:center;
      justify-content:center;
      gap:${Math.round(buttonPx * 0.7)}px;
      background:${colors.shadow};
      color:${colors.paper};
      padding:${buttonPaddingY}px ${buttonPaddingX}px;
      font-family:'Archivo', sans-serif;
      font-weight:700;
      font-size:${buttonPx}px;
      letter-spacing:0.18em;
      text-transform:uppercase;
      box-sizing:border-box;
      min-width:${Math.round(width * 0.55)}px;
      margin:0 auto;
    ">${escapeHtml(ctaLabel)} <span style="opacity:0.7;">→</span></div>
  `;

  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-right',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.038,
      width, height,
    })};filter:brightness(0);z-index:4;"/>
  ` : '';

  const monoPx = Math.max(11, Math.round(height * 0.011));
  const signoffHtml = `
    <div style="
      margin-top:${gap * 1.6}px;
      text-align:center;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.22em;
      text-transform:uppercase;
      color:${fg};
      opacity:0.65;
    ">${escapeHtml(brand.brand_name || 'brand')} &nbsp;·&nbsp; ${escapeHtml((brand.brand_name || 'brand').toLowerCase())}.com</div>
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
    ${renderMasthead({ brand, fg, height, issueNo })}
  </div>

  ${logoHtml}

  <div style="
    position:absolute;
    left:${pad}px;
    right:${pad}px;
    top:${Math.round(pad * 3.5)}px;
    bottom:${Math.round(pad * 4)}px;
    z-index:3;
    display:flex;
    flex-direction:column;
    justify-content:center;
    align-items:center;
    overflow:hidden;
    box-sizing:border-box;
    text-align:center;
  ">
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
      margin-bottom:${gap * 1.8}px;
      max-width:${Math.round(width * 0.88)}px;
    ">${headlineHtml}</div>
    ${buttonHtml}
    ${signoffHtml}
  </div>

  <div style="
    position:absolute;
    bottom:${pad}px;
    left:${pad}px;
    right:${pad}px;
    z-index:3;
    border-top:1px solid ${fg};
    padding-top:${Math.round(height * 0.008)}px;
    font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size:${monoPx}px;
    letter-spacing:0.18em;
    text-transform:uppercase;
    color:${fg};
    opacity:0.7;
    display:flex;
    justify-content:space-between;
  ">
    <span>Fin.</span>
    <span>${escapeHtml((brand.brand_name || 'brand').toLowerCase())}.com</span>
  </div>

  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
