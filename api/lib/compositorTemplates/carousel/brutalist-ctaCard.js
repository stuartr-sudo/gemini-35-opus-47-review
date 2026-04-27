/**
 * api/lib/compositorTemplates/carousel/brutalist/ctaCard.js
 *
 * Brutalist — CTA card (role=cta, always last index when present).
 *
 * The ask. Returns to ground_primary (§4.4). Short prompt above a full-width
 * minus-padding filled button. Brand signoff row in mono beneath.
 *
 * Per CAROUSEL_CONVENTIONS §5 (CTA card):
 *   - Prompt ≤ 60 chars, smaller headline ratio (locked × 0.65 here — brutalist
 *     still wants more impact than quiet/magazine CTAs).
 *   - Button is the visual focus: colors.primary on paper/shadow grounds,
 *     colors.paper on primary ground.
 *   - Brand signoff row centred below button — same mono family as running footer.
 *   - No swipe hint, end of deck.
 *
 * Consumes:
 *   - content.headline                (prompt — required)
 *   - content.cta                     (button text — required; falls back to 'LEARN MORE')
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.cta.{url}                  (href for the button — not visually rendered)
 *   - plan.logo
 *   - plan._meta.placement_id
 *   - brand.colors, brand.logo_url, brand.brand_name
 *   - placement.dimensions
 *   - carouselTheme.{palette_lock, headline_size_canvas_ratio, campaign_slug, page_counter}
 *   - cardIndex, totalCards
 *
 * Ignores:
 *   - content.body (ignored — CTA uses prompt + button only; any body is post-fix)
 *   - plan.image_url / image_treatment (CTA is flood-only)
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

export default function renderBrutalistCta({
  plan, brand, content, placement, carouselTheme, cardIndex, totalCards,
}) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = resolveCardGround({ role: 'cta', index: cardIndex, carouselTheme, colors });

  const bgLower = String(bg).toLowerCase();
  const primaryLower = colors.primary.toLowerCase();
  const paperLower = colors.paper.toLowerCase();

  let fg, markerCol, logoIsOnDark, buttonBg, buttonFg;
  if (bgLower === primaryLower) {
    fg = colors.shadow;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.paper;
    logoIsOnDark = isDarkHex(colors.primary);
    buttonBg = colors.paper; buttonFg = colors.shadow;
  } else if (bgLower === paperLower) {
    fg = colors.shadow;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
    logoIsOnDark = false;
    buttonBg = colors.primary; buttonFg = colors.paper;
  } else {
    fg = colors.paper;
    markerCol = carouselTheme.palette_lock?.marker_color || colors.primary;
    logoIsOnDark = true;
    buttonBg = colors.primary; buttonFg = colors.paper;
  }

  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.022);

  // Headline (prompt) — locked ratio × 0.65 for CTA restraint.
  const lockedRatio = clamp((carouselTheme.headline_size_canvas_ratio || 0.12) * 0.65, 0.05, 0.11);
  const headlineBlock = plan.typography?.headline || {};
  const targetHeadlinePx = Math.round(height * lockedRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.035em';
  const headlineLineHeight = headlineBlock.line_height || 0.95;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: Math.round((width - pad * 2) * 0.9),
    maxLines: 3,
    minSizePx: Math.round(height * 0.040),
  });
  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  // Eyebrow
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
      text-align:center;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // Button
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
      background:${buttonBg};
      color:${buttonFg};
      padding:${buttonPaddingY}px ${buttonPaddingX}px;
      font-family:'Archivo', sans-serif;
      font-weight:800;
      font-size:${buttonPx}px;
      letter-spacing:0.12em;
      text-transform:uppercase;
      box-sizing:border-box;
      min-width:${Math.round(width * 0.55)}px;
      margin:0 auto;
    ">${escapeHtml(ctaLabel)} <span style="opacity:0.7;">→</span></div>
  `;

  // Logo
  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.05,
      width, height,
    })};filter:${logoFilter};z-index:4;"/>
  ` : '';

  // Brand signoff row (centred below button)
  const monoPx = Math.max(11, Math.round(height * 0.012));
  const signoffHtml = `
    <div style="
      margin-top:${gap * 1.5}px;
      text-align:center;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${monoPx}px;
      letter-spacing:0.18em;
      text-transform:uppercase;
      color:${fg};
      opacity:0.7;
    ">${escapeHtml((brand.brand_name || 'brand'))} &nbsp;·&nbsp; ${escapeHtml((brand.brand_name || 'brand').toLowerCase())}.com</div>
  `;

  // Top-right END marker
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
    ">END · ${String(cardIndex + 1).padStart(2, '0')}/${String(totalCards).padStart(2, '0')}</div>
  `;

  // Page counter + running footer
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
  font-family:'Archivo', sans-serif;
  color:${fg};
">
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
      margin-bottom:${gap * 1.6}px;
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
