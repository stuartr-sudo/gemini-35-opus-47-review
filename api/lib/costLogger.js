/**
 * Shared cost logging helper for Stitch.
 *
 * Usage:
 *   import { logCost } from '../lib/costLogger.js';
 *   await logCost({ username, category: 'fal', operation: 'image_generation', model: 'flux-pro', metadata: { image_count: 1 } });
 */

import { createClient } from '@supabase/supabase-js';

// Lazy client — env vars aren't guaranteed to be loaded at module-import time
// (this module is imported transitively from server.js before dotenv.config()
// runs in some execution paths). Instantiate on first use, not on import.
let _supabase = null;
function getSupabase() {
  if (_supabase) return _supabase;
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null; // missing env → cost logging silently disabled
  _supabase = createClient(url, key);
  return _supabase;
}

const PRICING = {
  'gpt-4.1':          { input: 2.00, output: 8.00 },
  'gpt-4.1-mini':     { input: 0.40, output: 1.60 },
  'gpt-4.1-mini-2025-04-14': { input: 0.40, output: 1.60 },
  'gpt-5-mini':       { input: 0.40, output: 1.60 },
  'gpt-4o':           { input: 2.50, output: 10.00 },
  'gpt-4o-mini':      { input: 0.15, output: 0.60 },
  'flux-pro':         { input: 0, output: 0, per_image: 0.05 },
  'flux-general':     { input: 0, output: 0, per_image: 0.06 },
  'kling-v2':         { input: 0, output: 0, per_video: 0.10 },
  'minimax-video':    { input: 0, output: 0, per_video: 0.08 },
  'wavespeed':        { input: 0, output: 0, per_image: 0.02 },
  'minimax-music':    { input: 0, output: 0, per_track: 0.05 },
  'flux-2-lora':      { input: 0, output: 0, per_image: 0.035 },
  'flux-2-lora-edit': { input: 0, output: 0, per_image: 0.035 },
  'wan22-t2i-lora':   { input: 0, output: 0, per_image: 0.05 },
  'klein-4b-lora':    { input: 0, output: 0, per_image: 0.016 },
  'klein-9b-lora':    { input: 0, output: 0, per_image: 0.02 },
  'nano-banana-2':    { input: 0, output: 0, per_image: 0.039 },
  'serp-search':               { input: 0, output: 0, per_search: 0.015 },
  // Exa (approximate — adjust to your actual plan):
  // Search is ~$0.005 per request; Contents is ~$0.001 per URL on cache hits,
  // higher on livecrawl. Monitor runs are billed per search.
  'exa-search':                { input: 0, output: 0, per_search: 0.005 },
  'exa-news_search':           { input: 0, output: 0, per_search: 0.005 },
  'exa-contents':              { input: 0, output: 0, per_search: 0.001 },
  'exa-find_similar':          { input: 0, output: 0, per_search: 0.005 },
  'exa-answer':                { input: 0, output: 0, per_search: 0.010 },
  'exa-monitor_create':        { input: 0, output: 0, per_search: 0.000 },
  'exa-monitor_trigger':       { input: 0, output: 0, per_search: 0.000 },
  'exa-monitor_run':           { input: 0, output: 0, per_search: 0.005 },
  'exa-webset_create':         { input: 0, output: 0, per_search: 0.000 },
  // Brief Distiller — RETRIEVE + CLEAN pass before the Writer. Originally
  // ran on Haiku; switched to Sonnet 4.6 once we required structured tool-call
  // emission with multi-source schema fidelity (Haiku produced too many
  // schema violations). Pricing follows the normal claude-sonnet-4-6 row.
  // logCost is called with model='claude-sonnet-4-6'.
  'lora-training':    { input: 0, output: 0, per_training: 0.50 },
  'elevenlabs-tts':   { input: 0, output: 0, per_character: 0.00030 },
  'whisper':          { input: 0, output: 0, per_audio_sec: 0.0001 },
  // Anthropic Claude
  'claude-opus-4-7':             { input: 15.00, output: 75.00 },
  'claude-sonnet-4-6':           { input: 3.00,  output: 15.00 },
  'claude-haiku-4-5-20251001':   { input: 0.80,  output: 4.00  },
  // Google Gemini
  'gemini-2.5-pro':              { input: 1.25,  output: 10.00 },
  'gemini-2.5-flash':            { input: 0.15,  output: 0.60  },
  'gemini-2.0-flash':            { input: 0.10,  output: 0.40  },
  // OpenAI reasoning
  'o3-mini':                     { input: 1.10,  output: 4.40  },
};

