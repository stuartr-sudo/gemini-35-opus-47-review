/**
 * api/lib/compositorTemplates/magazineCoverPortrait.js
 *
 * Magazine Cover Portrait — The Economist / Bloomberg Businessweek / Wired cover.
 *
 * A masthead rule at the top (thin top + thick bottom, horizontal hair rule
 * between), issue meta in mono above, massive display type stacked in the
 * upper-middle, a single short highlight band, and a full-width "edition
 * strap" pinned to the bottom. No photo — this is a typographic cover, not
 * a photo cover. (For photo magazine covers, use duotoneEditorial with the
 * `top` variant.)
 *
 * Three variants, chosen from `plan.strategy` (following the decision we
 * landed with duotone — strategy names map 1:1 to variants, no layout math):
 *   - classic  (default / unknown strategy)       · Economist-style flush top, bold strap bottom
 *   - indexed  (strategy === 'indexed_contents')  · TOC-as-cover, numbered callouts beneath headline
 *   - framed   (strategy === 'framed_cover')      · inset hairline rectangle around the whole cover
 *
 * Consumes:
 *   - content.headline
 *   - plan.typography.eyebrow                    (used as dateline above masthead — e.g. "OCT 2026 · ISSUE 14")
 *   - plan.typography.headline.{size_canvas_ratio, letter_spacing, line_height, weight, emphasis_runs[0]}
 *   - plan.typography.body                       (indexed variant: rendered as numbered index beneath headline, max 3 items split on " · ")
 *   - plan.strategy
 *   - plan._meta.placement_id                    (issue-number hash)
 *   - plan.logo                                  (brand wordmark IS the masthead — placed in masthead slot, NOT via logoPositionCss)
 *   - brand.colors, brand.logo_url, brand.brand_name
 *   - placement.dimensions
 *
 * Ignores:
 *   - plan.image_url, plan.image_treatment.*     (typographic cover)
 *   - plan.cta
 *   - plan.layout.*                              (masthead/strap anatomy is fixed per variant)
 *   - plan.typography.{numeric_callout, punchline}
 *
 * Paper-grounded always. Ink foreground. Primary as the highlight-band colour.
 *
 * Masthead pad override: SHARED_CONVENTIONS §1 allows 0.040 × min-dim here
 * (vs. 0.055 shared) because the masthead chrome wants to sit closer to the
 * canvas edge for the editorial-cover feel.
 *
 * Band height 35% per SHARED_CONVENTIONS §3 — sits between quiet's 30%
 * (annotation) and brutalist's 45% (shout). Reads as "editorial mark."
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO = 0.35;

function escapeAttr(url) { return String(url || '').replace(/"/g, '%22'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

function deriveIssueNumber(placementId, headline) {
  const str = `${placementId || ''}|${headline || ''}`;
  const n = Array.from(str).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1000, 7);
  return String(n).padStart(3, '0');
}

function renderHeadlineWithBand({ text, emphasisRun, bandColor, bandHeightRatio }) {
  if (!emphasisRun || !emphasisRun.word) return escapeHtml(text);
  const word = emphasisRun.word;
  const idx = text.toLowerCase().indexOf(word.toLowerCase());
  if (idx < 0) return escapeHtml(text);
  const before = escapeHtml(text.slice(0, idx));
  const match  = escapeHtml(text.slice(idx, idx + word.length));
  const after  = escapeHtml(text.slice(idx + word.length));

  if (emphasisRun.treatment === 'color_only') {
    const col = emphasisRun.color || bandColor;
    return `${before}<span style="color:${col};">${match}</span>${after}`;
  }
  if (emphasisRun.treatment === 'highlight_band') {
    const band = emphasisRun.band_color || bandColor;
    const pct  = Math.round(bandHeightRatio * 100);
    return `${before}<span style="background:linear-gradient(to top, ${band} 0%, ${band} ${pct}%, transparent ${pct}%);padding:0 0.06em;-webkit-box-decoration-break:clone;box-decoration-break:clone;">${match}</span>${after}`;
  }
  return escapeHtml(text);
}

function selectVariant(plan) {
  const strategy = plan.strategy || '';
  if (strategy === 'indexed_contents') return 'indexed';
  if (strategy === 'framed_cover')     return 'framed';
  return 'classic';
}

export default function renderMagazineCoverPortrait({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  const bg = colors.paper;
  const fg = colors.shadow;
  const markerCol = colors.primary;

  const variant = selectVariant(plan);

  // ── masthead pad override (SHARED §1) ───────────────────────────────────
  const mastheadPad = Math.round(Math.min(width, height) * 0.040);
  const pad         = Math.round(Math.min(width, height) * 0.055);
  const gap         = Math.round(height * 0.018);

  // ── typography: headline ────────────────────────────────────────────────
  const headlineBlock = plan.typography?.headline || {};
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.105, 0.075, 0.14);
  const targetHeadlinePx = Math.round(height * headlineRatio);
  const headlineWeight = headlineBlock.weight || 900;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.035em';
  const headlineLineHeight = headlineBlock.line_height || 0.92;

  // Masthead reserves ~11% of height; strap reserves ~7%; indexed reserves ~18% for the list.
  const mastheadReserved = Math.round(height * 0.11);
  const strapReserved    = Math.round(height * 0.07);
  const indexReserved    = variant === 'indexed' ? Math.round(height * 0.18) : 0;
  const headlineBoxHeight = height - mastheadReserved - strapReserved - indexReserved - gap * 2;
  const headlineBoxWidth  = width - pad * 2;

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Archivo',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: headlineBoxWidth,
    maxLines: 5,
    minSizePx: Math.round(height * 0.050),
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  // ── dateline (eyebrow) ──────────────────────────────────────────────────
  const eyebrow = plan.typography?.eyebrow;
  const datelinePx = Math.max(11, Math.round(height * 0.011));
  const issueNo = deriveIssueNumber(plan._meta?.placement_id, content.headline);
  const datelineText = eyebrow?.text || `ISSUE ${issueNo} · ${(brand.brand_name || 'BRAND').toUpperCase()}`;

  // ── masthead: wordmark centre, flanked by dateline + issue chip ────────
  // Wordmark sits as the magazine title — forced-black on paper ground.
  // If no logo, fall back to brand.brand_name set very large in Playfair.
  const wordmarkHtml = brand.logo_url ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="
      height:${Math.round(height * 0.055)}px;
      width:auto;
      filter:brightness(0);
    "/>
  ` : `
    <div style="
      font-family:'Fraunces', Georgia, serif;
      font-weight:900;
      font-size:${Math.round(height * 0.055)}px;
      line-height:1;
      letter-spacing:-0.02em;
      color:${fg};
    ">${escapeHtml(brand.brand_name || 'Brand')}</div>
  `;

  const mastheadHtml = `
    <div style="
      position:absolute;
      top:${mastheadPad}px;
      left:${mastheadPad}px;
      right:${mastheadPad}px;
      z-index:3;
      display:flex;
      flex-direction:column;
      gap:${Math.round(gap * 0.6)}px;
    ">
      <div style="
        display:flex;
        justify-content:space-between;
        align-items:baseline;
        font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
        font-size:${datelinePx}px;
        letter-spacing:0.18em;
        text-transform:uppercase;
        color:${fg};
        opacity:0.6;
      ">
        <span>${escapeHtml(datelineText)}</span>
        <span>№ ${issueNo}</span>
      </div>

      <div style="height:1px; background:${fg}; opacity:0.35;"></div>

      <div style="display:flex; justify-content:center; align-items:center; padding:${Math.round(gap * 0.3)}px 0;">
        ${wordmarkHtml}
      </div>

      <div style="height:3px; background:${fg};"></div>
    </div>
  `;

  // ── strap (bottom) ──────────────────────────────────────────────────────
  const strapPx = Math.max(12, Math.round(height * 0.013));
  const strapLeft  = String(plan.strategy || 'THE DISPATCH').replace(/_/g, ' ').toUpperCase().slice(0, 32);
  const strapRight = `${(brand.brand_name || 'brand').toLowerCase()}.com`;
  const strapHtml = `
    <div style="
      position:absolute;
      left:0; right:0; bottom:0;
      z-index:3;
      background:${fg};
      color:${bg};
      padding:${Math.round(gap * 0.8)}px ${mastheadPad}px;
      display:flex;
      justify-content:space-between;
      align-items:center;
      font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
      font-size:${strapPx}px;
      letter-spacing:0.14em;
      text-transform:uppercase;
    ">
      <span>${escapeHtml(strapLeft)}</span>
      <span>${escapeHtml(strapRight)}</span>
    </div>
  `;

  // ── indexed variant: numbered list below headline ──────────────────────
  let indexHtml = '';
  if (variant === 'indexed') {
    const body = plan.typography?.body;
    const raw  = (body?.text || content.body || '').trim();
    const items = raw ? raw.split(' · ').map(s => s.trim()).filter(Boolean).slice(0, 3) : [];
    if (items.length) {
      const itemPx = Math.max(14, Math.round(height * 0.018));
      const numPx  = Math.max(18, Math.round(height * 0.024));
      indexHtml = `
        <div style="
          position:absolute;
          left:${pad}px;
          right:${pad}px;
          bottom:${strapReserved + pad}px;
          z-index:3;
          display:flex;
          flex-direction:column;
          gap:${Math.round(gap * 0.4)}px;
          border-top:1px solid ${fg};
          padding-top:${gap}px;
          opacity:0.85;
        ">
          ${items.map((txt, i) => `
            <div style="display:flex; align-items:baseline; gap:${gap}px; color:${fg};">
              <span style="
                font-family:'Fraunces', Georgia, serif;
                font-style:italic;
                font-weight:400;
                font-size:${numPx}px;
                line-height:1;
                min-width:${Math.round(numPx * 1.6)}px;
                opacity:0.7;
              ">${String(i + 1).padStart(2, '0')}</span>
              <span style="
                font-family:'Archivo', sans-serif;
                font-weight:500;
                font-size:${itemPx}px;
                line-height:1.3;
                text-wrap:balance;
              ">${escapeHtml(txt)}</span>
            </div>
          `).join('')}
        </div>
      `;
    }
  }

  // ── framed variant: inset hairline rectangle ───────────────────────────
  const frameHtml = variant === 'framed' ? `
    <div style="
      position:absolute;
      top:${Math.round(mastheadPad * 0.6)}px;
      left:${Math.round(mastheadPad * 0.6)}px;
      right:${Math.round(mastheadPad * 0.6)}px;
      bottom:${Math.round(mastheadPad * 0.6)}px;
      z-index:2;
      border:1px solid ${fg};
      opacity:0.45;
      pointer-events:none;
    "></div>
  ` : '';

  // ── headline block position ────────────────────────────────────────────
  const headlineBlockHtml = `
    <div style="
      position:absolute;
      left:${pad}px;
      right:${pad}px;
      top:${mastheadReserved + gap}px;
      bottom:${strapReserved + indexReserved + gap}px;
      z-index:3;
      display:flex;
      flex-direction:column;
      justify-content:center;
      overflow:hidden;
      box-sizing:border-box;
    ">
      <div style="
        font-family:'Archivo', sans-serif;
        font-weight:${headlineWeight};
        font-size:${headlineFit.sizePx}px;
        line-height:${headlineLineHeight};
        letter-spacing:${headlineLetterSpacing};
        text-transform:none;
        text-wrap:balance;
        color:${fg};
        max-height:${headlineBoxHeight}px;
        overflow:hidden;
      ">${headlineHtml}</div>
    </div>
  `;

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
  ${frameHtml}
  ${mastheadHtml}
  ${headlineBlockHtml}
  ${indexHtml}
  ${strapHtml}
</div>
</body>
</html>`;
}

/* ─── Notes for the planner-prompt file (designLanguages/magazineCoverPortrait.js) ───

 - strategy values: 'classic', 'indexed_contents', 'framed_cover'
   (these map 1:1 to template variants — see selectVariant)
 - eyebrow: set eyebrow.text to an editorial dateline, e.g. "OCT 2026 · TRADE REPORT".
   The template will fall back to "ISSUE ${hash} · ${BRAND}" if eyebrow is absent.
 - emphasis_runs: emit ONE highlight_band run on the marquee word.
   color_only is also accepted; duotone_invert is ignored (wrong language).
 - body: for 'indexed_contents' strategy, emit body.text as 1–3 short index
   items separated by " · ". E.g. "The margin problem · Who's holding the bag
   · What we do about it". Template splits on " · " and renders up to 3.
 - image_url / image_treatment: IGNORED. This is a typographic cover.
   If photo is needed, use duotoneEditorial with text_anchor strategy = 'top_scrim'.

 No schema changes required.
──────────────────────────────────────────────────────────────────────── */
