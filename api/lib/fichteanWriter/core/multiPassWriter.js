/**
 * Multi-Pass Writer Orchestrator — advanced writing pipeline.
 *
 * Pipeline:
 *   1. Deep Research (Exa + Sonnet) — factual evidence
 *   2. Emotional Arc Planner (Sonnet) — per-beat emotion targets
 *   3. Draft Pass (Opus 4.7) — existing productionEngine with enriched inputs
 *   4. Critique Pass (Sonnet) — identifies weakest beat + generic sentences
 *   5. Revise Pass (Opus 4.7) — rewrites flagged beats, preserves strong ones
 *   6. Polish Pass (Haiku) — sentence-level tightening
 *   7. Virality Thesis + Auto-fixes (Sonnet) — explains + auto-corrects
 *   8. Sensory Validator (deterministic) — final grounding check
 *
 * Opt-in via params.advanced = true. Default path (no multi-pass) unchanged.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';
import { generateProductionPackage } from '../../productionEngine.js';
import { runDeepResearch, formatResearchForWriter } from './deepResearch.js';
import { planEmotionalArc, formatArcForWriter } from './emotionalArcPlanner.js';
import { planVisualLanguage, formatVisualPlanForWriter } from '../../visualLanguage.js';
import { runViralityThesis, applyAutoFixes } from './viralityThesis.js';
import { runSensoryValidator } from './sensoryValidator.js';
import { applyVoicePass } from '../../voicePass.js';
import { analyzeStructuralOutliers, formatOutlierBenchmarksForWriter } from '../../structuralOutliers.js';
import { queryWinningPatterns, formatWinningPatternsForWriter, captureScriptPattern } from '../../patternLearning.js';

// ─── CRITIQUE PASS SCHEMA ──────────────────────────────────────────────────

const CritiqueOutput = z.object({
  needs_revision: z.boolean().describe('True if any beat is weak enough to require rewriting'),
  weakest_beats: z.array(z.object({
    beat_index: z.number(),
    beat_type: z.string(),
    issues: z.array(z.string()).describe('Specific issues — generic language, missing sensory, flat emotion, predictable reveal, etc.'),
    revision_instruction: z.string().describe('Specific instruction for how to rewrite this beat. Reference the emotion target if arc-aware.'),
  })).describe('Beats that need revision. Empty if needs_revision is false.'),
  preserve_beats: z.array(z.number()).describe('Beat indices that are working — DO NOT touch in revise pass'),
  summary: z.string().describe('2-3 sentence critique summary'),
});

const CRITIQUE_SYSTEM_PROMPT = `You are an adversarial script critic. Your job: identify the weakest beats in a draft and give SPECIFIC instructions for how to fix them.

You are NOT rewriting. You are identifying failures and issuing revision directives.

BE HARSH BUT SPECIFIC. "The hook is weak" is useless. "The hook's second sentence restates the first and kills curiosity — cut to the specific detail" is useful.

WHAT TO FLAG:
- Generic language (sentences that could appear in any script about any topic)
- Missing sensory grounding (beat has no sound/texture/sight/specific detail)
- Predictable reveals (viewer can guess the climax from the hook alone)
- Flat emotion (beat doesn't hit its target emotion if arc provided)
- Connector overuse (same transition phrases)
- Filler words without information ("basically", "actually", "really")
- Hooks that start with banned phrases ("Did you know", "In this video", "Hey guys")
- Kickers that start with "Turns out..."
- Restatement (saying the same thing twice)

WHAT TO PRESERVE:
- Beats that do their job (hit emotion, carry new info, feel specific)
- Even if imperfect, don't flag if it's working

Be brutal but surgical. If ALL beats are working, return needs_revision: false.`;

async function runCritiquePass(pkg, arc, client) {
  const beatsSummary = pkg.beats.map((b, i) => {
    const emotionTarget = arc?.beat_emotions?.find(be => be.beat_index === i);
    const emotionLine = emotionTarget ? `\n  [Target emotion: ${emotionTarget.target_emotion} @ intensity ${emotionTarget.intensity}]` : '';
    return `Beat ${i} (${b.beat_type}):${emotionLine}\n  Voiceover: "${b.voiceover}"\n  Text overlay: "${b.text_overlay || '(none)'}"`;
  }).join('\n\n');

  const userPrompt = `Critique this draft script. Identify weakest beats + specific revision instructions.

TITLE: ${pkg.title}
NICHE: ${pkg.niche}
${arc ? `\nEMOTIONAL ARC: ${arc.arc_description}\nPeak at beat ${arc.peak_beat_index} (${arc.peak_emotion})` : ''}

BEATS:
${beatsSummary}`;

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2048,
    system: CRITIQUE_SYSTEM_PROMPT,
    tools: [{
      name: 'critique',
      description: 'Identify weakest beats and revision instructions',
      input_schema: zodToJsonSchema(CritiqueOutput),
    }],
    tool_choice: { type: 'tool', name: 'critique' },
    messages: [{ role: 'user', content: userPrompt }],
  });

  const toolUse = response.content.find(c => c.type === 'tool_use');
  return {
    critique: toolUse?.input || null,
    usage: response.usage,
  };
}

// ─── REVISE PASS SCHEMA ────────────────────────────────────────────────────

const ReviseOutput = z.object({
  revised_beats: z.array(z.object({
    beat_index: z.number(),
    voiceover: z.string(),
    text_overlay: z.string(),
    visual_prompts: z.array(z.object({
      prompt: z.string(),
      camera_motion: z.string(),
      duration_hint_seconds: z.number(),
      character_ids: z.array(z.string()),
    })).min(1),
    transition_out: z.string(),
  })).describe('Rewritten beats — same count as critique asked for. Beat indices must match the critique.'),
});

const REVISE_SYSTEM_PROMPT = `You are a script reviser. You rewrite specific beats based on critique instructions — NOTHING ELSE.

You will receive:
- The original full script
- Critique instructions for specific beats
- Beats that are working (must not be touched)

YOUR JOB: Output NEW versions of only the flagged beats. Follow the critique instructions literally. Maintain the emotional target and beat type.

RULES:
- Sentence under 15 words each
- No semicolons, no "which" clauses
- Fragmented rhythm where appropriate
- Keep the beat's role in the arc (hook still hooks, climax still climaxes)
- Preserve character names and facts from the research
- If the critique says "add sensory detail" — add ONE specific, concrete detail
- If the critique says "cut restatement" — compress to one sharp sentence

Do NOT rewrite beats not in the instructions. Do NOT add new beats. Stay surgical.`;

async function runRevisePass(pkg, critique, arc, research, client) {
  if (!critique?.weakest_beats?.length) return { revisedBeats: [], usage: null };

  const instructions = critique.weakest_beats.map(wb => {
    const emotionTarget = arc?.beat_emotions?.find(be => be.beat_index === wb.beat_index);
    const emotionHint = emotionTarget ? ` [Must hit emotion: ${emotionTarget.target_emotion}]` : '';
    return `Beat ${wb.beat_index} (${wb.beat_type})${emotionHint}:
  Issues: ${wb.issues.join('; ')}
  Instruction: ${wb.revision_instruction}
  Original voiceover: "${pkg.beats[wb.beat_index]?.voiceover || ''}"`;
  }).join('\n\n');

  const preserveText = critique.preserve_beats?.length
    ? `\n\nPRESERVE (do not touch): Beats ${critique.preserve_beats.join(', ')}`
    : '';

  const userPrompt = `Revise these beats per instructions.

TITLE: ${pkg.title}
NICHE: ${pkg.niche}
${research?.synthesis ? `\nRESEARCH SYNTHESIS (facts you may reference):\n${research.synthesis}` : ''}

REVISION INSTRUCTIONS:
${instructions}
${preserveText}

Output ONLY the revised beat versions, matching the original beat_index numbers.`;

  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 4096,
    system: REVISE_SYSTEM_PROMPT,
    tools: [{
      name: 'revised_beats',
      description: 'Output rewritten beats',
      input_schema: zodToJsonSchema(ReviseOutput),
    }],
    tool_choice: { type: 'tool', name: 'revised_beats' },
    messages: [{ role: 'user', content: userPrompt }],
  });

  const toolUse = response.content.find(c => c.type === 'tool_use');
  return {
    revisedBeats: toolUse?.input?.revised_beats || [],
    usage: response.usage,
  };
}

function applyRevisions(pkg, revisedBeats) {
  if (!revisedBeats?.length) return pkg;
  const newBeats = pkg.beats.map((beat, i) => {
    const rev = revisedBeats.find(r => r.beat_index === i);
    if (!rev) return beat;
    return {
      ...beat,
      voiceover: rev.voiceover,
      text_overlay: rev.text_overlay ?? beat.text_overlay,
      transition_out: rev.transition_out || beat.transition_out,
      visual_prompts: rev.visual_prompts || beat.visual_prompts,
    };
  });
  const narration_full = newBeats.map(b => b.voiceover).join(' ');
  const total_word_count = narration_full.split(/\s+/).filter(Boolean).length;
  return { ...pkg, beats: newBeats, narration_full, total_word_count };
}

// ─── POLISH PASS (Sonnet) ──────────────────────────────────────────────────

const POLISH_SYSTEM_PROMPT = `You polish voiceover prose at the sentence level. NEVER change meaning. NEVER cut sentences. NEVER add content.

WHAT YOU DO:
- Remove filler words that add no information: "basically", "actually", "really", "very", "incredibly", "just"
- Fix any sentence over 15 words by breaking it into two
- Replace semicolons with periods
- Replace "which" clauses with separate sentences
- Tighten wordy phrases: "in order to" → "to", "at this point" → "now", etc.

WHAT YOU DO NOT DO:
- Change the meaning or emphasis
- Replace words with synonyms for style
- Add new information or detail
- Reorder sentences
- Change punctuation style (em dashes, ellipses are allowed)
- Touch text_overlay or visual_prompts

Return the polished voiceover text only.`;

const POLISH_MODEL = 'claude-sonnet-4-6';
const POLISH_MAX_TOKENS = 8000; // generous ceiling — never truncate a polished beat

async function runPolishPass(pkg, client) {
  const polished = [];
  let totalUsage = { input_tokens: 0, output_tokens: 0 };

  // Polish each beat's voiceover via Sonnet (Haiku is not used in this pipeline).
  // NO FALLBACK: a polish failure throws so the operator sees it.
  for (let i = 0; i < pkg.beats.length; i++) {
    const beat = pkg.beats[i];
    if (!beat.voiceover || beat.voiceover.length < 20) {
      polished.push(beat.voiceover);
      continue;
    }

    const response = await client.messages.create({
      model: POLISH_MODEL,
      max_tokens: POLISH_MAX_TOKENS,
      system: POLISH_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `Polish this voiceover for a ${beat.beat_type} beat:\n\n${beat.voiceover}` }],
    });
    const text = response.content.find(c => c.type === 'text')?.text?.trim();
    if (!text) {
      throw new Error(`runPolishPass: beat ${i} (${beat.beat_type}) returned no polished text`);
    }
    polished.push(text);
    if (response.usage) {
      totalUsage.input_tokens += response.usage.input_tokens;
      totalUsage.output_tokens += response.usage.output_tokens;
    }
  }

  const newBeats = pkg.beats.map((b, i) => ({ ...b, voiceover: polished[i] }));
  const narration_full = polished.join(' ');
  const total_word_count = narration_full.split(/\s+/).filter(Boolean).length;

  return {
    pkg: { ...pkg, beats: newBeats, narration_full, total_word_count },
    usage: totalUsage,
  };
}

// ─── MAIN ORCHESTRATOR ─────────────────────────────────────────────────────

/**
 * Generate a production package using the multi-pass advanced pipeline.
 *
 * ALL passes are optional except Draft. Each pass can be disabled via params.
 *
 * @param {object} params - Same as generateProductionPackage PLUS:
 * @param {boolean} [params.runResearch=true] - Run deep research pre-writing
 * @param {boolean} [params.runArc=true] - Run emotional arc planner
 * @param {boolean} [params.runCritique=true] - Run critique + revise
 * @param {boolean} [params.runPolish=true] - Run polish pass
 * @param {boolean} [params.runThesis=true] - Run virality thesis + auto-fixes
 * @param {boolean} [params.runSensory=true] - Run sensory validator
 * @returns {Promise<object>} Production package with _passes metadata attached
 */
