/**
 * Visual Storytelling Language — plans cinematic grammar BEFORE the draft.
 *
 * Outputs a Visual Language Plan:
 *   - Shot ladder per beat (wide/medium/close-up progression)
 *   - Visual rhyming pair (hook ↔ climax)
 *   - Color journey (palette evolution across beats)
 *   - Motif throughline (a recurring object/symbol that transforms)
 *
 * The plan is formatted as a text block injected into the Writer's system
 * prompt. The Writer uses it when writing visual_prompts for each beat.
 *
 * Congruent with the video model registry (Veo/Kling/PixVerse/Wan) —
 * shot types are named in terms these models render well.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';

// ─── CONTROLLED VOCABULARY ─────────────────────────────────────────────

// Shot types that render well across Veo/Kling/PixVerse/Wan
export const SHOT_TYPES = {
  extreme_wide: 'Landscape/environment. Subject is tiny or absent. Establishes SCALE.',
  wide: 'Full body + significant environment. Subject clearly visible, context dominant. Good for establishing.',
  medium_wide: 'Subject from knees/waist up, environment still reads. Workhorse shot.',
  medium: 'Subject from waist up. Most intimate establishing shot. Faces and hands visible.',
  medium_close: 'Subject from chest up. Emotional register.',
  close_up: 'Subject head + shoulders. Emotion is primary. Environment recedes.',
  extreme_close_up: 'Face / eye / hand / object detail. Maximum emotional intensity.',
  insert: 'Just a detail — a watch, a wound, a document. Inserts break the rhythm and land meaning.',
  over_shoulder: 'Viewer looks past a foreground subject at another. Witness or confrontation.',
  pov: 'First-person perspective. Viewer IS the subject.',
  tracking: 'Moving camera follows subject. Dynamic.',
  aerial: 'Overhead / drone shot. God view.',
};

// How shots climb through a beat sequence (Fichtean ladder)
export const STANDARD_LADDERS = {
  cold_approach: ['extreme_wide', 'wide', 'medium_wide', 'medium_close', 'close_up', 'extreme_close_up', 'insert'],
  intimate_pullback: ['extreme_close_up', 'close_up', 'medium', 'medium_wide', 'wide', 'extreme_wide'],
  investigation: ['wide', 'insert', 'medium_close', 'extreme_close_up', 'over_shoulder', 'medium', 'close_up'],
  paradox: ['medium', 'medium', 'extreme_close_up', 'wide', 'extreme_close_up', 'insert', 'close_up'],
};

export const COLOR_JOURNEYS = {
  descent: 'Warm muted dusk → cold blue-gray → monochrome silver/black. Literal visual darkening.',
  ascent: 'Muted grey/overcast → warm golden light → saturated color and bloom.',
  paradox: 'Saturated normalcy → desaturated unease → harsh contrast → impossible blue/red bloom.',
  confession: 'Warm domestic amber → cool honesty → single saturated accent color.',
  revelation: 'Muted baseline → single accent color that appears in every beat → final frame flooded with that color.',
  investigation: 'Cold fluorescent → yellow document light → single red/green accent on the clue.',
};

// ─── SCHEMA ────────────────────────────────────────────────────────────

const VisualPlanSchema = z.object({
  shot_ladder: z.array(z.object({
    beat_index: z.number(),
    beat_type: z.string(),
    shot_type: z.string().describe('One of the shot types from the vocabulary'),
    rationale: z.string().describe('Why this shot at this beat — 1 sentence'),
  })).describe('One entry per beat (6-10). The ladder must climb toward the climax and release in the kicker.'),

  visual_rhyme: z.object({
    hook_subject: z.string().describe('What the hook visual shows (subject + composition + lighting)'),
    climax_subject: z.string().describe('What the climax visual shows — must echo the hook composition while transforming its meaning'),
    rhyme_mechanism: z.string().describe('HOW the two visuals rhyme — same framing? same object repositioned? same lighting reversed? same character transformed?'),
  }),

  color_journey: z.object({
    journey_type: z.string().describe('Named journey pattern'),
    per_beat_palette: z.array(z.object({
      beat_index: z.number(),
      primary: z.string().describe('Dominant color at this beat'),
      accent: z.string().describe('Accent color — often the motif\'s color'),
      mood: z.string().describe('Short mood label (e.g., "warm nostalgia", "cold dread", "clinical white")'),
    })),
    accent_color: z.string().describe('The single color that threads the whole journey (appears in every beat)'),
  }),

  motif: z.object({
    name: z.string().describe('Short motif name (e.g., "the broken watch", "the red door", "the empty chair")'),
    description: z.string().describe('Precise physical description for visual consistency'),
    transformation: z.string().describe('How the motif transforms in meaning across beats'),
    appears_in_beats: z.array(z.number()).describe('Beat indices where motif appears. Should be most beats, if not all.'),
  }),

  camera_motion_principle: z.string().describe('One sentence: how camera motion relates to emotional intensity. E.g., "Static until escalation, tracking through climax, locked-off in kicker."'),

  mode_notes: z.string().describe('Specific notes for the visual mode (video/kinetic/comic). For video mode: which shots work best for I2V. For kinetic: animation style. For comic: panel composition.'),
});

const SYSTEM_PROMPT = `You are a cinematographer / director of photography for short-form video. You design the VISUAL LANGUAGE before the writer writes the visual prompts.

Your output guides the writer to produce cinematically coherent visual_prompts — not disconnected images per beat.

FOUR ELEMENTS YOU DESIGN:

1. SHOT LADDER — the progression of shot types across beats
Good ladders CLIMB toward the climax and pivot at key moments. A hook is often wide-or-close (extremes) for maximum impact. A climax is usually extreme_close_up OR insert for emotional density. Every beat earns its shot type.

BAD LADDER (flat): medium → medium → medium → medium → medium → medium → medium
GOOD LADDER (climbs): wide → medium_close → medium → close_up → extreme_close_up → insert → wide (pullback release)

2. VISUAL RHYME — the hook and climax visuals must ECHO each other
Same composition, same framing, same subject, but MEANING transformed. This is how a 60-second video feels cinematic. The viewer doesn't consciously notice the rhyme — it hits them subconsciously as "this is resolved."

BAD: Hook = detective entering room; Climax = evidence on screen. (no rhyme)
GOOD: Hook = close-up of a wedding ring on a table; Climax = same ring now on a severed hand. (exact composition, transformed meaning)

3. COLOR JOURNEY — the palette evolves through the video
Great shorts don't have one color grade — they have a JOURNEY. The viewer feels the emotional arc through color shifts. Specify a palette per beat + an ACCENT color that threads through every beat.

BAD: Same palette throughout. Feels flat.
GOOD: Beat 1 warm amber dusk → Beat 3 cold blue → Beat 5 single crimson accent appears → Beat 7 flooded in crimson.

4. MOTIF — one object/symbol that appears in every beat and transforms
The motif is the visual throughline. Same physical object, different placement/lighting/meaning in each beat. This is what makes a short feel like a short FILM.

BAD: Motif shown once, then forgotten.
GOOD: The folded letter — on a pillow (beat 1), unfolded (beat 3), held in hands (beat 5), torn in half (beat 7).

CONGRUENCE WITH AI VIDEO MODELS:
The shots you choose must be renderable by Veo 3.1, Kling, PixVerse. Avoid shots that don't animate well:
- Avoid rapid camera motions that models struggle with (whip pans, crash zooms)
- Prefer slow push-in, slow orbit, subtle drift
- Close-ups and inserts are easiest to animate well
- Wide shots work for establishing but motion must be gentle

FOR KINETIC MODE: Shots become ANIMATED STILLS. Favor insert shots (easy to zoompan), close-ups (dramatic push-in), and compositions with clear depth (parallax works).

FOR COMIC MODE: Shots become COMIC PANELS in a grid. Favor more medium shots + inserts. Wide shots work as "splash panels" but only 1-2 per page.`;

/**
 * Plan the visual language for a short-form video.
 */
