/**
 * Email Sequence format adapter for the Fichtean Writer.
 *
 * Delegates to api/lib/emailProductionEngine.js with:
 *   - hat × awareness pairing validation
 *   - audience-framing injection (via _audienceFraming)
 *   - blocking quality gate with one retry on critical violations
 *     (via runWithQualityRetry — see core/gateRetry.js)
 *
 * Kept structurally parallel to formats/shorts.js + formats/carousel.js so
 * every format adapter has the same observability surface and the same
 * "fail loud, retry once, throw on second failure" behavior.
 */
import { generateEmailSequence } from '../../emailProductionEngine.js';
import { validateHatAwarenessPairing } from '../core/deBonoSchwartz.js';
import { runWithQualityRetry } from '../core/gateRetry.js';

export async function generateEmail(params) {
  const {
    audienceAwareness,
    deBonoLens,
    hatEvidence,
    allowLowSignal = false,
    allowLowQuality = false,
    brandProfile,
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
      const pkg = await generateEmailSequence({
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

      return {
        ...pkg,
        _format: 'email_sequence',
      };
    },
    { allowLowQuality, formatLabel: 'email_sequence' }
  );
}

export default { generateEmail };
