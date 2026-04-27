/**
 * api/lib/compositorTemplates/quietEditorial.js
 *
 * Quiet Editorial — Monocle / Kinfolk / Cereal / The Gentlewoman.
 *
 * Pure typography on paper ground. Display serif (Playfair) at a restrained size,
 * generous white space, a single short highlight band used as a soft "margin note"
 * rather than a shout. No image. No chrome on the default variant — the words
 * do all the work.
 *
 * Replaces `api/lib/compositorTemplates/quietEditorial.js` (existing).
 *
 * Three variants, chosen from `plan.layout.text_align`:
 *   - centered (default — text_align === 'center' or absent)  · no chrome, logo only
 *   - masthead       (text_align === 'left')                  · top serial chip + footer rule
 *   - signed         (text_align === 'center' AND plan.typography.body present with length ≤ 80ch)
 *                                                               · centered, italic "— byline" footer
 *
 * Consumes:
 *   - content.headline        (required — escape, auto-fit)
 *   - content.body            (rendered ONLY in `signed` variant, as italic footer line)
 *   - plan.typography.eyebrow
 *   - plan.typography.headline.{size_canvas_ratio, letter_spacing, line_height, weight, style, emphasis_runs[0]}
 *   - plan.typography.body
 *   - plan.layout.text_align  (variant selector)
 *   - plan.logo
 *   - plan.strategy           (top-right masthead serial)
 *   - plan._meta.placement_id (serial hash input)
 *   - brand.colors, brand.logo_url
 *   - placement.dimensions
 *
 * Ignores:
 *   - plan.image_url          (quiet is image_free by identity)
 *   - plan.image_treatment.*  (same)
 *   - plan.cta                (awareness post, no CTA)
 *   - plan.typography.{numeric_callout, punchline}
 *   - plan.layout.text_anchor (each variant has a fixed anchor)
 *
 * Planner prompt note (not a template change): quiet is maximally sensitive to
 * eyebrow noise. The planner prompt for this language should instruct Opus to
 * keep eyebrow verbatim from content.eyebrow when present, and omit it entirely
 * otherwise — no "· SERIAL №" appendages.
 *
 * Uses a local renderHeadlineWithBand() rather than shared renderHeadlineHtml()
 * because band height is language-specific (30% here) and quiet deliberately
 * avoids the shared helper's default text_shadow.
 */

import { buildHeadFragment } from '../htmlRenderer.js';
import {
  escapeHtml,
  normaliseBrandColors,
  logoPositionCss,
  fitTextToBox,
} from './utils.js';

const BAND_HEIGHT_RATIO = 0.30;

function deriveSerial(placementId, headline) {
  const str = `${placementId || ''}|${headline || ''}`;
  const n = Array.from(str).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 10000, 7);
  return String(n).padStart(4, '0');
}

