// api/lib/contentPack/rewriter.js
//
// One rewrite call per slot. Loads the active prompt row, interpolates the
// user_prompt_template, fires Opus 4.7 with cache_control on system, runs
// the mechanical gate per variation, retries once on critical violations
// with a correction block in the user message, persists style_variations
// rows, returns the persisted variations.

import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { runMechanicalGate } from './mechanicalGate.js';
import { logCost } from '../costLogger.js';

const MODEL = 'claude-opus-4-7';

let _supabase = null;
function getSupabase() {
  if (_supabase) return _supabase;
  _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return _supabase;
}

function pickToolName(format, styleLanguage) {
  // Mirrors the tool name in each prompt's system_prompt instruction.
  return `emit_${styleLanguage.replace('_', '')}_${format}_pack`
    .replace('quieteditorial', 'quiet')
    .replace('duotoneeditorial', 'duotone')
    .replace('magazinecoverportrait', 'magazine');
}

function interpolate(template, vars) {
  return template.replace(/\{\{([^}]+)\}\}/g, (_, expr) => {
    const path = expr.trim().split('.');
    let v = vars;
    for (const k of path) {
      if (v == null) return '';
      v = v[k];
    }
    if (v == null) return '';
    if (typeof v === 'string') return v;
    return JSON.stringify(v, null, 2);
  });
}

/**
 * Split a structured rewriter output into per-(beat × variation_index) rows for style_variations.
 *
 * Returns: [{ beat_key, variation_index, content }, ...]
 */
function splitIntoVariations(emission) {
  const rows = [];
  // post shape
  if (Array.isArray(emission.hook_variations)) {
    for (const v of emission.hook_variations) {
      rows.push({ beat_key: 'hook', variation_index: v.variation_index, content: { ...v.content, _material_lead: v.material_lead } });
    }
  }
  if (Array.isArray(emission.body_variations)) {
    for (const v of emission.body_variations) {
      rows.push({ beat_key: 'body', variation_index: v.variation_index, content: v.content });
    }
  }
  if (Array.isArray(emission.caption_variations)) {
    for (const v of emission.caption_variations) {
      rows.push({ beat_key: 'caption', variation_index: v.variation_index,
        content: typeof v.content === 'string' ? { caption_text: v.content } : v.content });
    }
  }
  // carousel shape
  if (Array.isArray(emission.slides)) {
    for (const slide of emission.slides) {
      const beatKey = `slide_${slide.card_index}`;
      for (const v of slide.variations || []) {
        rows.push({
          beat_key: beatKey,
          variation_index: v.variation_index,
          content: {
            ...v.content,
            _card_role: slide.card_role,
            _card_index: slide.card_index,
            _emitted_variant: v.emitted_variant,
            _visual_world: emission.visual_world,
          },
        });
      }
    }
  }
  // ad shape — flatten into beat_keys per group
  if (Array.isArray(emission.ad_variations)) {
    for (const av of emission.ad_variations) {
      for (const grp of ['headline_variations', 'body_variations', 'description_variations', 'cta_variations', 'image_variations']) {
        if (!Array.isArray(av[grp])) continue;
        for (const v of av[grp]) {
          rows.push({
            beat_key: `ad${av.ad_variation_number}_${grp.replace('_variations','')}`,
            variation_index: v.variation_index,
            content: { ...v, _ad_variation_number: av.ad_variation_number, _lead_hook_variation_index: av.lead_hook_variation_index },
          });
        }
      }
    }
  }
  return rows;
}

/**
 * Run one rewriter call for one slot.
 *
 * @returns {Promise<Array>} persisted style_variations rows
 */