export async function logCost({
  username,
  category,
  operation,
  model,
  input_tokens = 0,
  output_tokens = 0,
  // Anthropic prompt-caching token classes (passed in by callers using
  // cache_control). Priced at 1.25× base for cache writes, 0.1× for
  // cache reads. Falls back to 0 on non-Anthropic providers.
  cache_creation_input_tokens = 0,
  cache_read_input_tokens = 0,
  metadata = {},
}) {
  if (!username || !category || !operation) return;

  let estimated_cost_usd = 0;
  const pricing = model ? PRICING[model] : null;

  if (pricing) {
    estimated_cost_usd += (input_tokens / 1_000_000) * (pricing.input || 0);
    estimated_cost_usd += (output_tokens / 1_000_000) * (pricing.output || 0);
    // Anthropic prompt-caching surcharges/discounts. Only applied when the
    // caller actually passed these — non-Anthropic models won't have them.
    if (cache_creation_input_tokens > 0) {
      estimated_cost_usd += (cache_creation_input_tokens / 1_000_000) * (pricing.input || 0) * 1.25;
    }
    if (cache_read_input_tokens > 0) {
      estimated_cost_usd += (cache_read_input_tokens / 1_000_000) * (pricing.input || 0) * 0.1;
    }
    // Anthropic Batch API — flat 50% discount on input + output. Round-4
    // audit (Audit 3 #5) found this was being ignored: batch operations
    // tagged metadata.batch=true but the cost math billed full price,
    // over-reporting batch spend by 2×. Apply the discount when caller
    // signals batch (briefDistiller batch + contentProducer batch both set
    // metadata.batch=true; we accept either that flag OR an operation
    // suffix _batch as backwards-compat).
    const isBatch = metadata?.batch === true || /(_batch|brief_distiller_batch|content_producer_batch)$/.test(operation || '');
    if (isBatch && pricing.input != null && pricing.output != null) {
      estimated_cost_usd *= 0.5;
    }
    if (pricing.per_image && metadata.image_count) {
      estimated_cost_usd += pricing.per_image * metadata.image_count;
    }
    if (pricing.per_video && metadata.video_count) {
      estimated_cost_usd += pricing.per_video * metadata.video_count;
    }
    if (pricing.per_track && metadata.track_count) {
      estimated_cost_usd += pricing.per_track * metadata.track_count;
    }
    if (pricing.per_training && metadata.training_count) {
      estimated_cost_usd += pricing.per_training * metadata.training_count;
    }
    if (pricing.per_character && metadata.character_count) {
      estimated_cost_usd += pricing.per_character * metadata.character_count;
    }
    if (pricing.per_audio_sec && metadata.audio_seconds) {
      estimated_cost_usd += pricing.per_audio_sec * metadata.audio_seconds;
    }
    if (pricing.per_search && metadata.search_count) {
      estimated_cost_usd += pricing.per_search * metadata.search_count;
    }
  }

  // Surface cache stats in metadata so they're queryable downstream
  // without altering the cost_ledger table schema.
  const finalMetadata = (cache_creation_input_tokens > 0 || cache_read_input_tokens > 0)
    ? { ...metadata, cache_creation_input_tokens, cache_read_input_tokens }
    : metadata;

  try {
    const supabase = getSupabase();
    if (!supabase) return; // env not configured — skip
    await supabase.from('cost_ledger').insert({
      username,
      app: 'stitch',
      category,
      operation,
      model: model || null,
      input_tokens: input_tokens || 0,
      output_tokens: output_tokens || 0,
      estimated_cost_usd: Math.round(estimated_cost_usd * 1_000_000) / 1_000_000,
      metadata: finalMetadata,
    });
  } catch (err) {
    console.warn('[cost-logger] Failed to log cost:', err.message);
  }
}
