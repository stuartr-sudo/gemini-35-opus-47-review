// api/lib/contentProducer/outputConfig.js
//
// Constructs the per-topic output_config from brand + topic + overrides.
// This is the "dynamic" surface — shape varies per brand (different enabled
// formats + platforms), per topic (distiller can drop platforms), per-call.
//
// Reads:
//   brand_kit.colors                       — palette
//   brand_kit.prohibited_elements (text)   — split into array of phrases
//   brand_kit.production_defaults.carousel — slide_count, include_cta_card
//   brand_profiles.design_language_id      — primary style-language signal
//   brand_profiles.output_formats (text[]) — which formats this brand produces
//   brand_profiles.format_platforms (jsonb)— which platforms per format
//   brand_profiles.hard_rules (text[])     — inviolable brand rules
//   brand_profiles.voice_samples (text[])  — verbatim voice match
//   overrides.platforms_to_skip — per-call filter passed by the caller
//     (Distiller-emitted emission_guide is no longer schema-supported;
//     the filter is now a caller responsibility — see code below at the
//     "platforms_to_skip is no longer in the handoff schema" comment.)

import { z } from 'zod';
import { getPlacement } from '../compositionPlanner.js';
import { buildBrandPalette } from './brandPalette.js';
import { SUPPORTED_STYLE_LANGUAGES } from './slotContracts.js';

// NOTE: suggestDesignLanguageFor is deliberately NOT imported here. That helper
// guesses a style language from brand niche/tone — a silent fallback. This
// builder now REQUIRES brand_profile.design_language_id to be set explicitly.

// Platform → placement maps. Mirror workspaceRunner's existing maps so slot
// dimensions are always correct for the target placement.
const POST_PLATFORM_TO_PLACEMENT = {
  linkedin:  'linkedin_feed_4_5',
  instagram: 'meta_feed_4_5',
  facebook:  'meta_feed_4_5',
  threads:   'threads_feed_1_1',
  x:         'x_feed_16_9',
  pinterest: 'pinterest_pin_2_3',
  og_card:   'og_link_1_91',
};

const CAROUSEL_PLATFORM_TO_PLACEMENT = {
  linkedin:  'linkedin_feed_1_1',
  instagram: 'meta_feed_4_5',
  facebook:  'meta_feed_4_5',
  tiktok:    'meta_feed_4_5',   // TikTok 9:16 not yet in PLACEMENTS; fallback to Meta 4:5
};

const AD_PLATFORM_CONFIG = {
  meta:       { subplatform: 'meta',       placementId: 'meta_feed_1_1',      variations: 3 },
  facebook:   { subplatform: 'meta',       placementId: 'meta_feed_1_1',      variations: 3 },
  instagram:  { subplatform: 'meta',       placementId: 'meta_feed_4_5',      variations: 3 },
  linkedin:   { subplatform: 'linkedin',   placementId: 'linkedin_feed_1_91', variations: 3 },
  google:     { subplatform: 'google_rsa', placementId: null,                 variations: null },
  google_rsa: { subplatform: 'google_rsa', placementId: null,                 variations: null },
};

// Round-9 Schema #3: typed BrandPalette — was z.any() which let a malformed
// palette flow into renderEmission where `palette.paper.hex` would NPE on
// null/missing fields. The 7 roles below are exactly what buildBrandPalette
// returns — see api/lib/contentProducer/brandPalette.js:128-135.
const PaletteRoleSchema = z.object({
  hex:      z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a 6-digit hex'),
  hue_name: z.string(),
});
export const BrandPaletteSchema = z.object({
  ink:           PaletteRoleSchema,
  paper:         PaletteRoleSchema,
  accent:        PaletteRoleSchema,
  primary:       PaletteRoleSchema,
  shadow:        PaletteRoleSchema,
  duotone_dark:  PaletteRoleSchema,
  duotone_light: PaletteRoleSchema,
});

// Round-9 Schema #3: typed Placement (was z.any().nullable()). The renderer
// reads placement.id + placement.dimensions.{width,height} — guard the
// shape so a partial placement object doesn't NPE 3 hops down.
const PlacementSchema = z.object({
  id:         z.string(),
  dimensions: z.object({
    width:  z.number().int().positive(),
    height: z.number().int().positive(),
  }),
}).passthrough();  // allow extra placement fields (aspect labels, copy hints, etc.)

export const OutputConfigSchema = z.object({
  style_language: z.enum(SUPPORTED_STYLE_LANGUAGES),
  brand_rules: z.object({
    brand_name:          z.string(),
    brand_domain:        z.string().nullable(),
    hard_rules:          z.array(z.string()),
    voice_samples:       z.array(z.string()),
    prohibited_phrases:  z.array(z.string()),
  }),
  palette: BrandPaletteSchema,
  outputs: z.array(z.object({
    slot_key: z.string(),
    format:   z.enum(['post','carousel','ad']),
    platform: z.string(),
    placement: PlacementSchema.nullable(),
    role:      z.enum(['single_frame','cover','interior','cta','meta_variation','linkedin_variation','google_rsa']).optional(),
    slide_count: z.number().int().min(3).max(10).optional(),
    card_roles:  z.array(z.enum(['cover','interior','cta'])).optional(),
    variations:  z.number().int().nullable().optional(),
    subplatform: z.string().optional(),
  })).min(1),
});

