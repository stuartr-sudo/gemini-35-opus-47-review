/**
 * Quality Gate Retry — Blocks and retries on critical gate failures.
 *
 * Previously (advisory mode): format adapters ran `runFullGate` after
 * generation and attached the result as `_quality_gate` metadata. Critical
 * violations (brand-name leaks, kicker CTAs) were shown to the user as red
 * warnings but did NOT block or retry. If the model produced junk on the
 * first try, junk shipped.
 *
 * Now (blocking with retry, shipped 2026-04-19 Tier 2):
 *
 *   1. The caller passes a `generateFn({ _previousGateFailures })` which
 *      invokes the underlying engine and returns a result with `_quality_gate`
 *      attached.
 *   2. First pass: call with `_previousGateFailures: null`.
 *   3. Inspect the result's `_quality_gate`:
 *        - If `passed === true` (no critical violations) → return immediately.
 *        - Otherwise retry ONCE with the critical violations passed back so
 *          the engine can inject them into its system prompt as "issues to
 *          fix on this regeneration."
 *   4. If the retry still has critical violations:
 *        - If `allowLowQuality: true` was set, return the (flawed) result with
 *          `_quality_bypass: true` so downstream code can surface that the
 *          user chose to accept a known-bad draft.
 *        - Otherwise throw `QUALITY_GATE_FAILED` with the violation list.
 *
 * Warnings and info-level violations never block or retry — only `critical`
 * severity triggers the retry path.
 *
 * Retry cost: one extra engine call in the worst case (~$0.10 for Claude
 * Opus 4.7 Shorts, ~$0.08 for Carousel). Rare in practice — in testing
 * critical violations only tripped on brand-mode leaks and kicker CTAs.
 */

// Default attempts: first pass + one correction retry. Editorial-retry
// recursive calls (where the writer is being re-prompted with a judge's
// rewrite_instruction on top of the regular prompt) get one MORE attempt
// because the prompt is denser and the writer is more likely to over-
// or under-correct on the first compensation pass. Live brutalist test
// #2 (run a9e9f71b) hit this: editorial-retry attempt 1 emitted a 95-char
// description against a 90-char cap; attempt 2 hit the same cap. With
// MAX_ATTEMPTS=3 a third attempt would have landed.
const MAX_ATTEMPTS_DEFAULT                 = 2;
export const MAX_ATTEMPTS_EDITORIAL_RETRY  = 3;

/**
 * Wrap a generate function with quality-gate-aware retry.
 *
 * @param {function({ _previousGateFailures: object[]|null, attempt: number }): Promise<object>} generateFn
 *   Async function that produces a content package. Must return an object
 *   that includes `_quality_gate` (shape: { violations, summary, passed }).
 *   When `_previousGateFailures` is non-null, the function should pass it
 *   through to the engine so the system prompt can include "fix these" hints.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.allowLowQuality=false] - Bypass the throw on final failure.
 * @param {string} [opts.formatLabel='content'] - Used in error messages.
 * @param {number} [opts.maxAttempts] - Override the default attempts cap.
 *   Defaults to 2. Editorial-retry recursive calls in produceContent pass
 *   3 here so the writer has more room to land a clean retry under the
 *   denser rewrite-instruction prompt.
 * @returns {Promise<object>} The generated package with `_quality_retries` and
 *   (on bypass) `_quality_bypass` metadata added.
 * @throws {Error} with `code: 'QUALITY_GATE_FAILED'` if final attempt has
 *   critical violations and `allowLowQuality` is false.
 */
export async function runWithQualityRetry(generateFn, { allowLowQuality = false, formatLabel = 'content', maxAttempts = MAX_ATTEMPTS_DEFAULT } = {}) {
  let attempt = 0;
  let result = null;
  let previousFailures = null;

  while (attempt < maxAttempts) {
    result = await generateFn({ _previousGateFailures: previousFailures, attempt });
    const gate = result?._quality_gate;

    // Gate disabled or passing → accept this attempt
    if (!gate || gate.passed) {
      return { ...result, _quality_retries: attempt };
    }

    // Gate ran and has critical violations → prep retry
    previousFailures = extractCriticalViolations(gate.violations);
    attempt++;

    // If there were critical violations but somehow no extractable hints,
    // don't bother retrying — the engine can't act on nothing.
    if (previousFailures.length === 0) break;
  }

  // Final attempt still failing
  const gate = result?._quality_gate;
  if (!allowLowQuality) {
    const criticalCount = gate?.summary?.critical || 0;
    const err = new Error(
      `Quality gate failed on ${formatLabel} after ${attempt} attempt${attempt === 1 ? '' : 's'}: ${criticalCount} critical violation${criticalCount === 1 ? '' : 's'}. Pass { allowLowQuality: true } to bypass.`
    );
    err.code = 'QUALITY_GATE_FAILED';
    err.violations = gate?.violations || [];
    err.summary = gate?.summary || null;
    err.attempts = attempt;
    err.package = result; // attach the failed package so UI can show what was generated
    throw err;
  }

  return {
    ...result,
    _quality_retries: attempt,
    _quality_bypass: true,
  };
}

/**
 * Pull critical-severity violations out of a gate result into a shape the
 * engine system prompt can consume. We keep type + match + message so the
 * engine can say "you used 'link in bio' — don't, in this regeneration."
 */
function extractCriticalViolations(violations) {
  if (!Array.isArray(violations)) return [];
  return violations
    .filter(v => v.severity === 'critical')
    .map(v => ({
      // Preserve slot_key + field so the correction block on retry can
      // tell the LLM WHICH slot/field to fix. Without these, retries see
      // "[_ / _] type: match" — useless location signal — and Opus has to
      // guess where each violation lives. The contentProducer gate emits
      // both fields on every violation; older fichteanWriter pipelines
      // may not, so default to undefined → renders as '_' on the prompt.
      slot_key: v.slot_key,
      field: v.field,
      type: v.type,
      match: v.match,
      message: v.message,
    }));
}

/**
 * Build a short "fix these issues" block to inject into the engine system
 * prompt on retry. Returns null if no failures to inject.
 *
 * Intentionally terse — the engine's full craft rules are still in the
 * prompt. We just want to nudge the model to avoid the specific strings
 * that tripped the gate last time.
 */
export function buildGateCorrectionSection(previousFailures) {
  if (!Array.isArray(previousFailures) || previousFailures.length === 0) return null;

  const lines = previousFailures.map(f => {
    if (f.match) return `- ${f.type}: the string "${f.match}" appeared in your previous draft. Remove it completely. Rewrite with specific, non-generic language.`;
    return `- ${f.type}: ${f.message}`;
  });

  return `═══ CRITICAL REGENERATION NOTE — FIX THESE ISSUES ═══

Your previous draft was rejected by the quality gate for the following reasons:

${lines.join('\n')}

Produce a new draft that does NOT contain any of the flagged patterns. Do not simply substitute synonyms. Restructure whatever section contained the violation so the underlying pattern disappears.`;
}

export default { runWithQualityRetry, buildGateCorrectionSection };
