/**
 * Shared utilities for compositor templates.
 *
 * Every language template needs to:
 *   - Render a headline with optional inline emphasis runs (italic / bold /
 *     highlight band / gradient text)
 *   - Build the image layer (photo + gradient wash + filters, OR solid flood)
 *   - Stamp a logo at a computed position
 *   - Escape HTML text so it doesn't break the rendered markup
 *
 * This file holds those shared helpers so each language template stays focused
 * on its own layout + aesthetic decisions.
 */

// ─── TEXT ESCAPING ─────────────────────────────────────────────────────────
export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// ─── BRAND COLOUR NORMALISATION ────────────────────────────────────────────
// Brand kits store colours either as [{role, hex}] objects or as plain hex
// strings. Normalise to a consistent map with sensible fallbacks.
//
// Positional ordering is unreliable for primary — many brand kits list
// neutral greys first (e.g., Assureful: [#99A1AF, #1B1340, #534AB7, ...]).
// When roles aren't explicitly tagged, we pick the most SATURATED non-neutral
// colour as primary rather than index 0.
//
// IMPORTANT (Round-4 audit, Audit 2 #13 / Audit 4 #1): the
// `|| '#534AB7'` etc. final fallbacks at the end of this function MASKED a
// real bug in `buildBrandPalette`'s "fail loudly" guards. Every brand with
// no usable palette ended up with the same placeholder hex — defeating
// brand differentiation. The fix is `strict: true` mode (used by
// brandPalette.buildBrandPalette) — when the raw input is empty AND no role
// tags are present, return null on each role and let the caller throw. The
// non-strict path (used by Shorts/legacy renderers) keeps the fallback hex
// behaviour for backwards compat.
export function normaliseBrandColors(brandKit = {}, opts = {}) {
  const { strict = false } = opts;
  const rawColors = Array.isArray(brandKit.colors) ? brandKit.colors : [];
  // Supported role slots. Keep `marker` as an alias for accent so the BrandKit
  // UI (which uses the Social-Post-Templates terminology) lines up.
  const map = {
    primary: null, shadow: null, accent: null, paper: null, ink: null,
    duotone_dark: null, duotone_light: null,
  };

  // Role-tagged objects take priority. We accept a handful of alias spellings
  // the UI may produce (marker → accent, duotone-dark with hyphen, etc).
  const ROLE_ALIASES = {
    marker: 'accent',
    ink: 'ink',
    paper: 'paper',
    primary: 'primary',
    shadow: 'shadow',
    accent: 'accent',
    'duotone_dark': 'duotone_dark',
    'duotone-dark': 'duotone_dark',
    'duotone_light': 'duotone_light',
    'duotone-light': 'duotone_light',
  };
  for (const c of rawColors) {
    if (typeof c === 'object' && c?.role && c?.hex) {
      const roleIn = String(c.role).toLowerCase();
      const role = ROLE_ALIASES[roleIn] || roleIn;
      if (role in map && !map[role]) map[role] = c.hex;
    }
  }

  const hexList = rawColors
    .map((c) => (typeof c === 'string' ? c : c?.hex))
    .filter((h) => typeof h === 'string' && /^#?[0-9a-f]{6}$/i.test(h))
    .map((h) => (h.startsWith('#') ? h : `#${h}`));

  // For primary: pick the most saturated non-neutral colour, not index 0.
  if (!map.primary) map.primary = pickSaturated(hexList);

  // Shadow: pick the darkest colour in the palette
  if (!map.shadow) map.shadow = pickDarkest(hexList);

  // Accent: pick the second-most-saturated that isn't the primary
  if (!map.accent) {
    const remaining = hexList.filter((h) => h !== map.primary);
    map.accent = pickSaturated(remaining) || hexList[1] || null;
  }

  // Ink / paper fallback: use darkest / lightest from the palette when the
  // brand hasn't tagged them explicitly.
  if (!map.ink)   map.ink   = pickDarkest(hexList);
  if (!map.paper) map.paper = pickLightest(hexList);

  // Duotone defaults: dark → shadow (or ink), light → paper. Compositor
  // templates can still override via image_treatment.background_flood_color.
  if (!map.duotone_dark)  map.duotone_dark  = map.shadow || map.ink;
  if (!map.duotone_light) map.duotone_light = map.paper;

  if (strict) {
    // Return raw resolved roles (or null) so the caller can fail loudly
    // when ink/paper/accent are missing rather than silently substituting
    // placeholder hexes.
    return {
      primary:        map.primary        || null,
      shadow:         map.shadow         || null,
      accent:         map.accent         || null,
      paper:          map.paper          || null,
      ink:            map.ink            || null,
      duotone_dark:   map.duotone_dark   || map.shadow || null,
      duotone_light:  map.duotone_light  || map.paper  || null,
    };
  }
  return {
    primary:        map.primary        || '#534AB7',
    shadow:         map.shadow         || '#0F1223',
    accent:         map.accent         || '#8B7355',
    paper:          map.paper          || '#F5F1EA',
    ink:            map.ink            || '#1A1814',
    duotone_dark:   map.duotone_dark   || map.shadow || '#0F1223',
    duotone_light:  map.duotone_light  || map.paper  || '#F5F1EA',
  };
}

function pickLightest(hexList) {
  let best = null;
  let bestLum = -1;
  for (const h of hexList) {
    const lum = relLuminance(h);
    if (lum > bestLum) { bestLum = lum; best = h; }
  }
  return best;
}

function hexSaturation(hex) {
  const m = hex?.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return 0;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function pickSaturated(hexList) {
  let best = null;
  let bestScore = 0;
  for (const hex of hexList) {
    const sat = hexSaturation(hex);
    const lum = relLuminance(hex);
    // Skip near-whites and near-blacks
    if (lum < 0.05 || lum > 0.95) continue;
    if (sat > bestScore) {
      bestScore = sat;
      best = hex;
    }
  }
  // If nothing passed the saturation bar, fall back to first non-neutral
  if (!best && hexList.length) best = hexList[0];
  return best;
}

function pickDarkest(hexList) {
  let darkest = null;
  let lowestLum = Infinity;
  for (const hex of hexList) {
    const lum = relLuminance(hex);
    if (lum < lowestLum) {
      lowestLum = lum;
      darkest = hex;
    }
  }
  return darkest;
}

// ─── WCAG CONTRAST ─────────────────────────────────────────────────────────
function relLuminance(hex) {
  const m = hex?.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(hexA);
  const l2 = relLuminance(hexB);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function pickReadableText(onHex) {
  return contrastRatio(onHex, '#0A0A0A') > contrastRatio(onHex, '#FFFFFF') ? '#0A0A0A' : '#FFFFFF';
}

// ─── HEADLINE WITH EMPHASIS RUNS ───────────────────────────────────────────
// Takes a headline spec + language-specific style helpers and returns an
// HTML string. Emphasis runs can apply:
//   - italic         : set font-style italic
//   - bold           : set font-weight 800+
//   - highlight_band : marker pen behind text (sharp corners, slight tilt,
//                      extends past letter edges, sits across lower half)
//   - color          : override colour for that span
//   - gradient_text  : set the text to a linear-gradient via background-clip

/**
 * @param {object} headlineSpec
 * @param {string} headlineSpec.text
 * @param {string} headlineSpec.font_family
 * @param {number} headlineSpec.weight
 * @param {string} [headlineSpec.style='normal']  normal | italic
 * @param {number} headlineSpec.size_px            computed base font size
 * @param {string} [headlineSpec.color='#FFFFFF']
 * @param {string} [headlineSpec.letter_spacing='-0.02em']
 * @param {number} [headlineSpec.line_height=1.08]
 * @param {Array}  [headlineSpec.emphasis_runs]   [{ word, treatment, color?, size_scale? }]
 * @returns {string} raw HTML
 */
export function renderHeadlineHtml(headlineSpec) {
  const {
    text,
    font_family = 'Inter',
    weight = 700,
    style = 'normal',
    size_px,
    color = '#FFFFFF',
    letter_spacing = '-0.02em',
    line_height = 1.08,
    emphasis_runs = [],
    text_shadow = '0 2px 18px rgba(0,0,0,0.45)',
  } = headlineSpec;

  if (!text) return '';
  if (!size_px) throw new Error('renderHeadlineHtml: size_px is required');

  const segments = splitByEmphasis(text, emphasis_runs);
  const inner = segments.map((seg) => {
    if (!seg.emphasis) return escapeHtml(seg.text).replaceAll('\n', '<br>');
    const e = seg.emphasis;
    const runSize = e.size_scale ? Math.round(size_px * e.size_scale) : size_px;
    const runFamily = e.font_family || font_family;
    const runWeight = e.weight ?? weight;
    const runColor = e.color || color;
    const isItalic = e.treatment === 'italic' || e.style === 'italic';

    if (e.treatment === 'highlight_chip') {
      // Inline chip: background + padding applied to the text span itself.
      // Unlike highlight_band (absolute-positioned band), this flows with text
      // wrapping and cannot overflow the line box — so no bottom-clipping when
      // the chip lands at the canvas edge. box-decoration-break:clone repeats
      // padding + background on each wrapped line. Em-relative padding scales
      // with font-size automatically.
      //
      // Design constraints (Modernist Editorial inheritance):
      //   - SHARP edges (no border-radius) — editorial chips are knife-cut.
      //   - NO box-shadow — shadow on box-decoration-break:clone multiplies
      //     at line wraps and reads muddy; flat chip is the magazine standard.
      //   - Vertical padding ZERO — the chip background exactly fills the
      //     line-height box so it can't extrude into neighbouring lines.
      //     Horizontal padding gives the "cover strip" breathing room.
      const bandColor = e.band_color || e.color || '#C6F432';
      // Guard: if the planner left runColor as the headline default and it
      // matches the chip background, pick a readable colour instead.
      const chipText = e.color || (runColor && runColor.toUpperCase() !== bandColor.toUpperCase() ? runColor : pickReadableText(bandColor));
      const chipRadius = e.chip_radius ?? 0;
      return `<span style="
        background:${bandColor};
        color:${chipText};
        font-family:'${runFamily}',serif;
        font-weight:${runWeight};
        font-style:${isItalic ? 'italic' : 'normal'};
        font-size:${runSize}px;
        letter-spacing:${letter_spacing};
        line-height:${line_height};
        padding:0 0.14em;
        border-radius:${chipRadius}em;
        display:inline;
        box-decoration-break:clone;
        -webkit-box-decoration-break:clone;
      ">${escapeHtml(seg.text)}</span>`;
    }

    if (e.treatment === 'highlight_band') {
      // Marker band: offset rectangle of contrasting colour sitting BEHIND the
      // word. Text keeps its own colour (no inversion). Band can be offset
      // from the glyph centre via band_top_pct (start %) and band_height_pct
      // (height %) — together they position the band within the span's
      // line-box and can extend past the baseline (height > 100% - top%).
      //
      // tilt_deg=0 skips the transform entirely so no compositing layer is
      // created — avoids the subpixel antialiasing halo some browsers show
      // around rotated rectangles.
      const bandColor = e.band_color || e.color || '#C6F432';
      const bandTopPct = e.band_top_pct ?? 50;
      const bandHeightPct = e.band_height_pct ?? 40;
      const tiltDeg = e.tilt_deg ?? 0;
      const extendPx = Math.round(runSize * 0.08);
      const transformCss = tiltDeg !== 0 ? `transform:rotate(${tiltDeg}deg);` : '';
      return `<span style="display:inline-block;position:relative;padding:0 0.06em;text-shadow:none;">
        <span style="position:absolute;left:-${extendPx}px;right:-${extendPx}px;top:${bandTopPct}%;height:${bandHeightPct}%;background:${bandColor};${transformCss}z-index:0;box-shadow:none;filter:none;"></span>
        <span style="position:relative;z-index:1;font-family:'${runFamily}',serif;font-weight:${runWeight};font-style:${isItalic ? 'italic' : 'normal'};font-size:${runSize}px;color:${runColor};letter-spacing:${letter_spacing};line-height:${line_height};text-shadow:none;">${escapeHtml(seg.text)}</span>
      </span>`;
    }

    if (e.treatment === 'gradient_text') {
      const grad = e.gradient || `linear-gradient(45deg, ${e.color_a || '#534AB7'}, ${e.color_b || '#C6F432'})`;
      return `<span style="display:inline-block;background:${grad};-webkit-background-clip:text;background-clip:text;color:transparent;font-family:'${runFamily}',serif;font-weight:${runWeight};font-style:${isItalic ? 'italic' : 'normal'};font-size:${runSize}px;letter-spacing:${letter_spacing};line-height:${line_height};">${escapeHtml(seg.text)}</span>`;
    }

    // Default: italic / bold / color override — straight span with attributes
    return `<span style="font-family:'${runFamily}',serif;font-weight:${runWeight};font-style:${isItalic ? 'italic' : 'normal'};font-size:${runSize}px;color:${runColor};letter-spacing:${letter_spacing};line-height:${line_height};">${escapeHtml(seg.text)}</span>`;
  }).join('');

  return `<div style="
    font-family:'${font_family}',sans-serif;
    font-weight:${weight};
    font-style:${style};
    font-size:${size_px}px;
    color:${color};
    letter-spacing:${letter_spacing};
    line-height:${line_height};
    text-shadow:${text_shadow};
  ">${inner}</div>`;
}

/**
 * Split a string into plain-text + emphasised segments based on the list of
 * emphasis_runs[].word substrings. First match wins for overlapping words.
 */
function splitByEmphasis(text, runs) {
  if (!runs?.length) return [{ text, emphasis: null }];
  const claimed = new Array(text.length).fill(null);
  for (const run of runs) {
    if (!run?.word) continue;
    const idx = text.indexOf(run.word);
    if (idx === -1) continue;
    if (claimed.slice(idx, idx + run.word.length).some((c) => c !== null)) continue;
    for (let i = idx; i < idx + run.word.length; i++) claimed[i] = run;
  }
  const segments = [];
  let i = 0;
  while (i < text.length) {
    const current = claimed[i];
    let j = i;
    while (j < text.length && claimed[j] === current) j++;
    segments.push({ text: text.slice(i, j), emphasis: current });
    i = j;
  }
  return segments;
}

// ─── IMAGE TREATMENT → CSS ─────────────────────────────────────────────────
// Converts a plan's image_treatment block into a CSS `filter` string + an
// overlay gradient block (if any).

export function buildImageFilterCss(treatment = {}) {
  const f = [];
  const g = treatment.grade || {};
  if (g.saturation != null && g.saturation !== 1) f.push(`saturate(${g.saturation})`);
  if (g.contrast != null && g.contrast !== 1) f.push(`contrast(${g.contrast})`);
  if (g.brightness != null && g.brightness !== 1) f.push(`brightness(${g.brightness})`);
  if (treatment.style === 'high_contrast_bw') f.push('grayscale(1) contrast(1.2)');
  if (treatment.style === 'warm_monochrome') f.push('grayscale(1) sepia(0.35)');
  if (treatment.grain?.enabled) {
    // Grain is hard in pure CSS — skip for now, we can add an SVG noise overlay later
  }
  return f.join(' ');
}

export function buildGradientWashCss(wash) {
  if (!wash?.enabled) return null;
  const r = hexToRgbObj(wash.color || '#000000');
  const alpha = Math.max(0, Math.min(1, wash.intensity ?? 0.7));
  // Three-stop asymmetric 65/35 gradient: light at one end, solid at the other
  const light = alpha * 0.15;
  const mid = alpha * 0.35;
  const solid = alpha * 0.95;
  const stops = wash.direction === 'bottom_to_top'
    ? [[0, solid], [0.65, mid], [1, light]]
    : wash.direction === 'diagonal'
    ? [[0, light], [1, solid]]  // diagonal uses two stops, handled differently below
    : [[0, light], [0.35, mid], [1, solid]];
  const stopsCss = stops.map(([pos, a]) => `rgba(${r.r},${r.g},${r.b},${a.toFixed(3)}) ${Math.round(pos * 100)}%`).join(', ');
  const dir = wash.direction === 'diagonal' ? '135deg'
    : wash.direction === 'radial_vignette' ? null
    : wash.direction === 'bottom_to_top' ? 'to top'
    : 'to bottom';
  if (wash.direction === 'radial_vignette') {
    return `radial-gradient(ellipse at center, rgba(${r.r},${r.g},${r.b},${(alpha * 0.15).toFixed(3)}) 0%, rgba(${r.r},${r.g},${r.b},${(alpha * 0.6).toFixed(3)}) 60%, rgba(${r.r},${r.g},${r.b},${(alpha * 0.95).toFixed(3)}) 100%)`;
  }
  return `linear-gradient(${dir}, ${stopsCss})`;
}

function hexToRgbObj(hex) {
  const m = hex?.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(m[1].slice(0, 2), 16),
    g: parseInt(m[1].slice(2, 4), 16),
    b: parseInt(m[1].slice(4, 6), 16),
  };
}

// ─── TEXT FIT ESTIMATION ────────────────────────────────────────────────────
// The LLM plans font sizes in a vacuum — it has no way to know whether the
// chosen size_canvas_ratio will actually fit the copy within the text box.
// These helpers close that gap without a round-trip through the browser:
// estimate character widths empirically and shrink the font if the copy
// would overflow.

// Empirical per-character width ratios at a given font-size. Ratios mean
// "average character width = font-size × ratio". Calibrated against
// Playwright-rendered Inter + Playfair Display glyph metrics. Italic variants
// run slightly narrower for Inter, slightly wider for Playfair.
const PER_CHAR_WIDTH_RATIOS = {
  'Inter-400': 0.52,
  'Inter-500': 0.54,
  'Inter-600': 0.55,
  'Inter-700': 0.56,
  'Inter-800': 0.57,
  'Inter-900': 0.58,
  'Playfair Display-400': 0.56,
  'Playfair Display-500': 0.58,
  'Playfair Display-600': 0.60,
  'Playfair Display-700': 0.62,
  'Playfair Display-800': 0.66,
  'Playfair Display-900': 0.70,
};

function perCharWidthRatio(fontFamily, fontWeight, style = 'normal') {
  const weight = Math.max(400, Math.min(900, Math.round(Number(fontWeight) / 100) * 100));
  const key = `${fontFamily}-${weight}`;
  let base = PER_CHAR_WIDTH_RATIOS[key] ?? 0.55;
  if (style === 'italic') {
    base += fontFamily === 'Playfair Display' ? 0.015 : -0.02;
  }
  return base;
}

// Convert a CSS letter-spacing value ("-0.035em", "0.18em", "0em") into a
// per-character width multiplier. "-0.04em" means each glyph occupies 4%
// less horizontal space. "0.18em" means 18% more (tracked-open labels).
function letterSpacingMultiplier(letterSpacing) {
  if (letterSpacing == null || letterSpacing === '') return 1;
  const m = String(letterSpacing).match(/^(-?\d*\.?\d+)em$/);
  if (!m) return 1;
  return 1 + Number(m[1]);
}

/**
 * Estimate how many lines `text` wraps to in a box `charsPerLine` wide. Simple
 * word-boundary wrapping: walks words, accumulates chars, breaks when the
 * next word wouldn't fit on the current line. Counts the newlines the LLM
 * may have inserted (explicit line breaks) as hard breaks.
 *
 * @param {string} text
 * @param {number} charsPerLine
 * @returns {number} line count (integer, ≥1)
 */
export function estimateWrapLines(text, charsPerLine) {
  if (!text) return 0;
  if (charsPerLine <= 0) return Infinity;
  const paragraphs = String(text).split(/\n/);
  let total = 0;
  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) { total += 1; continue; }
    let lines = 1;
    let lineChars = 0;
    for (const word of words) {
      // Long single words get their own line if they exceed charsPerLine
      // (no mid-word breaking — browsers don't either for Inter/Playfair).
      if (word.length > charsPerLine) {
        if (lineChars > 0) lines += 1;
        lines += Math.max(0, Math.ceil(word.length / charsPerLine) - 1);
        lineChars = word.length % charsPerLine;
        continue;
      }
      const needed = (lineChars > 0 ? 1 : 0) + word.length; // +1 for space
      if (lineChars + needed > charsPerLine) {
        lines += 1;
        lineChars = word.length;
      } else {
        lineChars += needed;
      }
    }
    total += lines;
  }
  return total;
}

