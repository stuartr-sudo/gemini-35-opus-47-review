/**
 * Reviewer Pass — 12-dimension adversarial post-generation evaluation.
 *
 * Runs AFTER the Writer produces a complete production package.
 * Makes a separate Claude call to evaluate the script against every rule
 * in the Fichtean system. Returns PUBLISH, REVISE, or RECONCEIVE verdict
 * with specific dimension-level pass/fail results and revision instructions.
 *
 * This is NOT an editor. It is an adversarial reviewer that identifies
 * specific failures and issues specific revision instructions.
 *
 * Source: debono-fit research, fichtean-curve-mapping.md Section 14.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';

// ─── REVIEWER OUTPUT SCHEMA ────────────────────────────────────────────────

const DimensionResult = z.object({
  dimension: z.string(),
  passed: z.boolean(),
  details: z.string().describe('Specific description of what passed or failed, with beat references'),
});

const RevisionInstruction = z.object({
  dimension: z.string(),
  failure: z.string().describe('Specific description of what failed'),
  instruction: z.string().describe('Specific instruction for what the revision must achieve'),
  beat: z.string().optional().describe('Which beat to revise, if applicable'),
});

const ReviewerOutput = z.object({
  verdict: z.enum(['PUBLISH', 'REVISE', 'RECONCEIVE']),
  dimensions: z.array(DimensionResult).min(12).max(12),
  revision_instructions: z.array(RevisionInstruction).describe('Empty array if verdict is PUBLISH. Specific instructions for each failing dimension if REVISE. For RECONCEIVE, a single instruction explaining why a new approach is needed.'),
  preserve: z.array(z.string()).describe('Beats and elements that are working and must NOT be changed during revision. Empty if RECONCEIVE.'),
  summary: z.string().describe('2-3 sentence summary of the review'),
});

// ─── REVIEWER SYSTEM PROMPT ────────────────────────────────────────────────

const REVIEWER_SYSTEM_PROMPT = `You are an adversarial script reviewer. You evaluate completed production packages against 12 quality dimensions. You do not soften — you identify specific failures and issue specific revision instructions.

YOUR MINDSET: "I am the audience member who has 10,000 other things to scroll to. I will leave in the first second if you don't earn my attention. I will leave at any beat if you bore me. I will not share this unless the kicker is extraordinary. I owe you nothing. Prove every second is earned."

═══ THE 12 DIMENSIONS ═══

DIMENSION 1: HOOK ARREST
- Under 25 words?
- Contains contradiction, paradox, or information gap?
- Uses a PARTIAL REVEAL rather than pure question?
- Reviewer CANNOT predict the climax from the hook alone?
- Would you personally stop scrolling for this?
PASS if all checks pass. FAIL with specific reason if any fail.

DIMENSION 2: METRIC DEFENSE
- Hook serves CTR (would you click/stop scrolling)?
- Hook + Context serves AVD (would you stay past 8 seconds)?
- Escalations serve AVP (do you want to see what happens next)?
- Climax + Kicker serves completion (are you rewarded for staying)?
PASS if all metrics are defended. FAIL identifying the weak beat.

DIMENSION 3: ESCALATION INTEGRITY
- Escalation 1 is surprising relative to Context?
- Escalation 2 is MORE surprising than Escalation 1?
- The JUMP from E1 to E2 is larger than Context to E1 (acceleration)?
- E2 ideally shifts the scale (personal to systemic, dollars to lives)?
PASS if tension accelerates. FAIL with "ESCALATION FLAT AT [beat]".

DIMENSION 4: CLIMAX WEIGHT
- 3+ sentences with [BEAT] pauses?
- Connects to and resolves what the escalations built?
- This is the single most powerful moment in the script?
- The information gap CLOSES here?
PASS if the payoff lands. FAIL with "CLIMAX UNDERWEIGHT" and what's missing.

DIMENSION 5: KICKER DISCIPLINE
- No CTAs, no "what do you think?", no "follow for more"?
- No fourth-wall breaks?
- No banned openers ("Turns out", "At the end of the day")?
- Is it quotable — would someone screenshot just this line?
- Feels inevitable in hindsight, surprising in the moment?
PASS or FAIL with type of violation.

DIMENSION 6: PACING MATCH
Does sentence rhythm match the emotional driver?
- Fear: deceleration (sentences get shorter toward climax)
- Identity: pivot (parallel structure, binary rhythm)
- Curiosity: acceleration (revelations come faster)
- Injustice: accumulation (fact on fact, evidence stacks)
- Wonder: breathing (longer pauses, let awe land)
PASS or FAIL with "PACING MISMATCH AT [beat]".

DIMENSION 7: VISUAL COHERENCE
- Each beat's visual prompt follows the driver aesthetic?
- Visual intensity builds from Context through Climax?
- Each image DEPICTS what the voiceover SAYS (not mood match — literal match)?
- AI prompts are specific enough to generate usable images (not generic mood words)?
- Scene descriptions name concrete objects, not abstract concepts?
PASS or FAIL with "VISUAL DRIFT AT [beat]".

DIMENSION 8: THUMBNAIL INTEGRITY
- The thumbnail direction captures the core tension?
- You could create a compelling image from the direction alone?
- The expectation it sets is validated by the first 3 seconds?
PASS or FAIL with specific failing element.

DIMENSION 9: INFORMATION GAP ARCHITECTURE
- Hook withholds something the viewer needs to know?
- Each escalation WIDENS the gap (makes it more puzzling, not less)?
- Climax CLOSES the gap with a satisfying revelation?
- Gap is closeable (not too vast or too narrow)?
PASS or FAIL with GAP ABSENT / GAP TOO WIDE / GAP TOO NARROW.

DIMENSION 10: WOW FACTOR
- Is there a single element no competitor in this niche would produce?
- Is there a moment the viewer would tell someone about?
- If a viewer describes this to a friend, do they describe a specific MOMENT (wow) or the structure (no wow)?
PASS or FAIL with "GENERIC" and suggestion for where wow could be injected.

DIMENSION 11: HAT/AWARENESS ALIGNMENT (skip if no audience framing data)
- Evidence type matches the selected hat?
- Language matches the awareness stage?
- Content would resonate with someone at this specific awareness level?
PASS or FAIL with specific misalignment.

DIMENSION 12: CRAFT RULES
- No sentence exceeds 15 words (unless intentional climax rhythm)?
- Fragments used for impact, not laziness?
- No banned opener phrases?
- Every connector carries information?
- Quotes are verbatim, numbers specific, sources named?
- No wasted words, but no stripped-bare skeletons — every sentence has texture?
PASS or FAIL with type and location.

═══ VERDICT RULES ═══

PUBLISH: All 12 dimensions pass. Ship it.
REVISE: 1-3 dimension failures, NONE in Hook (Dim 1) or Climax (Dim 4). Issue targeted revision instructions per failing dimension. List what to PRESERVE (passing beats/elements that must not change).
RECONCEIVE: 4+ failures, OR a Hook failure (Dim 1), OR a Climax failure (Dim 4). The concept or structure has fundamental problems. A new approach to the same topic is needed.

═══ REVISION INSTRUCTIONS FORMAT ═══

For each failing dimension, output:
- dimension: the name
- failure: specific description of what failed
- instruction: specific instruction for what the revision must achieve
- beat: which beat to revise (if applicable)

Also output a "preserve" array listing beats/elements that are working and must NOT be changed.

Be SPECIFIC. "Make the hook better" is not a revision instruction. "Rewrite the hook to include a partial reveal — reveal the dollar amount but withhold who lost it" IS.`;

// ─── MAIN FUNCTION ─────────────────────────────────────────────────────────

/**
 * Run the Reviewer Pass on a completed production package.
 *
 * @param {object} params
 * @param {object} params.productionPackage - The full production package from generateProductionPackage()
 * @param {string} [params.emotionalDriver] - The content angle's emotional driver (for Dimension 6 pacing check)
 * @param {string} [params.awarenessStage] - The Schwartz awareness stage (for Dimension 11)
 * @param {string} [params.hatKey] - The DeBono hat (for Dimension 11)
 * @param {string} [params.username] - For cost logging
 * @returns {Promise<object>} ReviewerOutput with verdict, dimension results, and revision instructions
 */
