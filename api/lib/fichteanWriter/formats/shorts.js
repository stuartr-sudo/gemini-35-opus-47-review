/**
 * Shorts format adapter for the Fichtean Writer.
 *
 * Delegates generation to `api/lib/productionEngine.js` (which remains the
 * canonical Shorts engine — battle-tested, full character-reference system,
 * visual-mode branching). This adapter's job is to:
 *
 * 1. Accept the unified `generate()` input shape and map it onto
 *    `generateProductionPackage()`.
 * 2. Thread the new audience framing (awarenessKey, hatKey, hatEvidence)
 *    through to the system prompt.
 * 3. Return the production package unchanged — the Shorts pipeline
 *    downstream of generation (character injection, beat processing) is
 *    preserved exactly.
 *
 * Why not move the full engine here? The Shorts system prompt is tightly
 * coupled to niche blueprints, kinetic/comic modes, character references,
 * and the post-processing step that injects character descriptions into
 * visual prompts. Rewriting all of that in a single commit is high-risk
 * for zero user-visible benefit. We migrate incrementally: the core
 * modules are now the source of truth for craft rules, drivers, gates,
 * and audience framing, and the engine imports from them.
 */

import { generateProductionPackage } from '../../productionEngine.js';
import { runFullGate } from '../core/qualityGates.js';
import { validateHatAwarenessPairing } from '../core/deBonoSchwartz.js';
import { runWithQualityRetry } from '../core/gateRetry.js';

/**
 * Generate a Shorts production package via the centralized Fichtean Writer.
 *
 * @param {object} params
 * @param {string} params.topic - Topic/subject for the video
 * @param {string} params.niche - Niche key (e.g. 'ai_tech_news')
 * @param {object} params.keys - API keys bundle
 * @param {string} [params.brandUsername] - For cost logging
 * @param {string} [params.storyContext] - Optional real-world story context
 * @param {boolean} [params.creativeMode] - Push boundaries
 * @param {object} [params.brandProfile] - Brand profile (brand-mode only)
 * @param {object} [params.contentAngle] - Selected content angle (brand-mode only)
 * @param {('video'|'kinetic'|'comic')} [params.visualMode]
 * @param {number} [params.targetDurationSeconds]
 * @param {string} [params.emotionalDriver] - Override driver (fear/identity/curiosity/injustice/wonder)
 * @param {string} [params.audienceAwareness] - Schwartz stage (unaware/problem_aware/solution_aware/product_aware/most_aware)
 * @param {string} [params.deBonoLens] - Hat key (white/red/black/yellow/green/blue)
 * @param {object} [params.hatEvidence] - { insights: [], raw_evidence: [] } from AudienceResearchEngine
 * @param {boolean} [params.allowLowSignal] - Override the hat×awareness compatibility refusal
 * @param {boolean} [params.runQualityGate] - Run post-generation validators (default true)
 */
export async function generateShorts(params) {
  const {
    audienceAwareness,
    deBonoLens,
    hatEvidence,
    allowLowSignal = false,
    allowLowQuality = false,
    runQualityGate = true,
    brandProfile,
    ...rest
  } = params;

  // Validate hat × awareness pairing if both specified
  let pairingInfo = null;
  if (audienceAwareness && deBonoLens) {
    pairingInfo = validateHatAwarenessPairing(deBonoLens, audienceAwareness, { allowLowSignal });
    if (!pairingInfo.ok) {
      const err = new Error(pairingInfo.refusal_message);
      err.code = 'LOW_SIGNAL_PAIRING';
      err.alternatives = pairingInfo.alternatives;
      throw err;
    }
  }

  const audienceFramingMeta = pairingInfo ? {
    awareness: audienceAwareness,
    hat: deBonoLens,
    pairing_weight: pairingInfo.weight,
    pairing_rationale: pairingInfo.rationale,
  } : null;

  return runWithQualityRetry(
    async ({ _previousGateFailures }) => {
      // Delegate to the canonical Shorts engine, passing audience framing through
      const pkg = await generateProductionPackage({
        ...rest,
        brandProfile,
        _audienceFraming: {
          awarenessKey: audienceAwareness,
          hatKey: deBonoLens,
          hatEvidence,
          brandDomain: brandProfile?.brand_domain,
        },
        _designSystem: rest.designSystem || null,
        _previousGateFailures,
      });

      // Post-generation quality gate — result feeds runWithQualityRetry's decision
      let gateResult = null;
      if (runQualityGate && pkg.narration_full) {
        const lastBeat = pkg.beats?.[pkg.beats.length - 1];
        const kickerText = lastBeat?.beat_type === 'kicker' ? lastBeat.voiceover : null;
        gateResult = runFullGate({
          text: pkg.narration_full,
          kickerText,
          brandName: brandProfile?.brand_name || null,
          maxWords: 15,
        });
      }

      return {
        ...pkg,
        _format: 'shorts',
        _audience_framing: audienceFramingMeta,
        _quality_gate: gateResult,
      };
    },
    { allowLowQuality, formatLabel: 'shorts' }
  );
}

export default { generateShorts };