/**
 * Return a safe font-size for a text block given font, weight, letter-spacing,
 * and available box width. Starts at `targetSizePx` and step-shrinks 2px at a
 * time until the text wraps to ≤ `maxLines`. Falls back to `minSizePx` if no
 * size within the range fits (which still lets the browser take over with its
 * own wrap and overflow rules).
 *
 * This is the general-purpose fitter used by every template for headline +
 * body. fitNumericFontSize (above) remains for the special case of a single
 * long numeric string that must not wrap.
 *
 * @returns {{ sizePx: number, lines: number, shrunk: boolean }}
 */
export function fitTextToBox({
  text,
  fontFamily = 'Inter',
  fontWeight = 500,
  style = 'normal',
  letterSpacing = '0em',
  targetSizePx,
  boxWidthPx,
  maxLines = 4,
  minSizePx = 16,
  stepPx = 2,
}) {
  if (!text || !boxWidthPx || !targetSizePx) {
    return { sizePx: targetSizePx || minSizePx, lines: 1, shrunk: false };
  }
  const charRatio = perCharWidthRatio(fontFamily, fontWeight, style) * letterSpacingMultiplier(letterSpacing);
  const availWidth = boxWidthPx * 0.98; // tiny safety margin against float rounding

  let size = targetSizePx;
  let lines = Infinity;
  while (size >= minSizePx) {
    const charsPerLine = Math.floor(availWidth / (size * charRatio));
    lines = estimateWrapLines(text, Math.max(1, charsPerLine));
    if (lines <= maxLines) {
      return { sizePx: size, lines, shrunk: size < targetSizePx };
    }
    size -= stepPx;
  }
  // Couldn't fit at minSizePx — return min and let the template's container
  // overflow/hidden save us. Lines is the best-effort estimate at minSizePx.
  const charsPerLine = Math.floor(availWidth / (minSizePx * charRatio));
  lines = estimateWrapLines(text, Math.max(1, charsPerLine));
  return { sizePx: minSizePx, lines, shrunk: true };
}

