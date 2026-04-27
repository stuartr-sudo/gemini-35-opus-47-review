// api/lib/contentProducer/brandPalette.js
//
// Extracts a role-tagged palette from a brand kit and attaches a
// natural-language hue name to each role. The Writer receives hue names;
// the compositor receives hex. Both always present.

import { normaliseBrandColors } from '../compositorTemplates/utils.js';

// 40-entry hue LUT. Each entry: [H-range-start, H-range-end, S-min, L-min, L-max, name].
// H is 0-360, S/L are 0-1. S-min filters out near-greys.
// Greys are handled separately below.
const HUE_LUT = [
  // reds
  [350, 360,   0.35, 0.20, 0.55, 'crimson'],
  [0,   15,    0.35, 0.20, 0.55, 'crimson'],
  [0,   15,    0.35, 0.55, 0.80, 'coral'],
  [15,  30,    0.35, 0.20, 0.50, 'rust'],
  [15,  30,    0.35, 0.50, 0.75, 'terracotta'],
  [15,  30,    0.35, 0.75, 0.90, 'peach'],
  // oranges / ambers
  [30,  45,    0.40, 0.30, 0.60, 'amber'],
  [30,  45,    0.40, 0.60, 0.85, 'apricot'],
  // yellows
  [45,  65,    0.35, 0.35, 0.60, 'mustard'],
  [45,  65,    0.35, 0.60, 0.85, 'butter yellow'],
  [45,  65,    0.35, 0.85, 0.95, 'faded sunlight'],
  // greens
  [65,  90,    0.25, 0.25, 0.55, 'olive'],
  [65,  90,    0.25, 0.55, 0.80, 'pear green'],
  [90,  150,   0.30, 0.25, 0.50, 'forest green'],
  [90,  150,   0.30, 0.50, 0.75, 'emerald'],
  [90,  150,   0.30, 0.75, 0.90, 'mint'],
  // teals / cyans
  [150, 190,   0.30, 0.25, 0.55, 'deep teal'],
  [150, 190,   0.30, 0.55, 0.80, 'ocean teal'],
  [150, 190,   0.30, 0.80, 0.92, 'seafoam'],
  [190, 220,   0.30, 0.20, 0.45, 'midnight teal'],
  [190, 220,   0.30, 0.45, 0.70, 'cerulean'],
  [190, 220,   0.30, 0.70, 0.88, 'powder blue'],
  // blues
  [220, 250,   0.30, 0.15, 0.40, 'deep indigo'],
  [220, 250,   0.30, 0.40, 0.65, 'cobalt'],
  [220, 250,   0.30, 0.65, 0.85, 'sky blue'],
  // purples
  [250, 290,   0.25, 0.15, 0.45, 'plum'],
  [250, 290,   0.25, 0.45, 0.70, 'violet'],
  [250, 290,   0.25, 0.70, 0.88, 'lavender'],
  // pinks / magentas
  [290, 330,   0.30, 0.30, 0.55, 'magenta'],
  [290, 330,   0.30, 0.55, 0.80, 'rose'],
  [290, 330,   0.30, 0.80, 0.92, 'blush'],
  // near-red wraparound
  [330, 350,   0.30, 0.30, 0.55, 'raspberry'],
  [330, 350,   0.30, 0.55, 0.80, 'pink'],
];

const GREY_RAMP = [
  [0.00, 0.07, 'obsidian'],
  [0.07, 0.18, 'graphite black'],
  [0.18, 0.32, 'slate'],
  [0.32, 0.48, 'steel grey'],
  [0.48, 0.62, 'dove grey'],
  [0.62, 0.78, 'pearl'],
  [0.78, 0.90, 'bone white'],
  // Pure white (l=1.0) was previously labelled 'warm cream' for everything
  // ≥0.90, which mis-described pure-white brand backgrounds. Split into
  // a tighter "warm cream" range + an explicit "white" cap.
  [0.90, 0.98, 'warm cream'],
  [0.98, 1.01, 'white'],
];

