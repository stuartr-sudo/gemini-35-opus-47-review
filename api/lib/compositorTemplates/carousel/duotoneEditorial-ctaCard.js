/**
 * api/lib/compositorTemplates/carousel/duotoneEditorial/ctaCard.js
 *
 * Duotone Editorial — CTA card (role=cta).
 *
 * Returns to duoDark ground with photo + heavy scrim (0.80 — darker than cover).
 * Short prompt centred, filled button in colors.primary with paper text,
 * brand signoff in mono beneath. The scrim weight here is intentional —
 * CTA wants the button to be the brightest thing on the card.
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

const BAND_HEIGHT_RATIO = 0.45;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

export default function renderDuotoneCta({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  resolveCardGround({ role: 'cta', index: cardIndex, carouselTheme, colors });
  const duotoneDark  = plan.image_treatment?.duotone?.dark_color  || colors.shadow;
  const duotoneLight = plan.image_treatment?.duotone?.light_color || colors.primary;
  const scrimOpacity = clamp(plan.image_treatment?.duotone?.scrim_opacity ?? 0.80, 0, 1);

  const fg = colors.paper;
  const markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;

  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.024);

  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.11) * 0.65, 0.045, 0.10);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 800;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.03em';
  const headlineLineHeight = headlineBlock.line_height || 0.98;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.88),
    maxLines: 3,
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
      opacity:0.82;
      margin-bottom:${gap}px;
      text-align:center;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  const ctaLabel = (content.cta || plan.cta?.label || 'LEARN MORE').toString();
  const buttonPx = Math.max(16, Math.round(height * 0.022));
  const buttonPaddingY = Math.round(height * 0.028);
  const buttonPaddingX = Math.round(width * 0.04);
  const buttonHtml = `
    <div style="
      display:inline-flex;
      align-items:center;
      justify-content:center;
      gap:${Math.round(buttonPx * 0.6)}px;
      background:${colors.primary};
      color:${colors.paper};
      padding:${buttonPaddingY}px ${buttonPaddingX}px;
      font-family:'Archivo', sans-serif;
      font-weight:800;
      font-size:${buttonPx}px;
      letter-spacing:0.12em;
      text-transform:uppercase;
      box-sizing:border-box;
      min-width:${Math.round(width * 0.55)}px;
      margin:0 auto;
    ">${escapeHtml(ctaLabel)} <span style="opacity:0.8;">→</span></div>
  `;

  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.05,
      width, height,
    })};filter:brightness(0) invert(1);z-index:4;"/>
  ` : '';

  const monoPx = Math.max(11, Math.round(height * 0.012));
  const signoffHtml = `
    <div style="
      margin-top:${gap * 1.5}px;
      text-align:center;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.2em;
      text-transform:uppercase;
      color:${fg};
      opacity:0.75;
    ">${escapeHtml(brand.brand_name || 'brand')} &nbsp;·&nbsp; ${escapeHtml((brand.brand_name || 'brand').toLowerCase())}.com</div>
  `;

  const topRightHtml = `
    <div style="
      position:absolute;
      top:${pad}px;
      right:${pad}px;
      z-index:3;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.2em;
      text-transform:uppercase;
      opacity:0.72;
      color:${fg};
    ">END · ${String(cardIndex + 1).padStart(2, '0')}/${String(totalCards).padStart(2, '0')}</div>
  `;

  const imageStack = plan.image_url ? `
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
      opacity:${scrimOpacity};
      z-index:2;
    "></div>
  ` : `<div style="position:absolute; inset:0; background:${duotoneDark}; z-index:1;"></div>`;

  const pcCfg = carouselTheme.page_counter || {};
  const pcShow = pcCfg.show !== false;
  const pageCounterHtml = pcShow
    ? renderPageCounter({ index: cardIndex, total: totalCards, position: 'bottom-left', fg, height, width, pad })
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
  background:${duotoneDark};
  font-family:'Archivo', sans-serif;
  color:${fg};
">
  ${imageStack}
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
    align-items:center;
    overflow:hidden;
    box-sizing:border-box;
    text-align:center;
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
      margin-bottom:${gap * 1.8}px;
      max-width:${Math.round(width * 0.9)}px;
    ">${headlineHtml}</div>
    ${buttonHtml}
    ${signoffHtml}
  </div>

  ${runningFooterHtml}
  ${pageCounterHtml}
</div>
</body>
</html>`;
}
