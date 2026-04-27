// api/lib/contentPack/scriptStore.js
//
// Supabase wrapper for the multi_pass_scripts table. Three operations:
//   - saveScript(transformed, ctx) → { id }
//   - loadScript(scriptId) → row
//   - listForBrand(brandProfileId) → row summaries
//
// `transformed` is the output of beatTransform.transformBeats(...) plus
// (after orchestrator merges it) hook_variations[]. Migration's CHECK
// constraints enforce: beats nonempty AND hook_variations.length >= 5.

import { createClient } from '@supabase/supabase-js';

let _supabase = null;
function getSupabase() {
  if (_supabase) return _supabase;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('scriptStore: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY required');
  }
  _supabase = createClient(url, key);
  return _supabase;
}

/**
 * Persist a transformed multi-pass script.
 *
 * @param {object} transformed - beatTransform output, with hook_variations merged
 * @param {object} ctx
 * @param {object} ctx.topic            - { title, hook_concept?, story_context?, payoff?, source_url? }
 * @param {object} ctx.brandProfile     - { id, user_id, ... } (must carry user_id)
 * @param {string|null} [ctx.research_id]
 * @param {object|null} [ctx.research_snapshot]
 * @returns {Promise<{ id: string }>}
 */
export async function saveScript(transformed, { topic, brandProfile, research_id = null, research_snapshot = null }) {
  if (!transformed) throw new Error('scriptStore.saveScript: transformed required');
  if (!topic?.title) throw new Error('scriptStore.saveScript: topic.title required');
  if (!brandProfile?.id) throw new Error('scriptStore.saveScript: brandProfile.id required');
  if (!brandProfile?.user_id) throw new Error('scriptStore.saveScript: brandProfile.user_id required');
  if (!Array.isArray(transformed.beats) || transformed.beats.length === 0) {
    throw new Error('scriptStore.saveScript: transformed.beats must be non-empty (CHECK constraint will reject)');
  }
  if (!Array.isArray(transformed.hook_variations) || transformed.hook_variations.length < 5) {
    throw new Error('scriptStore.saveScript: transformed.hook_variations must have ≥5 entries (CHECK constraint will reject)');
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('multi_pass_scripts')
    .insert({
      brand_profile_id: brandProfile.id,
      user_id:          brandProfile.user_id,
      topic_title:      topic.title,
      topic_payload:    topic,
      beats:            transformed.beats,
      hook_variations:  transformed.hook_variations,
      narration_full:   transformed.narration_full || null,
      emotion_arc:      transformed.emotion_arc || null,
      virality_thesis:  transformed.virality_thesis || null,
      sensory_report:   transformed.sensory_report || null,
      multi_pass_metadata: transformed.multi_pass_metadata || null,
      research_id,
      research_snapshot,
    })
    .select('id')
    .single();
  if (error) throw new Error(`scriptStore.saveScript: ${error.message}`);
  return { id: data.id };
}

/**
 * Load a script by id. Returns the full row.
 */
export async function loadScript(scriptId) {
  if (!scriptId) throw new Error('scriptStore.loadScript: scriptId required');
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('multi_pass_scripts')
    .select('*')
    .eq('id', scriptId)
    .single();
  if (error) throw new Error(`scriptStore.loadScript: ${error.message}`);
  return data;
}

/**
 * List scripts for a brand profile (summary fields only).
 */
export async function listForBrand(brandProfileId, { limit = 50 } = {}) {
  if (!brandProfileId) throw new Error('scriptStore.listForBrand: brandProfileId required');
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('multi_pass_scripts')
    .select('id, topic_title, topic_payload, created_at, virality_thesis')
    .eq('brand_profile_id', brandProfileId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`scriptStore.listForBrand: ${error.message}`);
  return data || [];
}

/**
 * Record a script_usage row (one per rewriter call per slot).
 */
export async function recordScriptUsage({ scriptId, brandProfileId, styleLanguage, format, platform, slotKey, runId }) {
  const supabase = getSupabase();
  const { error } = await supabase
    .from('script_usage')
    .insert({
      script_id:        scriptId,
      brand_profile_id: brandProfileId,
      style_language:   styleLanguage,
      format,
      platform,
      slot_key:         slotKey,
      run_id:           runId || null,
    });
  if (error) throw new Error(`scriptStore.recordScriptUsage: ${error.message}`);
}

export default { saveScript, loadScript, listForBrand, recordScriptUsage };