/**
 * Convenience — given the resolved text block, return the recommended
 * size_canvas_ratio max that would fit in `maxLines`. Used by the planner's
 * sizing-advisory hint so Opus plans conservatively in the first place.
 */
export function recommendSizeRatio({
  text,
  fontFamily = 'Inter',
  fontWeight = 500,
  style = 'normal',
  letterSpacing = '0em',
  canvasWidth,
  canvasHeight,
  textBlockMaxWidthRatio = 0.88,
  maxLines = 4,
  searchMaxRatio = 0.22,
  searchMinRatio = 0.015,
}) {
  if (!text || !canvasWidth || !canvasHeight) return searchMaxRatio;
  const boxWidthPx = canvasWidth * textBlockMaxWidthRatio;
  // Binary-search-ish: try the largest ratio first, step down 0.005 at a time.
  for (let ratio = searchMaxRatio; ratio >= searchMinRatio; ratio -= 0.005) {
    const targetSizePx = Math.round(canvasHeight * ratio);
    const { lines } = fitTextToBox({
      text, fontFamily, fontWeight, style, letterSpacing,
      targetSizePx, boxWidthPx, maxLines, minSizePx: targetSizePx, stepPx: 1,
    });
    if (lines <= maxLines) return Number(ratio.toFixed(3));
  }
  return Number(searchMinRatio.toFixed(3));
}

