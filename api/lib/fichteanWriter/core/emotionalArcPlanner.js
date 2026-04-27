/**
 * Emotional Arc Planner — plans the emotion sequence BEFORE beats are written.
 *
 * Takes the topic, niche, driver, and research → returns an ordered sequence
 * of emotion targets, one per beat. The writer is then instructed to hit
 * each target as it writes the corresponding beat.
 *
 * This is what separates "well-structured" from "emotionally moving" scripts.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';

// ─── EMOTION VOCABULARY ────────────────────────────────────────────────────

// Controlled vocabulary of emotions the arc planner can use.
// Grouped for cross-reference with emotional drivers.
export const EMOTION_VOCABULARY = {
  // Surprise family
  curiosity: 'Mild intrigue; "tell me more"',
  surprise: 'Unexpected pattern break',
  shock: 'Paradigm disruption; "wait, what?"',
  awe: 'Vast, wondrous, bigger-than-self',
  wonder: 'Mystified delight',

  // Fear family
  unease: 'Something is off',
  dread: 'Heavy, slow-building fear',
  fear: 'Present danger felt',
  horror: 'The worst confirmed',
  panic: 'Immediate threat response',

  // Anger family
  indignation: 'This is unfair',
  outrage: 'Moral injury; this shouldn\'t happen',
  disgust: 'Moral repulsion',
  contempt: 'Looking down with judgment',

  // Sadness family
  concern: 'Mild worry for others',
  melancholy: 'Soft grief',
  grief: 'Deep loss',
  resignation: 'Accepting the inevitable',

  // Connection family
  recognition: 'That\'s me / I\'ve been there',
  empathy: 'Feeling with another',
  tenderness: 'Soft care',
  resolve: 'Determined to act',

  // Cognitive family
  doubt: 'Uncertainty, questioning',
  confusion: 'Disoriented; need resolution',
  realization: 'Click of understanding',
  vindication: 'Confirmed what I suspected',

  // Neutral anchors (grounding)
  calm: 'Settled, breathing',
  focus: 'Attention narrowed',
};

export const EMOTION_FAMILIES = {
  fear: ['unease', 'dread', 'fear', 'horror', 'panic'],
  anger: ['indignation', 'outrage', 'disgust', 'contempt'],
  sadness: ['concern', 'melancholy', 'grief', 'resignation'],
  wonder: ['curiosity', 'surprise', 'shock', 'awe', 'wonder'],
  connection: ['recognition', 'empathy', 'tenderness', 'resolve'],
  cognitive: ['doubt', 'confusion', 'realization', 'vindication'],
  neutral: ['calm', 'focus'],
};

// ─── ARC SCHEMA ─────────────────────────────────────────────────────────────

const ArcOutput = z.object({
  arc_name: z.string().describe('Short name for this emotional arc, e.g., "descent-to-horror", "curiosity-to-vindication", "recognition-to-resolve"'),
  arc_description: z.string().describe('One-sentence description of the emotional journey the viewer takes'),
  beat_emotions: z.array(z.object({
    beat_index: z.number().describe('0-based beat index'),
    beat_type: z.string().describe('Expected beat type (hook, context, escalation_1, escalation_2, climax, kicker, etc.)'),
    target_emotion: z.string().describe('Target emotion from the controlled vocabulary'),
    emotion_family: z.enum(['fear', 'anger', 'sadness', 'wonder', 'connection', 'cognitive', 'neutral']),
    intensity: z.number().min(1).max(10).describe('Intensity on a 1-10 scale. The arc\'s peak should be at the climax or kicker.'),
    instruction: z.string().describe('Specific instruction to the writer for hitting this emotion in this beat. E.g., "Open with a sensory detail that creates unease — no explanation yet."'),
  })).describe('One entry per beat. Must include hook, context, escalations, climax, and kicker at minimum.'),
  peak_beat_index: z.number().describe('0-based index of the beat with maximum intensity'),
  peak_emotion: z.string().describe('The peak emotion — the feeling the viewer should take away'),
  emotional_payoff: z.string().describe('1-2 sentence description of what the viewer feels at the END of the video — this should be the lasting impression'),
  kicker_strategy: z.string().describe('How the kicker converts the peak emotion into an action or reflection'),
});

// ─── SYSTEM PROMPT ─────────────────────────────────────────────────────────

function buildSystemPrompt() {
  const emotionList = Object.entries(EMOTION_VOCABULARY)
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join('\n');

  return `You are an emotional arc designer for short-form video. Your job is to plan WHAT the viewer should feel, beat by beat, BEFORE any writing happens.

Great content doesn't just inform — it MOVES. Information without emotional arc = forgettable. Emotional arc = memorable. The difference between "that was interesting" and "I need to share this" is emotional design.

THE CONTROLLED EMOTION VOCABULARY (use ONLY these):
${emotionList}

RULES FOR A STRONG ARC:
1. NEVER flat. If every beat has the same emotion, the viewer tunes out. Intensity must move.
2. CLIMB TO PEAK. The arc peaks at the climax OR kicker — not before. Context should be LESS intense than climax.
3. CONTRAST. The kicker's emotion often CONTRASTS the climax's (horror → tenderness, shock → vindication, outrage → resolve). This is what makes endings stick.
4. GROUND BEFORE LIFT. If the climax is shock, the hook needs baseline (curiosity, unease, recognition) to fall from.
5. MATCH THE DRIVER. Fear driver → fear family dominates; Wonder driver → wonder family; etc. But you can BRIDGE families at transitions.
6. SPECIFIC INSTRUCTIONS. The writer needs to know HOW to hit each emotion. "Open with a sensory detail that creates unease" beats "make the hook interesting."

STANDARD ARCS (reference patterns — adapt, don't copy):
- Descent: curiosity → unease → dread → horror → melancholy (fear-driven mysteries)
- Vindication: confusion → doubt → realization → vindication → resolve (injustice-driven)
- Ascension: calm → curiosity → wonder → awe → tenderness (wonder-driven)
- Recognition: focus → recognition → empathy → realization → resolve (identity-driven)
- Investigation: curiosity → surprise → doubt → shock → vindication (curiosity-driven)

Return a SPECIFIC arc for THIS topic and driver — not a generic pattern.`;
}

// ─── PLANNER FUNCTION ──────────────────────────────────────────────────────

/**
 * Plan the emotional arc for a short-form video BEFORE beats are written.
 *
 * @param {object} params
 * @param {string} params.topic - The video topic
 * @param {string} params.niche - Niche key
 * @param {string} [params.driver] - Emotional driver key (fear/identity/curiosity/injustice/wonder)
 * @param {string} [params.synthesis] - Research synthesis if available
 * @param {string} [params.surprisingAngle] - The surprising research angle if available
 * @param {number} [params.beatCount] - Expected beat count (default 7)
 * @param {string} params.userId - For cost logging
 * @param {string} [params.userEmail]
 * @returns {Promise<object|null>} Arc plan or null on failure
 */