export async function rewriteOneSlot({
  script,
  slot,
  styleLanguage,
  vocab_filters,
  brandKit,
  brandHandoff,
  topic,
  brandProfileId,
  scriptId,
  anthropicKey,
  username,
  workspaceRunId,
  topicIndex,
}) {
  if (!script) throw new Error('rewriter: script required');
  if (!slot?.format || !slot?.platform) throw new Error('rewriter: slot.{format,platform} required');
  if (!styleLanguage) throw new Error('rewriter: styleLanguage required');
  const apiKey = anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('rewriter: ANTHROPIC_API_KEY required');

  const supabase = getSupabase();

  // 1. Load active prompt row
  const { data: prompt, error: promptErr } = await supabase
    .from('rewriter_prompts')
    .select('id, system_prompt, user_prompt_template, input_schema, version')
    .eq('style_language', styleLanguage)
    .eq('format', slot.format)
    .eq('platform', slot.platform)
    .eq('is_active', true)
    .single();
  if (promptErr || !prompt) {
    throw new Error(`rewriter: no active rewriter_prompts row for (${styleLanguage}, ${slot.format}, ${slot.platform}). Seed the prompt library before generating.`);
  }

  // 2. Interpolate user message
  const userVars = {
    topic: topic || script.topic_payload || {},
    script: {
      beats: script.beats,
      hook_variations: script.hook_variations,
      narration_full: script.narration_full,
      research_snapshot: script.research_snapshot,
    },
    slot,
    vocab_filters: vocab_filters || {},
  };
  const userMessage0 = interpolate(prompt.user_prompt_template, userVars);
  const toolName = pickToolName(slot.format, styleLanguage);
  const client = new Anthropic({ apiKey });

  const fireRewrite = async (extraUserBlock) => {
    const userMessage = extraUserBlock ? userMessage0 + '\n\n' + extraUserBlock : userMessage0;
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      system: [{ type: 'text', text: prompt.system_prompt, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: userMessage }],
      tools: [{ name: toolName, description: `Emit one ${styleLanguage} ${slot.format} pack.`, input_schema: prompt.input_schema }],
      tool_choice: { type: 'tool', name: toolName },
    });
    const response = await stream.finalMessage();

    if (username) {
      const u = response.usage || {};
      logCost({
        username,
        category: 'anthropic',
        operation: 'content_pack_rewriter',
        model: MODEL,
        input_tokens: u.input_tokens || 0,
        output_tokens: u.output_tokens || 0,
        cache_read_input_tokens: u.cache_read_input_tokens || 0,
        cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
        metadata: { workspace_run_id: workspaceRunId, topic_index: topicIndex, slot_key: slot.slot_key, prompt_id: prompt.id },
      }).catch((err) => console.error('[rewriter] logCost failed:', err?.message));
    }
    const toolUse = response.content.find((b) => b.type === 'tool_use');
    if (!toolUse) throw new Error(`rewriter: no tool_use returned (stop_reason=${response.stop_reason})`);
    return toolUse.input;
  };

  // 3. Fire, gate, retry once if critical
  let emission = await fireRewrite(null);
  let gate = runMechanicalGate({ emission, brandKit, brandHandoff, topic, slot });
  let retries = 0;
  if (!gate.passed) {
    const correction = [
      '═══ MECHANICAL GATE — FIX THESE BEFORE EMITTING ═══',
      'The previous attempt violated these rules. Re-emit the same structured output, but fix:',
      ...gate.violations.slice(0, 16).map((v) => `- [${v.type}] field=${v.field}: match=${v.match || ''} → ${v.message}`),
      'Do not change unrelated fields. Do not introduce new violations.',
      '═══',
    ].join('\n');
    emission = await fireRewrite(correction);
    gate = runMechanicalGate({ emission, brandKit, brandHandoff, topic, slot });
    retries = 1;
  }

  // 4. Split into per-variation rows + persist
  const rows = splitIntoVariations(emission);
  if (rows.length === 0) {
    throw new Error(`rewriter: no variations parsed from emission (slot=${slot.slot_key}, format=${slot.format})`);
  }
  // Attach gate violations to content (operator visibility) when gate still failed.
  const gateViolations = gate.passed ? null : gate.violations;
  const inserts = rows.map((r) => ({
    script_id: scriptId,
    brand_profile_id: brandProfileId,
    style_language: styleLanguage,
    format: slot.format,
    platform: slot.platform,
    slot_key: slot.slot_key,
    beat_key: r.beat_key,
    variation_index: r.variation_index,
    content: gateViolations ? { ...r.content, _gate_violations: gateViolations } : r.content,
    status: 'pending',
  }));
  const { data: inserted, error: insErr } = await supabase
    .from('style_variations')
    .insert(inserts)
    .select('*');
  if (insErr) throw new Error(`rewriter: style_variations insert failed: ${insErr.message}`);

  return { variations: inserted, gate, retries, emission };
}

export default { rewriteOneSlot };