export async function generateProductionPackageAdvanced(params) {
  const {
    niche,
    topic,
    keys,
    userId,
    userEmail,
    brandUsername,
    storyContext,
    contentAngle,
    brandProfile,
    visualMode = 'video',
    targetDurationSeconds = 65,
    _audienceFraming,
    creativeMode = false,
    // Pass toggles (all default on)
    runResearch = true,
    runArc = true,
    runVisualLanguage = true,
    runCritique = true,
    runPolish = true,
    runThesis = true,
    runSensory = true,
    runVoice = true,
    runOutlierAnalysis = true,
    runPatternLearning = true,
    voiceFingerprint = null,
    brandKitId,
    contentAngleId,
    emotionalDriver,
  } = params;

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for advanced writer');

  const client = new Anthropic({ apiKey: anthropicKey });
  const passMetadata = { passes_run: [], timings: {}, errors: [] };

  // ───── PASS 0: Query Winning Patterns ─────
  let winningPatterns = [];
  if (runPatternLearning && userId) {
    try {
      winningPatterns = await queryWinningPatterns({ userId, niche, brandKitId, limit: 3 });
      if (winningPatterns.length > 0) {
        passMetadata.passes_run.push('pattern_learning_query');
      }
    } catch (err) {
      console.error('[multiPass] Winning patterns query failed:', err.message);
    }
  }

  // ───── PASS 1: Deep Research ─────
  let research = null;
  if (runResearch) {
    const t0 = Date.now();
    try {
      research = await runDeepResearch({ topic, niche, storyContext, userId, userEmail });
      passMetadata.passes_run.push('deep_research');
      passMetadata.timings.deep_research_ms = Date.now() - t0;
    } catch (err) {
      console.error('[multiPass] Research failed:', err.message);
      passMetadata.errors.push({ pass: 'research', error: err.message });
    }
  }

  // ───── PASS 1.5: Structural Outlier Analysis ─────
  let outlierBenchmarks = null;
  if (runOutlierAnalysis) {
    const t0 = Date.now();
    try {
      outlierBenchmarks = await analyzeStructuralOutliers({ niche, userEmail });
      if (outlierBenchmarks) {
        passMetadata.passes_run.push('outlier_analysis');
        passMetadata.timings.outlier_analysis_ms = Date.now() - t0;
      }
    } catch (err) {
      console.error('[multiPass] Outlier analysis failed:', err.message);
      passMetadata.errors.push({ pass: 'outlier_analysis', error: err.message });
    }
  }

  // ───── PASS 2: Emotional Arc Planner ─────
  let arc = null;
  if (runArc) {
    const t0 = Date.now();
    try {
      arc = await planEmotionalArc({
        topic,
        niche,
        driver: contentAngle?.emotional_driver,
        synthesis: research?.synthesis,
        surprisingAngle: research?.surprising_angle,
        beatCount: 7,
        userId,
        userEmail,
      });
      passMetadata.passes_run.push('emotional_arc');
      passMetadata.timings.arc_ms = Date.now() - t0;
    } catch (err) {
      console.error('[multiPass] Arc failed:', err.message);
      passMetadata.errors.push({ pass: 'arc', error: err.message });
    }
  }

  // ───── PASS 2.5: Visual Language Planner ─────
  let visualPlan = null;
  if (runVisualLanguage) {
    const t0 = Date.now();
    try {
      visualPlan = await planVisualLanguage({
        topic,
        niche,
        beatCount: 7,
        visualMode,
        emotionArc: arc,
        userId,
        userEmail,
      });
      if (visualPlan) {
        passMetadata.passes_run.push('visual_language');
        passMetadata.timings.visual_language_ms = Date.now() - t0;
      }
    } catch (err) {
      console.error('[multiPass] Visual language failed:', err.message);
      passMetadata.errors.push({ pass: 'visual_language', error: err.message });
    }
  }

  // ───── PASS 3: Draft (existing productionEngine with enriched inputs) ─────
  // Build enriched storyContext by appending research + arc formatted text.
  // productionEngine already appends storyContext to the user prompt.
  const enrichedContextParts = [];
  if (storyContext) enrichedContextParts.push(storyContext);
  if (research) enrichedContextParts.push(formatResearchForWriter(research));
  if (winningPatterns.length > 0) enrichedContextParts.push(formatWinningPatternsForWriter(winningPatterns));
  if (arc) enrichedContextParts.push(formatArcForWriter(arc));
  if (visualPlan) enrichedContextParts.push(formatVisualPlanForWriter(visualPlan));
  if (outlierBenchmarks) enrichedContextParts.push(formatOutlierBenchmarksForWriter(outlierBenchmarks));
  const enrichedStoryContext = enrichedContextParts.join('\n\n');

  const t0draft = Date.now();
  let pkg = await generateProductionPackage({
    niche,
    topic,
    keys,
    brandUsername,
    storyContext: enrichedStoryContext || undefined,
    creativeMode,
    brandProfile,
    contentAngle,
    visualMode,
    targetDurationSeconds,
    _audienceFraming,
  });
  passMetadata.passes_run.push('draft');
  passMetadata.timings.draft_ms = Date.now() - t0draft;

  // ───── PASS 4-5: Critique + Revise ─────
  let critique = null;
  if (runCritique) {
    const tCrit = Date.now();
    try {
      const critiqueResult = await runCritiquePass(pkg, arc, client);
      critique = critiqueResult.critique;
      passMetadata.passes_run.push('critique');
      passMetadata.timings.critique_ms = Date.now() - tCrit;

      if (critiqueResult.usage && userEmail) {
        logCost({
          username: userEmail,
          category: 'anthropic',
          operation: 'critique_pass',
          model: 'claude-sonnet-4-6',
          input_tokens: critiqueResult.usage.input_tokens,
          output_tokens: critiqueResult.usage.output_tokens,
        }).catch(() => {});
      }

      if (critique?.needs_revision && critique.weakest_beats?.length) {
        const tRev = Date.now();
        const reviseResult = await runRevisePass(pkg, critique, arc, research, client);
        if (reviseResult.revisedBeats.length > 0) {
          pkg = applyRevisions(pkg, reviseResult.revisedBeats);
          passMetadata.passes_run.push('revise');
          passMetadata.timings.revise_ms = Date.now() - tRev;

          if (reviseResult.usage && userEmail) {
            logCost({
              username: userEmail,
              category: 'anthropic',
              operation: 'revise_pass',
              model: 'claude-opus-4-7',
              input_tokens: reviseResult.usage.input_tokens,
              output_tokens: reviseResult.usage.output_tokens,
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      console.error('[multiPass] Critique/Revise failed:', err.message);
      passMetadata.errors.push({ pass: 'critique_revise', error: err.message });
    }
  }

  // ───── PASS 6: Polish (Haiku) ─────
  if (runPolish) {
    const tPol = Date.now();
    try {
      const polishResult = await runPolishPass(pkg, client);
      pkg = polishResult.pkg;
      passMetadata.passes_run.push('polish');
      passMetadata.timings.polish_ms = Date.now() - tPol;

      if (polishResult.usage?.input_tokens > 0 && userEmail) {
        logCost({
          username: userEmail,
          category: 'anthropic',
          operation: 'polish_pass',
          model: POLISH_MODEL,
          input_tokens: polishResult.usage.input_tokens,
          output_tokens: polishResult.usage.output_tokens,
        }).catch(() => {});
      }
    } catch (err) {
      // NO FALLBACK. Polish failure surfaces to the caller; we don't pretend
      // an error didn't happen and continue with the unpolished package.
      console.error('[multiPass] Polish failed:', err.message);
      passMetadata.errors.push({ pass: 'polish', error: err.message });
      throw err;
    }
  }

  // ───── PASS 6.5: Voice Pass (apply fingerprint) ─────
  let voicePassResult = null;
  if (runVoice && voiceFingerprint) {
    const tVoice = Date.now();
    try {
      voicePassResult = await applyVoicePass({ pkg, fingerprint: voiceFingerprint, userEmail });
      if (voicePassResult.applied) {
        pkg = voicePassResult.pkg;
        passMetadata.passes_run.push('voice');
        passMetadata.timings.voice_ms = Date.now() - tVoice;
      }
    } catch (err) {
      console.error('[multiPass] Voice pass failed:', err.message);
      passMetadata.errors.push({ pass: 'voice', error: err.message });
    }
  }

  // ───── PASS 7: Virality Thesis + Auto-fixes ─────
  let thesis = null;
  let appliedAutoFixes = [];
  if (runThesis) {
    const tThes = Date.now();
    try {
      thesis = await runViralityThesis({ pkg, userEmail });
      if (thesis) {
        passMetadata.passes_run.push('thesis');
        passMetadata.timings.thesis_ms = Date.now() - tThes;

        if (thesis.auto_fixes?.length) {
          const fixResult = applyAutoFixes(pkg, thesis.auto_fixes);
          pkg = fixResult.pkg;
          appliedAutoFixes = fixResult.applied;
        }
      }
    } catch (err) {
      console.error('[multiPass] Thesis failed:', err.message);
      passMetadata.errors.push({ pass: 'thesis', error: err.message });
    }
  }

  // ───── PASS 8: Sensory Validator ─────
  let sensoryReport = null;
  if (runSensory) {
    try {
      sensoryReport = runSensoryValidator(pkg);
      passMetadata.passes_run.push('sensory');
    } catch (err) {
      console.error('[multiPass] Sensory failed:', err.message);
      passMetadata.errors.push({ pass: 'sensory', error: err.message });
    }
  }

  // ───── CAPTURE: save this generation's pattern for future learning ─────
  if (runPatternLearning && userId && pkg) {
    try {
      await captureScriptPattern({
        pkg: { ...pkg, niche },
        userId,
        brandKitId,
        sourceType: 'shorts_builder',
        emotionalDriver: emotionalDriver || contentAngle?.emotional_driver,
        contentAngleId,
      });
      passMetadata.passes_run.push('pattern_learning_capture');
    } catch (err) {
      console.error('[multiPass] Pattern capture failed:', err.message);
    }
  }

  // ───── Return enriched package ─────
  return {
    ...pkg,
    _research: research,
    _emotion_arc: arc,
    _visual_language_plan: visualPlan,
    _outlier_benchmarks: outlierBenchmarks,
    _critique: critique,
    _virality_thesis: thesis,
    _applied_auto_fixes: appliedAutoFixes,
    _sensory_report: sensoryReport,
    _voice_fingerprint_applied: voicePassResult?.applied ? true : false,
    _winning_patterns_used: winningPatterns.map(p => ({ id: p.id, title: p.title, performance_tag: p.performance_tag })),
    _multi_pass_metadata: passMetadata,
  };
}
