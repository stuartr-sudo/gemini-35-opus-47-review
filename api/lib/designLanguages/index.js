/**
 * Design Languages registry.
 *
 * Each language is a curated visual system — typography palette, composition
 * principles, image treatment defaults, colour usage rules, and an LLM system-
 * prompt fragment that drives the Composition Planner (Claude Opus 4.7).
 *
 * Brands are assigned ONE design language via brand_profiles.design_language_id.
 * The Composition Planner uses that language's rules to make editorial decisions
 * per render — which strategy to use, typography emphasis, image treatment, etc.
 *
 * Four designer languages are registered: brutalist, quiet_editorial,
 * magazine_cover_portrait, duotone_editorial. The 11 pre-designer languages
 * were stripped in Apr 2026 (carousel rebuild Phase C).
 */

import brutalist from './brutalist.js';
import quietEditorial from './quietEditorial.js';
import magazineCoverPortrait from './magazineCoverPortrait.js';
import duotoneEditorial from './duotoneEditorial.js';

export const DESIGN_LANGUAGES = {
  brutalist,
  quiet_editorial: quietEditorial,
  magazine_cover_portrait: magazineCoverPortrait,
  duotone_editorial: duotoneEditorial,
};

export const DESIGN_LANGUAGE_IDS = Object.keys(DESIGN_LANGUAGES);

/**
 * Look up a design language by ID. Returns null (not throws) if unknown —
 * callers decide whether to fall back or refuse render.
 */
export function getDesignLanguage(id) {
  return DESIGN_LANGUAGES[id] || null;
}

/**
 * List languages as { id, name, one_liner, references, fits } — for UI pickers.
 */
export function listDesignLanguages() {
  return DESIGN_LANGUAGE_IDS.map((id) => {
    const lang = DESIGN_LANGUAGES[id];
    return {
      id: lang.id,
      name: lang.name,
      one_liner: lang.one_liner,
      references: lang.references,
      fits: lang.fits,
    };
  });
}

/**
 * Suggest a design language for a brand profile. Soft heuristic — brand admin
 * ultimately picks. Returns one of: brutalist | quiet_editorial |
 * magazine_cover_portrait | duotone_editorial.
 */
export function suggestDesignLanguageFor(brandProfile) {
  const niche = (brandProfile?.primary_niche || '').toLowerCase();
  const tone = (brandProfile?.tone_override || '').toLowerCase();

  // brutalist — bold, confrontational, streetwear, activism, challenger
  if (['streetwear', 'challenger_dtc', 'provocateur', 'subculture', 'activism', 'cause', 'political', 'movement'].some((s) => niche.includes(s))) return 'brutalist';
  if (tone.includes('confrontational') || tone.includes('raw') || tone.includes('punk') || tone.includes('bold') || tone.includes('manifesto') || tone.includes('imperative')) return 'brutalist';

  // magazine_cover_portrait — personal brands, creators, fashion, editorial
  if (['personal_brand', 'creator', 'podcast', 'thought_leadership', 'executive_brand', 'fashion', 'beauty', 'apparel', 'editorial', 'lookbook'].some((s) => niche.includes(s))) return 'magazine_cover_portrait';

  // duotone_editorial — playful consumer, CPG, gaming, young lifestyle
  if (['food', 'beverage', 'cpg', 'consumer', 'lifestyle_young', 'gaming', 'crypto', 'web3', 'hyperpop'].some((s) => niche.includes(s))) return 'duotone_editorial';
  if (tone.includes('playful') || tone.includes('irreverent') || tone.includes('retro') || tone.includes('y2k')) return 'duotone_editorial';

  // quiet_editorial — default (premium, tech, B2B, wellness, institutional,
  // news, finance, hospitality, architecture, consulting)
  return 'quiet_editorial';
}

export default {
  DESIGN_LANGUAGES,
  DESIGN_LANGUAGE_IDS,
  getDesignLanguage,
  listDesignLanguages,
  suggestDesignLanguageFor,
};