// ─── NUMERIC CALLOUT AUTO-FIT ──────────────────────────────────────────────
// When the numeric string is long (e.g., "$40,000" = 7 chars) and the
// emitted size_canvas_ratio would exceed canvas width, shrink the font to
// fit. Preserves the design intent (big numeral) without overflow.

/**
 * Returns a safe font size in px for a numeric callout given the numeric text
 * length, the emitted size_canvas_ratio, and the canvas/text-block width.
 *
 * @param {string} text         The numeric string
 * @param {number} canvasHeight Canvas height in px
 * @param {number} sizeRatio    Emitted size_canvas_ratio (0-1)
 * @param {number} textBlockWidth   Width available for the text block in px
 * @param {string} [fontFamily] — Inter vs Playfair Display have different widths
 * @returns {number} Safe font-size in px
 */
export function fitNumericFontSize({ text, canvasHeight, sizeRatio, textBlockWidth, fontFamily = 'Inter' }) {
  const baseSize = Math.round(canvasHeight * sizeRatio);
  if (!text || !textBlockWidth) return baseSize;
  const perCharRatio = fontFamily === 'Playfair Display' ? 0.6 : 0.58;
  const estimatedWidth = baseSize * text.length * perCharRatio;
  const availWidth = textBlockWidth * 0.97; // tiny safety margin
  if (estimatedWidth <= availWidth) return baseSize;
  return Math.floor(availWidth / (text.length * perCharRatio));
}

