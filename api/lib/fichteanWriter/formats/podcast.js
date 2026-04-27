/**
 * Podcast format adapter for the Fichtean Writer.
 *
 * Delegates to api/lib/podcastProductionEngine.js with:
 *   - hat × awareness pairing validation
 *   - audience-framing injection (via _audienceFraming)
 *   - blocking quality gate with one retry on critical violations
 *     (via runWithQualityRetry — see core/gateRetry.js)
 *
 * Mirrors the social_post / carousel / shorts adapters so every format adapter
 * has the same observability surface and the same "fail loud, retry once,
 * throw on second failure" behavior.
 */
import { generateEpisodeBrief } from '../../podcastProductionEngine.js';
import { validateHatAwarenessPairing } from '../core/deBonoSchwartz.js';
import { runWithQualityRetry } from '../core/gateRetry.js';

export async function generatePodcast(params) {
  const {
    audienceAwareness,
    deBonoLens,
    hatEvidence,
    allowLowSignal = false,
    allowLowQuality = false,
    brandProfile,
    contentAngle,
    ...rest
  } = params;

  if (audienceAwareness && deBonoLens) {
    const pairing = validateHatAwarenessPairing(deBonoLens, audienceAwareness, { allowLowSignal });
    if (!pairing.ok) {
      const err = new Error(pairing.refusal_message);
      err.code = 'LOW_SIGNAL_PAIRING';
      err.alternatives = pairing.alternatives;
      throw err;
    }
  }

  return runWithQualityRetry(
    async ({ _previousGateFailures }) => {
      const pkg = await generateEpisodeBrief({
        ...rest,
        brandProfile,
        contentAngle,
        _audienceFraming: (audienceAwareness || deBonoLens || hatEvidence) ? {
          awarenessKey: audienceAwareness,
          hatKey: deBonoLens,
          hatEvidence,
          brandDomain: brandProfile?.brand_domain,
        } : null,
        _designSystem: rest.designSystem || null,
        _previousGateFailures,
      });

      return {
        ...pkg,
        _format: 'podcast',
      };
    },
    { allowLowQuality, formatLabel: 'podcast' }
  );
}

export default { generatePodcast };