/**
 * Parse a text field that may hold newline- or comma-separated prohibited
 * phrases into a clean string array.
 */
function parseProhibited(text) {
  if (!text || typeof text !== 'string') return [];
  return text
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Build the output_config for one topic.
 *
 * @param {object} args
 * @param {object} args.brandKit          — brand_kit row (colors, production_defaults, prohibited_elements)
 * @param {object} args.brandProfile      — brand_profiles row (design_language_id, output_formats, format_platforms, hard_rules, voice_samples, brand_name, brand_domain)
 * @param {object} args.topic             — { title, hook_concept, story_context, emotional_driver? }
 * @param {object} [args.brandHandoff]    — used for research.market_signals.platforms_to_skip if upstream filtered
 * @param {object} [args.distilledBrief]  — DEPRECATED alias for brandHandoff (transitional)
 * @param {object} [args.overrides]       — { style_language?, platforms_to_skip?, slide_count? }
 */
export function buildOutputConfig({ brandKit, brandProfile, topic, brandHandoff = null, distilledBrief = null, overrides = {} }) {
  const handoff = brandHandoff || distilledBrief;
  if (!brandKit)     throw new Error('buildOutputConfig: brandKit required');
  if (!brandProfile) throw new Error('buildOutputConfig: brandProfile required');

  // style_language MUST be set explicitly. No fallback to suggestion heuristics —
  // an unconfigured brand fails loudly rather than getting a silent default.
  const style_language = overrides.style_language || brandProfile.design_language_id;
  if (!style_language) {
    throw new Error('buildOutputConfig: brand_profile.design_language_id is not set. Configure it on the Brand Kit Output tab. No fallback — fails loudly.');
  }
  if (!SUPPORTED_STYLE_LANGUAGES.includes(style_language)) {
    throw new Error(`buildOutputConfig: unknown style_language "${style_language}". Must be one of: ${SUPPORTED_STYLE_LANGUAGES.join(', ')}`);
  }

  const brand_name = brandKit.brand_name || brandProfile.brand_name;
  if (!brand_name) {
    throw new Error('buildOutputConfig: brand_kit.brand_name (or brand_profile.brand_name) required — not set on this brand.');
  }

  // audience_research is MANDATORY. It shapes the Writer's entire content
  // approach: DeBono hat selection, awareness-stage framing, the raw-ammunition
  // verbatim quotes the Writer weaves into output. Without it, the Writer is
  // flying on per-topic distiller hints alone — no brand-level audience
  // baseline, no verbatim voice-of-customer, no hat-evidence to ground
  // emotional register. Quality degrades sharply. Fail loudly instead.
  if (!brandProfile.audience_research || typeof brandProfile.audience_research !== 'object' || Object.keys(brandProfile.audience_research).length === 0) {
    throw new Error(
      `buildOutputConfig: brand_profile.audience_research is required but is empty/null for brand "${brand_name}". `
      + `Run POST /api/brands/research?brand_profile_id=${brandProfile.id || '<PROFILE_ID>'} to populate it before generating content. `
      + `Audience research drives DeBono hat × Schwartz awareness framing — the Writer cannot produce on-register output without it.`
    );
  }

  const brand_rules = {
    brand_name,
    brand_domain:       brandProfile.brand_domain || null,
    hard_rules:         Array.isArray(brandProfile.hard_rules)    ? brandProfile.hard_rules    : [],
    voice_samples:      Array.isArray(brandProfile.voice_samples) ? brandProfile.voice_samples : [],
    prohibited_phrases: parseProhibited(brandKit.prohibited_elements),
  };

  const palette = buildBrandPalette(brandKit);

  // platforms_to_skip is no longer in the handoff schema (it was an editorial
  // decision the Distiller used to make). For now, only honour explicit
  // overrides. The Writer can decide to skip a platform via output_config
  // upstream if needed.
  const skipSet = new Set(overrides.platforms_to_skip || []);

  // enabled_formats MUST be set on brand_profiles.output_formats. No default
  // (was previously falling back to ['post','carousel','ad'] — that hid
  // misconfiguration by producing output for every format a brand might not want).
  const enabledFormats = Array.isArray(brandProfile.output_formats)
    ? brandProfile.output_formats
    : null;
  if (!enabledFormats || enabledFormats.length === 0) {
    throw new Error('buildOutputConfig: brand_profile.output_formats is empty. Configure which formats this brand produces on the Brand Kit Output tab.');
  }
  const formatPlatforms = brandProfile.format_platforms;
  if (!formatPlatforms || typeof formatPlatforms !== 'object' || Array.isArray(formatPlatforms)) {
    throw new Error('buildOutputConfig: brand_profile.format_platforms missing or not an object. Expected shape: { post: [...], carousel: [...], ad: [...] }. Configure per-format platforms on the Brand Kit Output tab.');
  }
  // Round-8 Agent 4 #7: each enabled format must have a non-empty STRING
  // ARRAY in format_platforms. Previously a misconfigured value (string,
  // null, object) silently produced zero outputs because we coerced via
  // `(formatPlatforms.post || [])` and the iteration did nothing useful.
  // Now: fail loud at config time so the user sees the shape mismatch.
  for (const fmt of enabledFormats) {
    const platforms = formatPlatforms[fmt];
    if (platforms === undefined) {
      throw new Error(`buildOutputConfig: format "${fmt}" is enabled in output_formats but missing from format_platforms. Add an entry like { ${fmt}: ["linkedin", ...] }.`);
    }
    if (!Array.isArray(platforms)) {
      throw new Error(`buildOutputConfig: format_platforms.${fmt} must be an array of platform strings. Got: ${typeof platforms}.`);
    }
    if (platforms.length === 0) {
      throw new Error(`buildOutputConfig: format_platforms.${fmt} is an empty array. Add at least one platform or remove "${fmt}" from output_formats.`);
    }
    for (const p of platforms) {
      if (typeof p !== 'string' || !p) {
        throw new Error(`buildOutputConfig: format_platforms.${fmt} contains a non-string entry (${JSON.stringify(p)}). Each platform must be a non-empty string.`);
      }
    }
  }

  const outputs = [];

  // ── post ───────────────────────────────────────────────────────────────
  if (enabledFormats.includes('post')) {
    for (const platform of (formatPlatforms.post || [])) {
      if (skipSet.has(platform)) continue;
      const placementId = POST_PLATFORM_TO_PLACEMENT[platform];
      if (!placementId) continue;
      const placement = getPlacement(placementId);
      if (!placement) continue;
      outputs.push({
        slot_key: `post.${platform}`,
        format:   'post',
        platform,
        placement,
        role:     'single_frame',
      });
    }
  }

  // ── carousel ───────────────────────────────────────────────────────────
  if (enabledFormats.includes('carousel')) {
    for (const platform of (formatPlatforms.carousel || [])) {
      if (skipSet.has(platform)) continue;
      const placementId = CAROUSEL_PLATFORM_TO_PLACEMENT[platform];
      if (!placementId) continue;
      const placement = getPlacement(placementId);
      if (!placement) continue;
      const slide_count = overrides.slide_count
        ?? brandKit.production_defaults?.carousel?.slide_count;
      if (!Number.isInteger(slide_count) || slide_count < 3 || slide_count > 10) {
        throw new Error(`buildOutputConfig: carousel.slide_count must be set on brand_kit.production_defaults.carousel (3-10). Got: ${slide_count}. No default.`);
      }
      const include_cta = brandKit.production_defaults?.carousel?.include_cta_card !== false;
      const card_roles = [
        'cover',
        ...Array(Math.max(0, slide_count - 2)).fill('interior'),
        include_cta ? 'cta' : 'interior',
      ];
      outputs.push({
        slot_key: `carousel.${platform}`,
        format:   'carousel',
        platform,
        placement,
        slide_count,
        card_roles,
      });
    }
  }

  // ── ad ─────────────────────────────────────────────────────────────────
  // Round-4 audit (Audit 5 #44 / Audit 4 #32): meta + facebook + instagram
  // all have subplatform='meta' but DIFFERENT placements (1:1 vs 4:5).
  // The previous dedupe was on `slot_key = ad.${subplatform}` so all three
  // collapsed to ONE meta slot using whichever placement came first. A
  // brand wanting both 1:1 and 4:5 ad creatives got only one. Now the
  // slot_key includes the placement id so each placement gets its own slot.
  if (enabledFormats.includes('ad')) {
    for (const platform of (formatPlatforms.ad || [])) {
      if (skipSet.has(platform)) continue;
      const cfg = AD_PLATFORM_CONFIG[platform];
      if (!cfg) continue;
      // slot_key = ad.<subplatform>.<placement> so meta_feed_1_1 and
      // meta_feed_4_5 produce distinct slots; dedupe still kicks in for
      // identical (subplatform, placement) pairs (e.g. meta + facebook
      // both → 1_1 → second one is dropped).
      const placementSuffix = cfg.placementId ? `.${cfg.placementId}` : '';
      const slot_key = `ad.${cfg.subplatform}${placementSuffix}`;
      if (outputs.some((o) => o.slot_key === slot_key)) continue;
      const placement = cfg.placementId ? getPlacement(cfg.placementId) : null;
      const role = cfg.subplatform === 'meta'
        ? 'meta_variation'
        : cfg.subplatform === 'linkedin' ? 'linkedin_variation' : 'google_rsa';
      outputs.push({
        slot_key,
        format:      'ad',
        platform,
        subplatform: cfg.subplatform,
        placement,
        role,
        variations:  cfg.variations,
      });
    }
  }

  const cfg = { style_language, brand_rules, palette, outputs };
  return OutputConfigSchema.parse(cfg);
}

export default { buildOutputConfig, OutputConfigSchema };