export function logoPositionCss({ position = 'top-left', size_canvas_ratio = 0.055, width, height }) {
  const inset = Math.max(40, Math.round(Math.min(width, height) * 0.04));
  const logoHeight = Math.round(height * size_canvas_ratio);
  const style = {
    position: 'absolute',
    height: `${logoHeight}px`,
    width: 'auto',
  };
  if (position.includes('top')) style.top = `${inset}px`;
  else if (position.includes('bottom')) style.bottom = `${inset}px`;
  if (position === 'top-left' || position === 'bottom-left') style.left = `${inset}px`;
  else if (position === 'top-right' || position === 'bottom-right') style.right = `${inset}px`;
  else if (position === 'top-center' || position === 'bottom-center' || position === 'center') {
    style.left = '50%';
    style.transform = 'translateX(-50%)';
  }
  return Object.entries(style).map(([k, v]) => `${k}:${v}`).join(';');
}

/**
 * Render a headline with zero or one scoped emphasis run. Canonical form of
 * the helper that language files historically duplicated locally. Handles
 * highlight_band (gradient marker stripe), color_only (colour swap), and
 * duotone_invert (colour swap to inverted duotone). Unknown treatments
 * fall through to plain escaped text.
 *
 * @param {object} a
 * @param {string} a.text
 * @param {object} [a.emphasisRun]        { word, treatment, color?, band_color? }
 * @param {string} a.bandColor            default band colour for highlight_band
 * @param {string} [a.invertColor]        default colour for duotone_invert / color_only
 * @param {number} a.bandHeightRatio      0.3 - 0.45 per language
 * @returns {string} HTML
 */