export async function planEmotionalArc({
  topic,
  niche,
  driver,
  synthesis,
  surprisingAngle,
  beatCount = 7,
  userId,
  userEmail,
}) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) {
    console.warn('[emotionalArcPlanner] ANTHROPIC_API_KEY not set — skipping');
    return null;
  }

  const client = new Anthropic({ apiKey: anthropicKey });

  const userPrompt = `Plan the emotional arc for this short-form video.

TOPIC: ${topic}
NICHE: ${String(niche).replace(/_/g, ' ')}
${driver ? `EMOTIONAL DRIVER: ${driver}` : ''}
EXPECTED BEAT COUNT: ${beatCount}
${synthesis ? `\nRESEARCH SYNTHESIS:\n${synthesis}` : ''}
${surprisingAngle ? `\nSURPRISING ANGLE (likely Climax material):\n${surprisingAngle}` : ''}

Design the specific emotional arc for THIS video. Every beat gets a target emotion + intensity + instruction to the writer.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: buildSystemPrompt(),
      tools: [{
        name: 'emotional_arc',
        description: 'Plan the emotional arc',
        input_schema: zodToJsonSchema(ArcOutput),
      }],
      tool_choice: { type: 'tool', name: 'emotional_arc' },
      messages: [{ role: 'user', content: userPrompt }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) {
      console.error('[emotionalArcPlanner] Claude did not return arc');
      return null;
    }

    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'emotional_arc',
      input_tokens: response.usage?.input_tokens || 0,
      output_tokens: response.usage?.output_tokens || 0,
      model: 'claude-sonnet-4-6',
    }).catch(() => {});

    return toolUse.input;
  } catch (err) {
    console.error('[emotionalArcPlanner] Error:', err.message);
    return null;
  }
}

/**
 * Format the arc plan into a block for injection into the Writer's system prompt.
 */
export function formatArcForWriter(arc) {
  if (!arc) return '';

  const parts = [];
  parts.push('═══ EMOTIONAL ARC PLAN (hit these emotions in order) ═══');
  parts.push(`ARC: ${arc.arc_name} — ${arc.arc_description}`);
  parts.push(`PEAK: Beat ${arc.peak_beat_index} reaches ${arc.peak_emotion}`);
  parts.push(`EMOTIONAL PAYOFF (what viewer feels at end): ${arc.emotional_payoff}`);
  parts.push(`KICKER STRATEGY: ${arc.kicker_strategy}`);
  parts.push('');
  parts.push('PER-BEAT EMOTION TARGETS:');

  for (const be of arc.beat_emotions) {
    const bar = '█'.repeat(be.intensity) + '░'.repeat(10 - be.intensity);
    parts.push(`Beat ${be.beat_index} (${be.beat_type}): ${be.target_emotion} [${be.emotion_family}] ${bar} ${be.intensity}/10`);
    parts.push(`  → ${be.instruction}`);
  }

  parts.push('');
  parts.push('CRITICAL: Each beat must LAND its target emotion. A beat that hits information but misses emotion is a failed beat. The writer\'s job is both content AND feeling.');

  return parts.join('\n');
}