export async function planVisualLanguage({ topic, niche, beatCount = 7, visualMode = 'video', emotionArc, userId, userEmail }) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) return null;

  const client = new Anthropic({ apiKey: anthropicKey });

  const arcBlock = emotionArc
    ? `\nEMOTIONAL ARC: ${emotionArc.arc_description || ''}\nPeak at beat ${emotionArc.peak_beat_index}.\nPer-beat emotions: ${(emotionArc.beat_emotions || []).map(b => `beat ${b.beat_index}=${b.target_emotion}`).join(', ')}`
    : '';

  const userPrompt = `Plan the visual language for this video.

TOPIC: ${topic}
NICHE: ${String(niche).replace(/_/g, ' ')}
VISUAL MODE: ${visualMode}
BEAT COUNT: ${beatCount}
${arcBlock}

Design the complete visual language: shot ladder, rhyme, color journey, motif, camera motion principle.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      tools: [{ name: 'visual_plan', description: 'Output visual language plan', input_schema: zodToJsonSchema(VisualPlanSchema) }],
      tool_choice: { type: 'tool', name: 'visual_plan' },
      messages: [{ role: 'user', content: userPrompt }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) return null;

    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'visual_language_plan',
      input_tokens: response.usage?.input_tokens || 0,
      output_tokens: response.usage?.output_tokens || 0,
      model: 'claude-sonnet-4-6',
    }).catch(() => {});

    return toolUse.input;
  } catch (err) {
    console.error('[visualLanguage] Planning failed:', err.message);
    return null;
  }
}

/**
 * Format a visual plan into a writer-facing instruction block.
 */
export function formatVisualPlanForWriter(plan) {
  if (!plan) return '';
  const parts = [];
  parts.push('═══ VISUAL LANGUAGE PLAN (apply to visual_prompts) ═══');

  if (plan.shot_ladder?.length) {
    parts.push('SHOT LADDER (one shot type per beat):');
    for (const s of plan.shot_ladder) {
      parts.push(`  Beat ${s.beat_index} (${s.beat_type}): ${s.shot_type} — ${s.rationale}`);
    }
    parts.push('');
  }

  if (plan.visual_rhyme) {
    parts.push('VISUAL RHYME (hook and climax must echo):');
    parts.push(`  HOOK visual: ${plan.visual_rhyme.hook_subject}`);
    parts.push(`  CLIMAX visual: ${plan.visual_rhyme.climax_subject}`);
    parts.push(`  RHYME MECHANISM: ${plan.visual_rhyme.rhyme_mechanism}`);
    parts.push('');
  }

  if (plan.color_journey) {
    parts.push(`COLOR JOURNEY: ${plan.color_journey.journey_type}`);
    parts.push(`  Accent color (threads through every beat): ${plan.color_journey.accent_color}`);
    if (plan.color_journey.per_beat_palette?.length) {
      parts.push('  Per-beat palette:');
      for (const p of plan.color_journey.per_beat_palette) {
        parts.push(`    Beat ${p.beat_index}: ${p.primary} + ${p.accent} [${p.mood}]`);
      }
    }
    parts.push('');
  }

  if (plan.motif) {
    parts.push(`MOTIF (appears in every beat, transforms in meaning): ${plan.motif.name}`);
    parts.push(`  Physical: ${plan.motif.description}`);
    parts.push(`  Transformation: ${plan.motif.transformation}`);
    parts.push(`  Appears in beats: ${plan.motif.appears_in_beats?.join(', ')}`);
    parts.push('');
  }

  if (plan.camera_motion_principle) {
    parts.push(`CAMERA MOTION PRINCIPLE: ${plan.camera_motion_principle}`);
    parts.push('');
  }

  if (plan.mode_notes) {
    parts.push(`MODE NOTES: ${plan.mode_notes}`);
    parts.push('');
  }

  parts.push('CRITICAL: Each visual_prompt must honor:');
  parts.push('1. The specified shot type for that beat');
  parts.push('2. The per-beat color palette');
  parts.push('3. The motif (described physically, integrated into the composition)');
  parts.push('The visual rhyme: hook and climax prompts must explicitly echo composition/framing.');

  return parts.join('\n');
}