export function renderHeadlineWithBand({ text, emphasisRun, bandColor, invertColor, bandHeightRatio = 0.4 }) {
  if (!emphasisRun || !emphasisRun.word) return escapeHtml(text);
  const word = emphasisRun.word;
  const idx = text.toLowerCase().indexOf(word.toLowerCase());
  if (idx < 0) return escapeHtml(text);
  const before = escapeHtml(text.slice(0, idx));
  const match  = escapeHtml(text.slice(idx, idx + word.length));
  const after  = escapeHtml(text.slice(idx + word.length));

  const t = emphasisRun.treatment;
  if (t === 'duotone_invert' || t === 'color_only') {
    const col = emphasisRun.color || invertColor || bandColor;
    return `${before}<span style="color:${col};">${match}</span>${after}`;
  }
  if (t === 'highlight_band') {
    const band = emphasisRun.band_color || bandColor;
    const pct  = Math.round(bandHeightRatio * 100);
    return `${before}<span style="background:linear-gradient(to top, ${band} 0%, ${band} ${pct}%, transparent ${pct}%);padding:0 0.08em;-webkit-box-decoration-break:clone;box-decoration-break:clone;">${match}</span>${after}`;
  }
  return `${before}${match}${after}`;
}

/**
 * Pretty-print a planner strategy id for on-card chrome. Converts
 * 'carousel_beat' → 'CAROUSEL BEAT' and trims to a fixed chrome cap.
 */
