// api/lib/contentPack/index.js
//
// Orchestrator. Single export: generate(...).
// Pipeline:
//   STAGE A: get the script (load existing OR distill+write+transform+enrich+save)
//   STAGE B: per-output rewriter loop (one Opus call per slot, gate, persist)
//   Returns: { script_id, variation_count }
//
// The compose step is NOT inside generate() — that's triggered by the
// operator's "send to render" action via api/lib/contentPack/compose.js
// (see Stage C/D in 05_RUNTIME_DATA_FLOW.md).

import { distillBrief } from '../briefDistiller.js';
import { generateProductionPackageAdvanced } from '../fichteanWriter/core/multiPassWriter.js';
import { transformBeats } from './beatTransform.js';
import { saveScript, loadScript, recordScriptUsage } from './scriptStore.js';
import { rewriteOneSlot } from './rewriter.js';
import { runHookEnrichment } from './hookEnrichment.js';

/** Pull the vocab filter slice from the brand handoff. */
function pickVocabFilters(brandHandoff) {
  const ctx = brandHandoff?.brand_context || {};
  return {
    forbidden_terms:    Array.isArray(ctx.forbidden_terms) ? ctx.forbidden_terms : [],
    preferred_terms:    Array.isArray(ctx.preferred_terms) ? ctx.preferred_terms : [],
    prohibited_phrases: Array.isArray(ctx.prohibited_phrases) ? ctx.prohibited_phrases : [],
  };
}

/**
 * @param {object} args
 * @param {object} args.topic              - REQUIRED for new-script mode
 * @param {object} args.brandKit
 * @param {object} args.brandProfile       - must carry id, user_id, design_language_id
 * @param {object} [args.brandHandoff]     - distillBrief output; auto-distilled if missing
 * @param {object} [args.researchContext]  - REQUIRED for new-script mode
 * @param {object} args.outputConfig
 * @param {string|null} [args.scriptId]    - if set, skip distill+writer+save
 * @param {string} [args.username]
 * @param {string} [args.workspaceRunId]
 * @param {number} [args.topicIndex]
 * @param {string} [args.anthropicKey]
 * @returns {Promise<{ script_id: string, variation_count: number }>}
 */
export async function generate({
  topic,
  brandKit,
  brandProfile,
  brandHandoff,
  researchContext,
  outputConfig,
  scriptId = null,
  username,
  workspaceRunId,
  topicIndex,
  anthropicKey,
}) {
  if (!brandProfile?.id) throw new Error('contentPack.generate: brandProfile.id required');
  if (!brandProfile?.user_id) throw new Error('contentPack.generate: brandProfile.user_id required');
  if (!brandKit) throw new Error('contentPack.generate: brandKit required');
  if (!outputConfig?.outputs?.length) throw new Error('contentPack.generate: outputConfig.outputs required (≥1 slot)');

  // ── STAGE A ────────────────────────────────────────────────────────
  let script;
  if (scriptId) {
    script = await loadScript(scriptId);
  } else {
    if (!topic?.title) throw new Error('contentPack.generate: topic.title required for new-script mode');
    if (!researchContext?.id) throw new Error('contentPack.generate: researchContext required for new-script mode');

    if (!brandHandoff) {
      brandHandoff = await distillBrief({
        topic, brandKit, brandProfile, researchContext,
        anthropicKey, username, workspaceRunId, topicIndex,
      });
    }

    // Legacy productionEngine requires an emotional_driver. Take from
    // brandProfile if set; otherwise default to 'curiosity' (the safest
    // default — neither inflammatory nor bland). User can override via
    // brandProfile.default_emotional_driver per brand.
    const emotionalDriver =
      brandProfile?.default_emotional_driver ||
      brandProfile?.emotional_driver ||
      'curiosity';

    const writerOutput = await generateProductionPackageAdvanced({
      topic,
      // Let the legacy engine resolve niche from brandProfile.primary_niche.
      // Passing a literal here would override that with an invalid value.
      niche: brandProfile?.primary_niche || null,
      keys: { anthropicKey: anthropicKey || process.env.ANTHROPIC_API_KEY },
      userId: brandProfile.user_id,
      userEmail: username,
      brandUsername: brandKit?.brand_username || null,
      storyContext: topic?.story_context || null,
      contentAngle: { emotional_driver: emotionalDriver },
      emotionalDriver,
      brandProfile,
      visualMode: 'video',
      targetDurationSeconds: 65,
      brandKitId: brandKit?.id,
      // Reduce sub-pass count for the smoke test path; full passes can
      // be re-enabled once the rebuild is validated end-to-end.
      runResearch: false,           // we already have researchContext
      runOutlierAnalysis: false,    // requires external youtube-pull
      runPatternLearning: false,    // brand has no learned patterns yet
    });

    let transformed = transformBeats(writerOutput);
    if (!transformed.hook_variations || transformed.hook_variations.length < 5) {
      transformed.hook_variations = await runHookEnrichment({
        topic,
        beats: transformed.beats,
        research_snapshot: brandHandoff.research || researchContext.context_json || null,
        audience_summary:  brandProfile.audience_research || null,
        vocab_filters:     pickVocabFilters(brandHandoff),
        anthropicKey, username, workspaceRunId, topicIndex,
      });
    }

    const persisted = await saveScript(transformed, {
      topic, brandProfile,
      research_id: researchContext.id || null,
      research_snapshot: researchContext.context_json || brandHandoff.research || null,
    });
    script = { ...transformed, id: persisted.id, topic_payload: topic };
    scriptId = persisted.id;
  }

  // ── STAGE B ────────────────────────────────────────────────────────
  const styleLanguage = brandProfile.design_language_id;
  if (!styleLanguage) throw new Error('contentPack.generate: brandProfile.design_language_id required');

  const allVariations = [];
  for (const slot of outputConfig.outputs) {
    const { variations } = await rewriteOneSlot({
      script, slot, styleLanguage,
      vocab_filters: pickVocabFilters(brandHandoff),
      brandKit, brandHandoff, topic: topic || script.topic_payload,
      brandProfileId: brandProfile.id,
      scriptId,
      anthropicKey, username, workspaceRunId, topicIndex,
    });
    allVariations.push(...variations);

    await recordScriptUsage({
      scriptId,
      brandProfileId: brandProfile.id,
      styleLanguage,
      format: slot.format,
      platform: slot.platform,
      slotKey: slot.slot_key,
      runId: workspaceRunId,
    });
  }

  return { script_id: scriptId, variation_count: allVariations.length };
}

export default { generate };
