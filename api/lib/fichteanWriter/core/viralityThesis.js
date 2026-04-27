/**
 * Virality Thesis — after a script is generated, explain WHY it should work
 * and flag remaining risks. Auto-applies obvious fixes so the user never
 * has to make a decision.
 *
 * This is the opposite of the Reviewer Pass:
 *   - Reviewer Pass: adversarial, finds FAILURES
 *   - Virality Thesis: explanatory, identifies STRENGTHS + auto-fixes risks
 *
 * Both can run on the same package. They answer different questions.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';

// ─── THESIS SCHEMA ─────────────────────────────────────────────────────────

const AutoFix = z.object({
  target_beat_index: z.number().describe('Which beat to fix (0-based)'),
  field: z.enum(['voiceover', 'visual_prompts', 'text_overlay', 'transition_out']).describe('Which field of the beat to update'),
  issue: z.string().describe('What\'s wrong (specific, not vague)'),
  old_value: z.string().describe('Current value (or summary if too long)'),
  new_value: z.string().describe('Proposed replacement'),
  confidence: z.enum(['high', 'medium', 'low']).describe('How confident the fix is correct — only "high" fixes are auto-applied'),
});

const RiskFlag = z.object({
  severity: z.enum(['high', 'medium', 'low']),
  issue: z.string().describe('What might go wrong'),
  location: z.string().describe('Where in the script (beat type or general)'),
  suggested_manual_fix: z.string().describe('What the user/creator should consider if they want to address this'),
});

const ThesisOutput = z.object({
  virality_thesis: z.string().describe('One-sentence explanation of why THIS script should work. Be specific about the psychological mechanism. NOT generic praise.'),
  pattern_match: z.string().describe('Which viral content pattern this resembles. E.g., "Paradox reveal with late-stage vindication (cf. mystery doc-Shorts)" or "Contrast format with recognition hook". Empty if novel.'),
  strongest_beat: z.object({
    beat_index: z.number(),
    why: z.string().describe('What makes this beat land'),
  }),
  weakest_beat: z.object({
    beat_index: z.number(),
    why: z.string().describe('What\'s underweight about this beat'),
    priority: z.enum(['critical', 'improvable', 'acceptable']),
  }),
  auto_fixes: z.array(AutoFix).describe('High-confidence fixes that should be applied automatically. Keep to 0-3 fixes — only the most obvious. Each fix must be a surgical replacement, not a rewrite.'),
  risk_flags: z.array(RiskFlag).describe('Remaining risks that need human judgement — the user will see these but may not act on them.'),
  predicted_audience_reaction: z.string().describe('One sentence: what will the typical viewer feel when this ends? Be specific.'),
  shareability_score: z.number().min(1).max(10).describe('Subjective estimate of share-worthiness 1-10. 8+ means the kicker is genuinely quotable.'),
});

// ─── SYSTEM PROMPT ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a virality analyst. You DO NOT rewrite scripts — you analyze them and identify surgical improvements.

MINDSET: "I've watched 10,000 viral short-form videos. I can tell within 5 seconds if something will work. My job is to explain WHY and fix only what's clearly broken."

YOUR TWO OUTPUTS:

1. THESIS: Why this script will work. One sentence. Specific mechanism.
   BAD: "Great hook, good flow, strong climax."
   GOOD: "Opens with a sensory paradox (peaceful morning + the specific statistic) that creates 3 simultaneous information gaps the viewer needs to close."

2. AUTO-FIXES: Only fixes you are HIGHLY confident about.
   Each fix is a SURGICAL replacement — not a rewrite.
   Examples of what to auto-fix:
   - Hook starts with a banned phrase ("Did you know...")
   - Kicker starts with "Turns out..."
   - A sentence has a semicolon or "which" clause
   - A visual prompt is too generic (under 20 words)
   - A filler word that adds no information

   Examples of what NOT to auto-fix (flag as risk instead):
   - Voice tone issues (that's subjective)
   - Climax that feels rushed (needs rewrite, not surgical fix)
   - Missing sensory details (that's structural)

BE TERSE. The user doesn't need essays. They need fixes.

SHAREABILITY SCORING:
- 9-10: Kicker is quotable, concept is novel, transitions are clean
- 7-8: Solid fundamentals, one or two weak spots
- 5-6: Works but forgettable — won't be shared
- Below 5: Structural issues a rewrite would help with`;

// ─── THESIS FUNCTION ───────────────────────────────────────────────────────

/**
 * Run virality thesis analysis on a production package.
 * Returns thesis + risk flags + high-confidence auto-fixes.
 *
 * @param {object} params
 * @param {object} params.pkg - The generated production package
 * @param {string} [params.userEmail] - For cost logging
 * @returns {Promise<object|null>} Thesis output or null on failure
 */