function hexToHsl(hex) {
  const h = String(hex || '').replace('#','').padStart(6,'0').slice(0,6);
  const r = parseInt(h.slice(0,2),16)/255;
  const g = parseInt(h.slice(2,4),16)/255;
  const b = parseInt(h.slice(4,6),16)/255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  const l = (max+min)/2;
  let s = 0, hue = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d/(2-max-min) : d/(max+min);
    switch (max) {
      case r: hue = ((g-b)/d + (g<b ? 6:0)); break;
      case g: hue = ((b-r)/d + 2); break;
      case b: hue = ((r-g)/d + 4); break;
    }
    hue *= 60;
  }
  return { h: hue, s, l };
}

export function hexToHueName(hex) {
  if (!hex) return 'undefined hue';
  const { h, s, l } = hexToHsl(hex);
  // Extremes go to the grey ramp regardless of small hue tint —
  // a near-black with a warm cast is still "graphite black", not "red".
  const isLowSaturation = s < 0.12;
  const isExtremeDark   = l < 0.18;
  const isExtremeLight  = l > 0.88;
  if (isLowSaturation || isExtremeDark || isExtremeLight) {
    for (const [lo, hi, name] of GREY_RAMP) {
      if (l >= lo && l < hi) return name;
    }
    return 'neutral grey';
  }
  for (const [hLo, hHi, sMin, lMin, lMax, name] of HUE_LUT) {
    if (h >= hLo && h < hHi && s >= sMin && l >= lMin && l < lMax) return name;
  }
  // Fallback: name by hue wedge (hit when S or L outside the LUT bands)
  if (h < 30)  return 'red-orange';
  if (h < 90)  return 'yellow-green';
  if (h < 150) return 'green';
  if (h < 210) return 'blue-teal';
  if (h < 270) return 'blue-violet';
  if (h < 330) return 'pink-magenta';
  return 'red';
}

/**
 * Build a palette keyed by role. Every role is always populated — falls back
 * via normaliseBrandColors' own fallback rules if not explicitly role-tagged,
 * and via last-resort defaults if normaliseBrandColors returns nulls.
 *
 * @param {object|Array} brandKitOrColors - full brand_kit row (with .colors),
 *                                           OR a bare colors array for convenience.
 * @returns {{
 *   ink:           {hex: string, hue_name: string},
 *   paper:         {hex: string, hue_name: string},
 *   accent:        {hex: string, hue_name: string},
 *   primary:       {hex: string, hue_name: string},
 *   shadow:        {hex: string, hue_name: string},
 *   duotone_dark:  {hex: string, hue_name: string},
 *   duotone_light: {hex: string, hue_name: string}
 * }}
 */
export function buildBrandPalette(brandKitOrColors) {
  // Accept either a brand_kit row or a bare colors array.
  const brandKitArg = Array.isArray(brandKitOrColors)
    ? { colors: brandKitOrColors }
    : (brandKitOrColors || {});
  // strict:true so the fail-loud guards below actually trigger when the
  // brand has no usable palette. The non-strict mode used by
  // legacy/Shorts renderers fills in placeholder hexes; here we want to
  // refuse to ship content for a brand that hasn't pinned ink/paper/accent.
  const n = normaliseBrandColors(brandKitArg, { strict: true });

  // CORE roles — MUST be resolvable. No silent defaults. A brand that doesn't
  // pin ink/paper/accent (or equivalents via normaliseBrandColors fallback
  // inference) fails loudly here rather than rendering with placeholder hexes.
  const ink = n.ink || n.shadow;
  if (!ink) {
    throw new Error('buildBrandPalette: no ink/shadow colour resolvable from brand_kit.colors. Pin at least ink, paper, accent on the Brand Kit Visual tab.');
  }
  const paper = n.paper;
  if (!paper) {
    throw new Error('buildBrandPalette: no paper colour resolvable from brand_kit.colors. Pin ink, paper, accent on the Brand Kit Visual tab.');
  }
  const accent = n.accent || n.primary;
  if (!accent) {
    throw new Error('buildBrandPalette: no accent/marker colour resolvable from brand_kit.colors. Pin accent (or primary) on the Brand Kit Visual tab.');
  }

  // Secondary roles: if not explicit, derive from the core three — these are
  // legitimate derivations, not silent placeholders. primary falls back to
  // accent (a brand without a distinct brand-primary uses its accent);
  // shadow falls back to ink (same dark reservoir); duotone_dark/light
  // fall back to shadow/primary per the compositor's own normalisation.
  const primary       = n.primary       || accent;
  const shadow        = n.shadow        || ink;
  const duotone_dark  = n.duotone_dark  || shadow;
  const duotone_light = n.duotone_light || primary;

  return {
    ink:           { hex: ink,          hue_name: hexToHueName(ink) },
    paper:         { hex: paper,        hue_name: hexToHueName(paper) },
    accent:        { hex: accent,       hue_name: hexToHueName(accent) },
    primary:       { hex: primary,      hue_name: hexToHueName(primary) },
    shadow:        { hex: shadow,       hue_name: hexToHueName(shadow) },
    duotone_dark:  { hex: duotone_dark, hue_name: hexToHueName(duotone_dark) },
    duotone_light: { hex: duotone_light,hue_name: hexToHueName(duotone_light) },
  };
}

