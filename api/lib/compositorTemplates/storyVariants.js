/**
 * api/lib/compositorTemplates/storyVariants.js
 *
 * Story-native (9:16) layout variants — for Meta Stories/Reels and TikTok.
 *
 * The four language files (brutalist/quiet/duotone/magazine) render any
 * placement size by scaling pad and type off `min(width,height)`. That works
 * great for 4:5, 1:1, and 1.91:1. It does NOT work for 9:16 because stories
 * have platform chrome we must avoid:
 *
 *   - Top ~14% of canvas: story progress bar, username, close button
 *   - Bottom ~16% of canvas: reply field (Meta) or action column (TikTok)
 *   - Right ~12% (TikTok only): like/comment/share/music action rail
 *
 * Content placed inside those zones gets covered by platform UI. The three
 * language files render headlines centred in the full canvas — which is a
 * story-chrome collision on 1080×1920.
 *
 * This module provides three Story-native variants selected by
 * `plan.layout.variant`:
 *
 *   | variant              | visual reference                         | uses language |
 *   |----------------------|------------------------------------------|---------------|
 *   | 'story_duotone_hook' | Duotone photo, lower-third type          | duotone       |
 *   | 'story_brutalist'    | Full colour block, no photo              | brutalist     |
 *   | 'story_tiktok'       | Duotone photo, right-rail safe caption   | duotone       |
 *
 * Each variant is a thin wrapper that defines the story-safe content box, then
 * delegates type rendering to the parent language's renderer with an override
 * for the content region. The parent language owns color choice, marker
 * treatment, eyebrow styling, font weights — everything aesthetic.
 *
 * Consumes:
 *   - content.headline, content.eyebrow       (required / optional)
 *   - plan.layout.variant                     (selector — see table above)
 *   - plan.typography.{eyebrow, headline}     (same shape as language files)
 *   - plan.image_url, plan.image_treatment    (variant-dependent — see below)
 *   - plan.logo, brand.*, placement.dimensions
 *
 * Ignores:
 *   - plan.cta, plan.typography.body          (stories are awareness-only)
 *   - plan.image_treatment.grade              (variant-specific filters are fixed)
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO = 0.45;

// Story safe zones expressed as canvas ratios (NOT pixels — scale with placement).
// These are the empirically tested bounds for Meta Stories + Reels. Tighter than
// the official safe zones so content has breathing room from platform gradients.
const STORY_SAFE = {
  top_ratio:    0.14,  // 14% — above = story bar collision zone
  bottom_ratio: 0.16,  // 16% — below = reply field / CTA sticker zone
};

const TIKTOK_SAFE = {
  top_ratio:    0.08,  // TikTok top chrome is lighter
  bottom_ratio: 0.14,  // leave room for caption/handle
  right_ratio:  0.13,  // right action column
};

// ─── helpers (shared with language files — duplicated here so this module
// is a drop-in without cross-file imports beyond utils.js) ─────────────────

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

// Build the duotone stack (two stacked layers + optional scrim) used by the
// 'story_duotone_hook' and 'story_tiktok' variants. Mirrors duotoneEditorial.js.
function renderDuotoneImageStack({ imageUrl, darkColor, lightColor, scrimOpacity, scrimColor }) {
  return `
    <img src="${escapeAttr(imageUrl)}" style="
      position:absolute; inset:0;
      width:100%; height:100%;
      object-fit:cover; object-position:center;
      filter:grayscale(1) contrast(1.1) brightness(0.95);
      z-index:1;
    "/>
    <div style="
      position:absolute; inset:0;
      background:${darkColor};
      mix-blend-mode:lighten;
      z-index:1;
    "></div>
    <div style="
      position:absolute; inset:0;
      background:${lightColor};
      mix-blend-mode:multiply;
      opacity:0.92;
      z-index:1;
    "></div>
    <div style="
      position:absolute; inset:0;
      background:linear-gradient(to top, ${scrimColor} 0%, ${scrimColor} 20%, transparent 60%);
      opacity:${scrimOpacity};
      z-index:2;
    "></div>
  `;
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN ENTRY
// ═══════════════════════════════════════════════════════════════════════
export default function renderStoryVariant({ plan, brand, content, placement }) {
  const variant = plan.layout?.variant || 'story_duotone_hook';
  switch (variant) {
    case 'story_brutalist':   return renderStoryBrutalist({ plan, brand, content, placement });
    case 'story_tiktok':      return renderStoryTikTok({ plan, brand, content, placement });
    case 'story_duotone_hook':
    default:                  return renderStoryDuotoneHook({ plan, brand, content, placement });
  }
}

// ─── VARIANT 1: story_duotone_hook ────────────────────────────────────────
// Full-bleed duotone photo, headline locked to lower third above safe zone.
// Language: duotone. Uses plan.image_url (required).
function renderStoryDuotoneHook({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // Flood-driven duotone pair (same rule as duotoneEditorial.js)
  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  const duotoneDark  = flood === colors.primary.toLowerCase() ? colors.primary : colors.shadow;
  const duotoneLight = colors.paper;
  const markerCol    = colors.primary;
  const fg           = colors.paper;

  const pad = Math.round(Math.min(width, height) * 0.055);
  const safeTop    = Math.round(height * STORY_SAFE.top_ratio);
  const safeBottom = Math.round(height * STORY_SAFE.bottom_ratio);

  // Content box: sits above the bottom reply-field zone, below the top bar.
  // Headline aligns to bottom of box (lower-third feel).
  const contentTop    = Math.round(height * 0.48);   // mid canvas down
  const contentBottom = safeBottom + pad;             // just above reply zone

  // Typography — lean heavy, max ~5.2% of height for single line punch
  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.052, 0.038, 0.068);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 800;

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: weight,
    letterSpacing: headlineBlock.letter_spacing || '-0.03em',
    targetSizePx: targetPx,
    boxWidthPx: width - pad * 2,
    maxLines: 4,
    minSizePx: Math.round(height * 0.028),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  // Eyebrow
  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.014, 0.010, 0.020)) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="font-family:'Archivo',sans-serif;font-size:${eyebrowPx}px;font-weight:${eyebrow.weight || 700};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};text-transform:${eyebrow.transform || 'uppercase'};
      color:${fg};opacity:0.9;margin-bottom:${Math.round(height * 0.012)}px;">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // Logo — top-left inside safe zone
  const logoSize = Math.round(Math.max(28, Math.min(140, height * (plan.logo?.size_canvas_ratio || 0.04))));
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="
      position:absolute; top:${safeTop}px; left:${pad}px;
      height:${logoSize}px; width:auto;
      filter:brightness(0) invert(1); z-index:4;
    "/>
  ` : '';

  // Tap-to-advance cue
  const cueHtml = `
    <div style="position:absolute; right:${pad}px; bottom:${safeBottom + Math.round(height * 0.02)}px;
      font-family:ui-monospace,'SFMono-Regular',Menlo,monospace; font-size:${Math.max(10, Math.round(height * 0.010))}px;
      color:${fg}; opacity:0.7; letter-spacing:0.2em; text-transform:uppercase; z-index:4;">tap →</div>
  `;

  const imageLayer = plan.image_url ? renderDuotoneImageStack({
    imageUrl: plan.image_url,
    darkColor: duotoneDark,
    lightColor: duotoneLight,
    scrimOpacity: 0.55,
    scrimColor: duotoneDark,
  }) : `<div style="position:absolute;inset:0;background:${duotoneDark};z-index:1;"></div>`;

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${duotoneDark};font-family:'Archivo',sans-serif;color:${fg};">
  ${imageLayer}
  ${logoHtml}
  <div style="position:absolute;left:${pad}px;right:${pad}px;top:${contentTop}px;bottom:${contentBottom}px;
    display:flex;flex-direction:column;justify-content:flex-end;z-index:3;overflow:hidden;">
    ${eyebrowHtml}
    <div style="font-family:'Archivo',sans-serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:${headlineBlock.line_height || 0.92};letter-spacing:${headlineBlock.letter_spacing || '-0.03em'};
      text-transform:uppercase;text-wrap:balance;color:${fg};">${headlineHtml}</div>
  </div>
  ${cueHtml}
</div></body></html>`;
}

// ─── VARIANT 2: story_brutalist ───────────────────────────────────────────
// Full colour block, no photo, vertical rhythm with logo-top, type-middle,
// chrome-bottom. Language: brutalist. Ignores plan.image_url.
function renderStoryBrutalist({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // Flood variant selection (same rule as brutalist.js)
  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  let bg, fg, markerCol, logoIsOnDark;
  if (flood === colors.primary.toLowerCase()) {
    bg = colors.primary; fg = colors.shadow; markerCol = colors.paper; logoIsOnDark = false;
  } else if (flood === colors.paper.toLowerCase()) {
    bg = colors.paper; fg = colors.shadow; markerCol = colors.primary; logoIsOnDark = false;
  } else {
    bg = colors.shadow; fg = colors.paper; markerCol = colors.primary; logoIsOnDark = true;
  }

  const pad = Math.round(Math.min(width, height) * 0.055);
  const safeTop    = Math.round(height * STORY_SAFE.top_ratio);
  const safeBottom = Math.round(height * STORY_SAFE.bottom_ratio);

  // Story-brutalist is taller than portrait-brutalist — we can afford bigger type.
  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.062, 0.045, 0.080);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 900;
  const lineHeight = headlineBlock.line_height || 0.86;
  const letterSpacing = headlineBlock.letter_spacing || '-0.04em';

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: weight,
    letterSpacing,
    targetSizePx: targetPx,
    boxWidthPx: width - pad * 2,
    maxLines: 5,
    minSizePx: Math.round(height * 0.035),
  });
  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.013, 0.010, 0.018)) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="font-family:'Archivo',sans-serif;font-size:${eyebrowPx}px;font-weight:${eyebrow.weight || 700};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};text-transform:uppercase;
      color:${fg};opacity:0.75;margin-bottom:${Math.round(height * 0.012)}px;">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // Logo inside top safe zone, chrome inside bottom safe zone.
  const logoFilter = logoIsOnDark ? 'brightness(0) invert(1)' : 'brightness(0)';
  const logoSize = Math.round(Math.max(28, Math.min(140, height * (plan.logo?.size_canvas_ratio || 0.04))));
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="
      position:absolute; top:${safeTop}px; left:${pad}px;
      height:${logoSize}px; width:auto; filter:${logoFilter}; z-index:4;
    "/>
  ` : '';

  const monoPx = Math.max(11, Math.round(height * 0.010));
  const topRightChip = `STORY · ${String(plan._meta?.slot || '02').padStart(2, '0')}`;
  const bottomLeftChip = String(plan.strategy || 'A DISPATCH').toUpperCase().slice(0, 28);

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${bg};font-family:'Archivo',sans-serif;color:${fg};">
  ${logoHtml}
  <div style="position:absolute;top:${safeTop}px;right:${pad}px;z-index:4;
    font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:${monoPx}px;
    letter-spacing:0.2em;opacity:0.55;color:${fg};">${escapeHtml(topRightChip)}</div>

  <div style="position:absolute;left:${pad}px;right:${pad}px;
    top:${safeTop + logoSize + Math.round(height * 0.04)}px;
    bottom:${safeBottom + Math.round(height * 0.06)}px;
    display:flex;flex-direction:column;justify-content:center;z-index:3;overflow:hidden;">
    ${eyebrowHtml}
    <div style="font-family:'Archivo',sans-serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:${lineHeight};letter-spacing:${letterSpacing};text-transform:uppercase;
      text-wrap:balance;color:${fg};">${headlineHtml}</div>
  </div>

  <div style="position:absolute;left:${pad}px;right:${pad}px;bottom:${safeBottom}px;z-index:3;
    display:flex;justify-content:space-between;align-items:baseline;
    padding-top:${Math.round(height * 0.008)}px;border-top:1px solid ${fg};opacity:0.6;
    font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:${monoPx}px;
    letter-spacing:0.14em;text-transform:uppercase;color:${fg};">
    <span>${escapeHtml(bottomLeftChip)}</span><span>hold →</span>
  </div>
</div></body></html>`;
}

// ─── VARIANT 3: story_tiktok ──────────────────────────────────────────────
// Duotone photo, caption locked to bottom-left with right-rail reserved for
// TikTok action column. Language: duotone.
function renderStoryTikTok({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const flood = (plan.image_treatment?.background_flood_color || '').toLowerCase();
  const duotoneDark  = flood === colors.primary.toLowerCase() ? colors.primary : colors.shadow;
  const duotoneLight = colors.paper;
  const markerCol    = colors.primary;
  const fg           = colors.paper;

  const pad = Math.round(Math.min(width, height) * 0.045);
  const safeTop    = Math.round(height * TIKTOK_SAFE.top_ratio);
  const safeBottom = Math.round(height * TIKTOK_SAFE.bottom_ratio);
  const safeRight  = Math.round(width  * TIKTOK_SAFE.right_ratio);

  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.038, 0.028, 0.052);
  const targetPx = Math.round(height * headlineRatio);
  const weight = headlineBlock.weight || 800;

  const fit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: weight,
    letterSpacing: headlineBlock.letter_spacing || '-0.03em',
    targetSizePx: targetPx,
    boxWidthPx: width - pad - safeRight,
    maxLines: 5,
    minSizePx: Math.round(height * 0.022),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  const imageLayer = plan.image_url ? renderDuotoneImageStack({
    imageUrl: plan.image_url,
    darkColor: duotoneDark,
    lightColor: duotoneLight,
    scrimOpacity: 0.35,
    scrimColor: duotoneDark,
  }) : `<div style="position:absolute;inset:0;background:${duotoneDark};z-index:1;"></div>`;

  const bodyCue = content.body && content.body.trim()
    ? escapeHtml(content.body.slice(0, 80))
    : 'here\u2019s why →';

  return `<!DOCTYPE html>
<html><head>${head}</head>
<body style="margin:0;padding:0;">
<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${duotoneDark};font-family:'Archivo',sans-serif;color:${fg};">
  ${imageLayer}
  <div style="position:absolute;left:${pad}px;right:${safeRight}px;bottom:${safeBottom}px;z-index:3;
    display:flex;flex-direction:column;gap:${Math.round(height * 0.008)}px;">
    <div style="font-family:'Archivo',sans-serif;font-weight:${weight};font-size:${fit.sizePx}px;
      line-height:0.95;letter-spacing:-0.03em;text-transform:uppercase;text-wrap:balance;
      color:${fg};text-shadow:0 2px 12px rgba(0,0,0,0.5);">${headlineHtml}</div>
    <div style="font-family:'Archivo',sans-serif;font-size:${Math.round(height * 0.012)}px;color:${fg};
      opacity:0.85;text-shadow:0 1px 4px rgba(0,0,0,0.6);">${bodyCue}</div>
  </div>
</div></body></html>`;
}