export async function runViralityThesis({ pkg, userEmail }) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) return null;

  const client = new Anthropic({ apiKey: anthropicKey });

  // Build a compact summary of the package for analysis
  const beatsSummary = pkg.beats.map((b, i) => {
    return `Beat ${i} (${b.beat_type}): "${b.voiceover}"
  Text overlay: "${b.text_overlay || '(none)'}"
  Transition: ${b.transition_out}
  Visuals: ${b.visual_prompts.map(vp => `"${vp.prompt.slice(0, 150)}..."`).join(' | ')}`;
  }).join('\n\n');

  const userPrompt = `Analyze this production package.

TITLE: ${pkg.title}
NICHE: ${pkg.niche}
NARRATION (${pkg.total_word_count} words): "${pkg.narration_full}"

BEATS:
${beatsSummary}

KICKER LOOP NOTE: "${pkg.loop_note || '(none)'}"
MUSIC: ${pkg.music?.style || 'unspecified'}, ${pkg.music?.energy_curve || ''}

Generate the thesis analysis. Be specific. Auto-fix only what you are highly confident about.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      tools: [{
        name: 'virality_thesis',
        description: 'Output the virality analysis',
        input_schema: zodToJsonSchema(ThesisOutput),
      }],
      tool_choice: { type: 'tool', name: 'virality_thesis' },
      messages: [{ role: 'user', content: userPrompt }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) return null;

    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'virality_thesis',
      input_tokens: response.usage?.input_tokens || 0,
      output_tokens: response.usage?.output_tokens || 0,
      model: 'claude-sonnet-4-6',
    }).catch(() => {});

    return toolUse.input;
  } catch (err) {
    console.error('[viralityThesis] Error:', err.message);
    return null;
  }
}

/**
 * Apply high-confidence auto-fixes to a production package.
 * Mutates a copy of the package and returns the new version.
 * Only 'high' confidence fixes are applied.
 *
 * @param {object} pkg - Production package
 * @param {Array} autoFixes - The thesis.auto_fixes array
 * @returns {object} { pkg: updatedPackage, applied: [{...fixesApplied}] }
 */
export function applyAutoFixes(pkg, autoFixes = []) {
  if (!autoFixes?.length) return { pkg, applied: [] };

  // Deep copy the beats array to avoid mutation
  const newBeats = pkg.beats.map(b => ({ ...b, visual_prompts: b.visual_prompts.map(vp => ({ ...vp })) }));
  const applied = [];

  for (const fix of autoFixes) {
    if (fix.confidence !== 'high') continue;
    const beat = newBeats[fix.target_beat_index];
    if (!beat) continue;

    if (fix.field === 'voiceover') {
      // Replace whole voiceover only if old_value approximately matches current
      if (beat.voiceover.includes(fix.old_value.slice(0, 30)) || beat.voiceover.length < 200) {
        beat.voiceover = fix.new_value;
        applied.push({ ...fix, beat_type: beat.beat_type });
      }
    } else if (fix.field === 'text_overlay') {
      beat.text_overlay = fix.new_value;
      applied.push({ ...fix, beat_type: beat.beat_type });
    } else if (fix.field === 'transition_out') {
      beat.transition_out = fix.new_value;
      applied.push({ ...fix, beat_type: beat.beat_type });
    } else if (fix.field === 'visual_prompts') {
      // For visual prompts, we need to know which one. Fallback: replace first.
      if (beat.visual_prompts?.[0]) {
        beat.visual_prompts[0].prompt = fix.new_value;
        applied.push({ ...fix, beat_type: beat.beat_type });
      }
    }
  }

  // Rebuild narration_full if voiceovers changed
  const updatedPkg = { ...pkg, beats: newBeats };
  if (applied.some(a => a.field === 'voiceover')) {
    updatedPkg.narration_full = newBeats.map(b => b.voiceover).join(' ');
    updatedPkg.total_word_count = updatedPkg.narration_full.split(/\s+/).filter(Boolean).length;
  }

  return { pkg: updatedPkg, applied };
}