/**
 * Prose section for the system prompt. Names every role + hex + hue AND
 * states where each role is used in each style language. This is the
 * "explicit placement, not vague" requirement from the spec.
 */
export function buildBrandPaletteSection(palette, styleLanguage) {
  const lines = [
    '═══ BRAND PALETTE — ROLE-TAGGED + NATURAL-LANGUAGE NAMES ═══',
    '',
    `palette.ink           = ${palette.ink.hex}           ("${palette.ink.hue_name}")`,
    `palette.paper         = ${palette.paper.hex}         ("${palette.paper.hue_name}")`,
    `palette.accent        = ${palette.accent.hex}        ("${palette.accent.hue_name}")  [a.k.a. marker]`,
    `palette.primary       = ${palette.primary.hex}       ("${palette.primary.hue_name}")`,
    `palette.shadow        = ${palette.shadow.hex}        ("${palette.shadow.hue_name}")`,
    `palette.duotone_dark  = ${palette.duotone_dark.hex}  ("${palette.duotone_dark.hue_name}")`,
    `palette.duotone_light = ${palette.duotone_light.hex} ("${palette.duotone_light.hue_name}")`,
    '',
    'USAGE RULES (PER STYLE LANGUAGE):',
  ];
  const rulesByLang = {
    brutalist: [
      '- marker_word on any headline → highlight_band colour = palette.accent (unless accent_ground variant, where it uses palette.paper)',
      '- image_prompt MUST name palette.shadow hue (photo_ground_dark) OR palette.paper hue (photo_ground_paper). image-free variants: image.prompt = null.',
      '- Logo placement is template-handled; do not reference logo colours in copy.',
      '- When you reference colours in copy or image_prompt, use hue names (never hex codes).',
    ],
    quiet_editorial: [
      '- marker_word highlight_band colour = palette.accent (used sparingly; Quiet is restrained)',
      '- No image — every emitted image must be { prompt: null, palette_references: [] }.',
      '- Headlines and body take on tonal restraint; do NOT reach for palette.accent unless the word genuinely benefits from emphasis.',
    ],
    duotone_editorial: [
      '- marker_word highlight_band colour = palette.primary (pops through the dark scrim).',
      '- image_prompt MUST reference BOTH palette.duotone_dark AND palette.duotone_light hue names in natural language. Required image — never null.',
      '- Do NOT name palette.accent or palette.paper in image_prompt — those are not part of the duotone mapping.',
    ],
    magazine_cover_portrait: [
      '- marker_word highlight_band colour = palette.accent (35% band height — editorial margin-mark feel).',
      '- Image is usually null (paper-led). When emitted, reference palette.ink hue for type contrast only.',
      '- Dateline eyebrow reads in palette.ink on palette.paper — tracked open, uppercase per compositor CSS.',
    ],
  };
  for (const rule of (rulesByLang[styleLanguage] || rulesByLang.quiet_editorial)) {
    lines.push(rule);
  }
  return lines.join('\n');
}

export default { buildBrandPalette, hexToHueName, buildBrandPaletteSection };