export function prettifyStrategy(strategy, maxLen = 40) {
  const s = String(strategy || 'A DISPATCH').replace(/[_-]+/g, ' ').toUpperCase().trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

// ═══════════════════════════════════════════════════════════════════════
// CAROUSEL HELPERS — shared across all carousel card templates.
// See docs/subsystems/... CAROUSEL_CONVENTIONS §4 and STEP3_READINESS §2.
// ═══════════════════════════════════════════════════════════════════════

/**
 * Mandatory continuity glyph on every carousel card. Zero-padded counter
 * pinned to one corner; same font / tracking / opacity across languages.
 *
 * See STEP3_READINESS §2.1.
 */
export function renderPageCounter({ index, total, position, fg, height, width, pad }) {
  // void guard — defensive; schema prevents, but helper shouldn't throw.
  if (!total || total < 1) return '';
  if (!width || !height) return '';

  const size = Math.max(11, Math.round(height * 0.016));
  const pos = position || 'bottom-right';
  let posCss = '';
  switch (pos) {
    case 'top-right':    posCss = `top:${pad}px;right:${pad}px;`; break;
    case 'top-left':     posCss = `top:${pad}px;left:${pad}px;`; break;
    case 'bottom-left':  posCss = `bottom:${pad}px;left:${pad}px;`; break;
    case 'bottom-right':
    default:             posCss = `bottom:${pad}px;right:${pad}px;`; break;
  }

  const content = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  return `<div data-testid="page-counter" style="
    position:absolute;
    ${posCss}
    font-family:ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size:${size}px;
    font-weight:500;
    letter-spacing:0.14em;
    opacity:0.55;
    color:${fg};
    z-index:5;
  ">${escapeHtml(content)}</div>`;
}

/**
 * Optional campaign-slug + brand-domain footer, mono, hairline-ruled above.
 * Called only when carouselTheme.campaign_slug is present — helper also
 * returns empty string defensively if slug is absent.
 *
 * Domain derivation matches existing brutalist/quiet brand-signoff-row
 * convention: `${brand_name}.com` lowercased. No multi-field priority
 * cascade — widen later if brand.domain / brand.site_url are added to the
 * brand kit shape.
 *
 * See STEP3_READINESS §2.2.
 */
export function renderRunningFooter({ slug, brand, fg, width, height, pad }) {
  if (!slug || typeof slug !== 'string' || !slug.trim()) return '';
  if (!brand) {
    console.warn('[renderRunningFooter] brand missing — skipping footer render');
    return '';
  }

  const size = Math.max(11, Math.round(height * 0.016));
  const domain = `${(brand?.brand_name || 'brand').toLowerCase()}.com`;
  const counterReservation = Math.round(width * 0.18);
  const maxWidth = width - pad * 2 - counterReservation;
  const content = `${slug.toUpperCase()} · ${domain}`;

  return `<div style="
    position:absolute;
    bottom:${pad}px;
    left:${pad}px;
    max-width:${maxWidth}px;
    padding-top:${Math.round(size * 0.5)}px;
    border-top:1px solid ${fg};
    border-top-color:${fg};
    font-family:ui-monospace, 'SFMono-Regular', Menlo, monospace;
    font-size:${size}px;
    font-weight:500;
    letter-spacing:0.14em;
    opacity:0.55;
    color:${fg};
    white-space:nowrap;
    overflow:hidden;
    text-overflow:ellipsis;
    z-index:5;
  ">${escapeHtml(content)}</div>`;
}

/**
 * Resolve the ground hex for a card. Cover and CTA always return
 * ground_primary. Interior cards rotate through ground_rotation when
 * present, wrapping via modulo if rotation.length < interiorCount.
 *
 * See STEP3_READINESS §2.3.
 */
const _resolveGroundWarned = new Set();
export function resolveCardGround({ role, index, carouselTheme, colors }) {
  const palette = carouselTheme?.palette_lock || {};
  const primary = palette.ground_primary || colors?.shadow || '#0F1223';

  if (role === 'cover' || role === 'cta') return primary;

  // interior
  const rotation = Array.isArray(palette.ground_rotation) ? palette.ground_rotation : null;
  if (!rotation || rotation.length === 0) return primary;

  // index - 1 because cover is always index 0 and doesn't rotate.
  const rotIdx = Math.max(0, (index - 1)) % rotation.length;
  const chosen = rotation[rotIdx];
  if (!chosen) {
    const key = `rot[${rotIdx}]`;
    if (!_resolveGroundWarned.has(key)) {
      console.warn(`[resolveCardGround] missing hex at rotation index ${rotIdx} — falling back to ground_primary`);
      _resolveGroundWarned.add(key);
    }
    return primary;
  }
  return chosen;
}