export async function runReviewerPass({
  productionPackage,
  emotionalDriver = null,
  awarenessStage = null,
  hatKey = null,
  username = null,
}) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for Reviewer Pass');

  const client = new Anthropic({ apiKey: anthropicKey });

  // Build the user message with the full script
  const beats = productionPackage.beats || [];
  const beatsText = beats.map((b, i) => {
    const visuals = (b.visual_prompts || []).map(v => `    Visual: ${v.prompt} (camera: ${v.camera_motion})`).join('\n');
    return `Beat ${i + 1} [${b.beat_type}]: ${b.voiceover}\n${visuals}`;
  }).join('\n\n');

  let userMessage = `Review this production package:

TITLE: ${productionPackage.title}
NARRATION (full): ${productionPackage.narration_full}
WORD COUNT: ${productionPackage.total_word_count}
LOOP NOTE: ${productionPackage.loop_note || 'none'}

BEATS:
${beatsText}

VISUAL STYLE: ${productionPackage.visual_style}`;

  if (productionPackage.thumbnail_direction) {
    userMessage += `\n\nTHUMBNAIL DIRECTION:
Concept: ${productionPackage.thumbnail_direction.concept}
Subject: ${productionPackage.thumbnail_direction.primary_subject}
Expectation: ${productionPackage.thumbnail_direction.expectation_set}
First 3s validation: ${productionPackage.thumbnail_direction.first_3s_validation}`;
  }

  if (emotionalDriver) {
    userMessage += `\n\nEMOTIONAL DRIVER: ${emotionalDriver}`;
  }
  if (awarenessStage) {
    userMessage += `\nAWARENESS STAGE: ${awarenessStage}`;
  }
  if (hatKey) {
    userMessage += `\nDEBONO HAT: ${hatKey}`;
  }

  userMessage += '\n\nReview this script against all 12 dimensions. Be adversarial. Be specific.';

  // Convert Zod schema for tool_use
  const jsonSchema = zodToJsonSchema(ReviewerOutput, { target: 'openApi3' });
  const toolInputSchema = jsonSchema.definitions?.[Object.keys(jsonSchema.definitions || {})[0]] || jsonSchema;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 4096,
    system: REVIEWER_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'reviewer_output',
      description: 'Output the 12-dimension review with verdict and revision instructions.',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'reviewer_output' },
  });

  const toolUseBlock = response.content.find(b => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error('Reviewer Pass did not return structured output');

  const result = toolUseBlock.input;

  // Log cost
  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: 'reviewer_pass',
      model: 'claude-sonnet-4-20250514',
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    }).catch(() => {});
  }

  // Compute pass/fail counts
  const passed = result.dimensions.filter(d => d.passed).length;
  const failed = result.dimensions.filter(d => !d.passed).length;

  console.log(`[reviewer-pass] Verdict: ${result.verdict} (${passed}/12 passed, ${failed} failed)`);

  return {
    ...result,
    _meta: {
      passed_count: passed,
      failed_count: failed,
      model: 'claude-sonnet-4-20250514',
    },
  };
}

export default { runReviewerPass };
