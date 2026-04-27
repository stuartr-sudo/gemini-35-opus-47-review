// api/lib/contentPack/beatTransform.js
//
// Maps multiPassWriter's legacy production-package shape onto the
// contentPack beat shape that the rewriter and migration expect.
//
// Legacy shape (from productionEngine.js BeatSchema):
//   {
//     beats: [
//       { beat_type, voiceover, visual_prompts: [{ prompt, ... }, ...],
//         text_overlay, ... },
//       ...
//     ],
//     hook_variations?: [...],         // often missing on legacy scripts
//     narration_full, emotion_arc, virality_thesis, sensory_report,
//     _passes (or other meta), ...
//   }
//
// contentPack shape:
//   {
//     beats: [
//       { beat_key, prose, visual_prompts: [string, ...], fact_refs: [string, ...] },
//       ...
//     ],
//     hook_variations: [ ... ],        // may still be missing → enrichment runs upstream
//     narration_full, emotion_arc, virality_thesis, sensory_report,
//     multi_pass_metadata,
//   }
//
// Rules:
//   - beat_type → beat_key. Both use the same enum members
//     (hook | context | escalation_1 | ... | climax | kicker | re_hook | buffer),
//     so the map is identity. Future divergence: extend BEAT_KEY_MAP.
//   - voiceover → prose.
//   - visual_prompts: legacy entries are objects (`{ prompt, ... }`); we
//     pull just the `prompt` strings into a flat array. Multi-shot is
//     preserved (1-8 prompts per beat).
//   - fact_refs: legacy beats don't carry fact_refs[]; we initialise to
//     []. The rewriter's quality gate is lenient on empty fact_refs for
//     beats without specific claims; the rewriter prompts teach how to
//     populate them when emitting per-variation content.

const BEAT_KEY_MAP = {
  hook:         'hook',
  context:      'context',
  escalation_1: 'escalation_1',
  escalation_2: 'escalation_2',
  escalation_3: 'escalation_3',
  escalation_4: 'escalation_4',
  re_hook:      're_hook',
  climax:       'climax',
  kicker:       'kicker',
  buffer:       'buffer',
};

function mapBeatType(beatType) {
  const mapped = BEAT_KEY_MAP[beatType];
  if (!mapped) {
    // Hard fail — unknown beat types reaching the rewriter would silently
    // miscategorise the output. The user explicitly forbade fallbacks.
    throw new Error(`beatTransform: unknown beat_type "${beatType}". Add to BEAT_KEY_MAP if this is a new legitimate value.`);
  }
  return mapped;
}

function mapVisualPrompts(legacyArr) {
  if (!Array.isArray(legacyArr)) return [];
  return legacyArr
    .map((vp) => (typeof vp === 'string' ? vp : vp?.prompt))
    .filter((p) => typeof p === 'string' && p.length > 0);
}

/**
 * @param {object} writerOutput - The full return value of generateProductionPackageAdvanced
 * @returns {object} contentPack-shaped payload ready for hook enrichment + saveScript
 */
export function transformBeats(writerOutput) {
  if (!writerOutput || typeof writerOutput !== 'object') {
    throw new Error('beatTransform: writerOutput must be an object');
  }
  if (!Array.isArray(writerOutput.beats) || writerOutput.beats.length === 0) {
    throw new Error('beatTransform: writerOutput.beats must be a non-empty array');
  }

  const beats = writerOutput.beats.map((b) => ({
    beat_key: mapBeatType(b.beat_type),
    prose: typeof b.voiceover === 'string' ? b.voiceover : '',
    visual_prompts: mapVisualPrompts(b.visual_prompts),
    fact_refs: Array.isArray(b.fact_refs) ? b.fact_refs : [],
  }));

  // hook_variations: pass through if already populated. The orchestrator
  // checks length >= 5 after this and fires hookEnrichment if not.
  const hook_variations = Array.isArray(writerOutput.hook_variations)
    ? writerOutput.hook_variations
    : [];

  return {
    beats,
    hook_variations,
    narration_full:    typeof writerOutput.narration_full === 'string' ? writerOutput.narration_full : null,
    emotion_arc:       writerOutput.emotion_arc       || null,
    virality_thesis:   typeof writerOutput.virality_thesis === 'string' ? writerOutput.virality_thesis : null,
    sensory_report:    writerOutput.sensory_report    || null,
    multi_pass_metadata: writerOutput._passes || writerOutput.multi_pass_metadata || null,
  };
}

export default { transformBeats };