function escapeAttr(url) {
  return String(url || '').replace(/"/g, '%22');
}

// Optional prettifier for plan.strategy when used in chrome — strips
// underscores, collapses to a short human-readable label. Safe to share back
// into brutalist.js if the "WARNING_BLOCK" chip needs taming there too.
function prettifyStrategy(strategy) {
  if (!strategy) return 'A NOTE';
  const map = {
    warning_block: 'A NOTE',
    ink_ground:    'DISPATCH',
    paper_ground:  'A NOTE',
    accent_ground: 'DISPATCH',
    centered:      'A NOTE',
    masthead:      'DISPATCH',
    signed:        'A NOTE',
  };
  if (map[strategy]) return map[strategy];
  return String(strategy).replace(/_/g, ' ').toUpperCase().slice(0, 24);
}

function renderHeadlineWithBand({ text, emphasisRun, bandColor, bandHeightRatio }) {
  if (!emphasisRun || emphasisRun.treatment !== 'highlight_band' || !emphasisRun.word) {
    // Quiet also supports color_only — lightweight colour stress without a band.
    if (emphasisRun && emphasisRun.treatment === 'color_only' && emphasisRun.word) {
      const word = emphasisRun.word;
      const idx = text.toLowerCase().indexOf(word.toLowerCase());
      if (idx < 0) return escapeHtml(text);
      const before = escapeHtml(text.slice(0, idx));
      const match  = escapeHtml(text.slice(idx, idx + word.length));
      const after  = escapeHtml(text.slice(idx + word.length));
      const col    = emphasisRun.color || bandColor;
      return `${before}<span style="color:${col};">${match}</span>${after}`;
    }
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
  return `${before}<span style="background:linear-gradient(to top, ${band} 0%, ${band} ${pct}%, transparent ${pct}%);padding:0 0.06em;-webkit-box-decoration-break:clone;box-decoration-break:clone;">${match}</span>${after}`;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// Variant selector — keep the decision in one place, easy to re-read.
function selectVariant(plan, content) {
  const align = plan.layout?.text_align;
  if (align === 'left') return 'masthead';
  const body = plan.typography?.body;
  const hasBody = body && typeof body.text === 'string' && body.text.trim().length > 0 && body.text.length <= 80
    && content.body !== '';
  if (hasBody) return 'signed';
  return 'centered';
}

export default function renderQuietEditorial({ plan, brand, content, placement }) {
  const { width, height } = placement.dimensions;
  const colors = normaliseBrandColors(brand);
  const head = buildHeadFragment(brand);

  // Paper-grounded, always. Ink foreground, primary as accent band.
  const bg        = colors.paper;
  const fg        = colors.shadow;
  const markerCol = colors.primary;

  const variant = selectVariant(plan, content);

  // ── spacing ─────────────────────────────────────────────────────────────
  const pad = Math.round(Math.min(width, height) * 0.055);
  const gap = Math.round(height * 0.022);   // quiet breathes more than brutalist

  // ── typography: headline ────────────────────────────────────────────────
  const headlineBlock = plan.typography?.headline || {};
  // Quiet wants a LOWER default ratio than brutalist — calm, not impact.
  const headlineRatio = clamp(headlineBlock.size_canvas_ratio || 0.085, 0.060, 0.12);
  const targetHeadlinePx = Math.round(height * headlineRatio);
  const headlineWeight = headlineBlock.weight || 400;
  const headlineLetterSpacing = headlineBlock.letter_spacing || '-0.02em';
  const headlineLineHeight = headlineBlock.line_height || 1.05;
  const headlineItalic = headlineBlock.style === 'italic';

  // Reserve vertical space for eyebrow + optional footer
  const footerReserved = variant === 'centered' ? 0 : Math.round(height * 0.06);
  const eyebrowReserved = plan.typography?.eyebrow ? Math.round(height * 0.05) : 0;
  const headlineBoxHeight = Math.max(
    Math.round(height * 0.3),
    height - pad * 2 - footerReserved - eyebrowReserved - gap * 2,
  );
  // Quiet constrains horizontal width more than brutalist — gives a book-page feel.
  const headlineBoxWidth = Math.round((width - pad * 2) * (variant === 'masthead' ? 0.92 : 0.78));

  const headlineFit = fitTextToBox({
    text: content.headline,
    fontFamily: 'Fraunces',
    fontWeight: headlineWeight,
    letterSpacing: headlineLetterSpacing,
    targetSizePx: targetHeadlinePx,
    boxWidthPx: headlineBoxWidth,
    maxLines: 5,
    minSizePx: Math.round(height * 0.035),   // quiet is allowed to go small
  });

  const headlineHtml = renderHeadlineWithBand({
    text: content.headline,
    emphasisRun: (headlineBlock.emphasis_runs || [])[0],
    bandColor: markerCol,
    bandHeightRatio: BAND_HEIGHT_RATIO,
  });

  // ── eyebrow ─────────────────────────────────────────────────────────────
  const eyebrow = plan.typography?.eyebrow;
  const eyebrowPx = eyebrow ? Math.round(height * clamp(eyebrow.size_canvas_ratio || 0.013, 0.010, 0.020)) : 0;
  const eyebrowHtml = eyebrow ? `
    <div style="
      font-family:'Archivo', sans-serif;
      font-size:${eyebrowPx}px;
      font-weight:${eyebrow.weight || 600};
      letter-spacing:${eyebrow.letter_spacing || '0.22em'};
      text-transform:${eyebrow.transform || 'uppercase'};
      color:${fg};
      opacity:0.7;
      margin-bottom:${gap}px;
    ">${escapeHtml(eyebrow.text)}</div>
  ` : '';

  // ── logo ────────────────────────────────────────────────────────────────
  // Paper ground → force-black always. Small, understated.
  const logoHtml = (plan.logo?.render !== false && brand.logo_url) ? `
    <img src="${escapeAttr(brand.logo_url)}" alt="" style="${logoPositionCss({
      position: plan.logo?.position || 'top-left',
      size_canvas_ratio: plan.logo?.size_canvas_ratio || 0.045,
      width,
      height,
    })};filter:brightness(0);opacity:0.85;z-index:4;"/>
  ` : '';

  const monoPx = Math.max(10, Math.round(height * 0.010));

  // ── assembly per variant ────────────────────────────────────────────────
  let inner = '';

  if (variant === 'centered') {
    // No chrome. Logo top-left, everything else centred.
    inner = `
      ${logoHtml}
      <div style="
        position:absolute;
        inset:${pad}px;
        z-index:3;
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        text-align:center;
        box-sizing:border-box;
        overflow:hidden;
      ">
        <div style="max-width:${headlineBoxWidth}px;">
          ${eyebrowHtml}
          <div style="
            font-family:'Fraunces', Georgia, serif;
            font-weight:${headlineWeight};
            font-style:${headlineItalic ? 'italic' : 'normal'};
            font-size:${headlineFit.sizePx}px;
            line-height:${headlineLineHeight};
            letter-spacing:${headlineLetterSpacing};
            text-wrap:balance;
            color:${fg};
            max-height:${headlineBoxHeight}px;
            overflow:hidden;
          ">${headlineHtml}</div>
        </div>
      </div>
    `;
  } else if (variant === 'masthead') {
    // Top row: logo + serial chip. Middle: eyebrow + headline, left-aligned.
    // Bottom: hairline rule + mono footer.
    const serial = deriveSerial(plan._meta?.placement_id, content.headline);
    const topRightChip = `— NOTE ${serial.slice(-2)}`;
    const footerChip = prettifyStrategy(plan.strategy) + ' · ' + (brand.brand_name || 'brand').toUpperCase();

    inner = `
      ${logoHtml}
      <div style="
        position:absolute;
        top:${pad}px;
        right:${pad}px;
        z-index:3;
        font-family:'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
        font-size:${monoPx}px;
        letter-spacing:0.18em;
        color:${fg};
        opacity:0.5;
      ">${escapeHtml(topRightChip)}</div>

      <div style="
        position:absolute;
        left:${pad}px;
        right:${pad}px;
        top:${Math.round(pad * 2.5)}px;
        bottom:${Math.round(pad * 1.8)}px;
        z-index:3;
        display:flex;
        flex-direction:column;
        justify-content:center;
        overflow:hidden;
        box-sizing:border-box;
      ">
        ${eyebrowHtml}
        <div style="
          font-family:'Fraunces', Georgia, serif;
          font-weight:${headlineWeight};
          font-style:${headlineItalic ? 'italic' : 'normal'};
          font-size:${headlineFit.sizePx}px;
          line-height:${headlineLineHeight};
          letter-spacing:${headlineLetterSpacing};
          text-wrap:balance;
          color:${fg};
          max-height:${headlineBoxHeight}px;
          overflow:hidden;
        ">${headlineHtml}</div>
      </div>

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
        letter-spacing:0.12em;
        text-transform:uppercase;
        color:${fg};
      ">${escapeHtml(footerChip)}</div>
    `;
  } else {
    // signed — centred headline + italic serif "—" byline below.
    const body = plan.typography?.body;
    const bylineText = body?.text || content.body || '';
    const bylinePx = Math.max(12, Math.round(height * clamp(body?.size_canvas_ratio || 0.015, 0.012, 0.020)));

    inner = `
      ${logoHtml}
      <div style="
        position:absolute;
        inset:${pad}px;
        z-index:3;
        display:flex;
        flex-direction:column;
        align-items:center;
        justify-content:center;
        text-align:center;
        box-sizing:border-box;
        overflow:hidden;
      ">
        <div style="max-width:${headlineBoxWidth}px; margin-bottom:${gap * 2}px;">
          ${eyebrowHtml}
          <div style="
            font-family:'Fraunces', Georgia, serif;
            font-weight:${headlineWeight};
            font-style:${headlineItalic ? 'italic' : 'normal'};
            font-size:${headlineFit.sizePx}px;
            line-height:${headlineLineHeight};
            letter-spacing:${headlineLetterSpacing};
            text-wrap:balance;
            color:${fg};
            max-height:${headlineBoxHeight}px;
            overflow:hidden;
          ">${headlineHtml}</div>
        </div>

        <div style="
          font-family:'Fraunces', Georgia, serif;
          font-style:italic;
          font-weight:400;
          font-size:${bylinePx}px;
          line-height:1.4;
          color:${fg};
          opacity:0.6;
          max-width:${Math.round(width * 0.6)}px;
          text-wrap:balance;
        ">— ${escapeHtml(bylineText)}</div>
      </div>
    `;
  }

  // ── shell ───────────────────────────────────────────────────────────────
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
  ${inner}
</div>
</body>
</html>`;
}
