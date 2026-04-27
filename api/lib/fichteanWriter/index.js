/**
 * Fichtean Writer — Centralized writing engine.
 *
 * Entry point. Dispatches to the remaining format adapters (shorts / email
 * sequence / podcast / ad brief). Post / carousel / social / ad copy are no
 * longer handled here — they flow through the unified contentProducer
 * (`api/lib/contentProducer/`) which produces every slot in ONE Opus 4.7
 * call per topic via the produce_content_pack tool.
 *
 * Each format adapter accepts the same audience framing inputs:
 *   - emotionalDriver: fear | identity | curiosity | injustice | wonder
 *   - audienceAwareness: unaware | problem_aware | solution_aware | product_aware | most_aware
 *   - deBonoLens: white | red | black | yellow | green | blue
 *   - hatEvidence: { insights: [], raw_evidence: [] }
 *
 * All formats use Claude Opus 4.7 with tool_use + Zod validation.
 */

import { generateShorts } from './formats/shorts.js';
import { generateEmail } from './formats/email_sequence.js';
import { generatePodcast } from './formats/podcast.js';
import { generateAdBrief } from './formats/ad_brief.js';
import { extractAudienceFraming } from '../audienceResearchEngine.js';
import { getDesignSystemTokens } from '../getBrandKit.js';

// Format registry.
//
// REMOVED (2026-04-24 contentProducer rebuild):
//   - social_post / carousel / ad_meta / ad_linkedin / ad_google_rsa
//   Those formats are handled exclusively by the unified contentProducer
//   now. Any caller that previously routed through fichteanWriter.generate
//   for those formats must route through contentProducer.produceContent
//   instead. The old format adapter files (social_post.js / carousel.js /
//   ad_copy.js) have been deleted along with their underlying engines.
const FORMAT_ADAPTERS = {
  shorts: generateShorts,
  email_sequence: generateEmail,
  podcast: generatePodcast,
  ad_brief: generateAdBrief,
};

export const SUPPORTED_FORMATS = Object.keys(FORMAT_ADAPTERS);

/**
 * Generate content via the Fichtean Writer.
 *
 * If the caller provides a brandProfile with audience_research data
 * but has NOT set audienceAwareness/deBonoLens/hatEvidence, we
 * auto-populate from the research. This is the zero-config path:
 * run research once, then every generation automatically uses it.
 *
 * @param {object} params
 * @param {string} params.format - one of SUPPORTED_FORMATS
 * @param {object} [params.brandProfile] - Brand profile with optional audience_research
 * @param {object} [params.contentAngle] - Content angle (has emotional_driver)
 * @param {string} [params.audienceAwareness] - Manual override for awareness stage
 * @param {string} [params.deBonoLens] - Manual override for hat
 * @param {object} [params.hatEvidence] - Manual override for evidence
 * @param {...any} params - Format-specific params. See each adapter.
 */
export async function generate(params) {
  const { format, ...rest } = params;

  if (!format) {
    throw new Error(`fichteanWriter.generate() requires a format. Supported: ${SUPPORTED_FORMATS.join(', ')}`);
  }

  const adapter = FORMAT_ADAPTERS[format];
  if (!adapter) {
    // Helpful error for callers that haven't caught up with the rebuild.
    const legacyFormats = ['social_post','carousel','ad_meta','ad_linkedin','ad_google_rsa'];
    if (legacyFormats.includes(format)) {
      throw new Error(`Format "${format}" is no longer handled by fichteanWriter — it now flows through contentProducer.produceContent. See api/lib/contentProducer/index.js. The old format adapter has been deleted.`);
    }
    throw new Error(`Unknown format: ${format}. Supported: ${SUPPORTED_FORMATS.join(', ')}`);
  }

  // Auto-populate audience framing from brand research when available
  // but ONLY if the caller hasn't already specified the framing manually.
  const hasManualFraming = rest.audienceAwareness || rest.deBonoLens || rest.hatEvidence;
  const hasResearchData = rest.brandProfile?.audience_research?.hats;

  if (!hasManualFraming && hasResearchData) {
    const framing = extractAudienceFraming({
      audienceResearch: rest.brandProfile.audience_research,
      emotionalDriver: rest.contentAngle?.emotional_driver || rest.emotionalDriver || null,
      brandDomain: rest.brandProfile.brand_domain,
    });
    if (framing) {
      rest.audienceAwareness = framing.awarenessKey;
      rest.deBonoLens = framing.hatKey;
      rest.hatEvidence = framing.hatEvidence;
      console.log(`[fichteanWriter] Auto-populated audience framing from research: ${framing.hatKey}×${framing.awarenessKey} (${framing.hatEvidence?.raw_evidence?.length || 0} evidence items)`);
    }
  }

  // Auto-populate design system tokens from the attached brand kit. Only does
  // anything when the caller passed a brandKit (or it lives inside brandProfile)
  // AND the kit has production_defaults.design_system.tokens. Otherwise no-op.
  if (!rest.designSystem) {
    const tokens =
      getDesignSystemTokens(rest.brandKit) ||
      getDesignSystemTokens(rest.brandProfile?.brand_kit) ||
      null;
    if (tokens) {
      rest.designSystem = tokens;
      console.log(`[fichteanWriter] Auto-populated design system tokens (palette: ${tokens.colors?.tokens?.length || 0}, fonts: ${tokens.typography?.families?.length || 0})`);
    }
  }

  return adapter(rest);
}

// Re-export core primitives so callers can inspect/validate before calling generate().
export * from './core/deBonoSchwartz.js';
export * from './core/emotionalDrivers.js';
export * from './core/narrativeTheory.js';
export * from './core/visualGrammar.js';
export * from './core/soundGrammar.js';
export { buildDesignSystemSection, buildDesignSystemImagePrompt, COLOR_ROLES, FONT_ROLES, ICON_STYLES } from './core/designSystem.js';
export {
  UNIVERSAL_BANNED_PHRASES,
  BANNED_OPENERS,
  AI_CLICHES,
  CTA_PATTERNS,
  SELLING_PATTERNS,
  HEDGING_WORDS,
  SENTENCE_RULES,
  VISUAL_LANGUAGE_RULES,
  buildCraftRulesSection,
} from './core/craftRules.js';
export {
  validateBrandMode,
  validateSentenceDiscipline,
  validateBannedPhrases,
  validateKicker,
  runFullGate,
  runMicroGate,
} from './core/qualityGates.js';
export { runReviewerPass } from './core/reviewerPass.js';

// Re-export the research bridge helper
export { extractAudienceFraming } from '../audienceResearchEngine.js';

export default { generate, SUPPORTED_FORMATS };
