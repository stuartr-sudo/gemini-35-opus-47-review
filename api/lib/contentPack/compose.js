// api/lib/contentPack/compose.js
//
// Cartesian product of approved style_variations rows → reassembled
// emissions → renderEmission. No new picker service; mirrors the runner's
// existing call site.

import { createClient } from '@supabase/supabase-js';
import { renderEmission } from '../contentProducer/renderEmission.js';

let _supabase = null;
function getSupabase() {
  if (_supabase) return _supabase;
  _supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return _supabase;
}

function cartesian(arr) {
  return arr.reduce((acc, list) => acc.flatMap((c) => list.map((x) => [...c, x])), [[]]);
}

/**
 * Reassemble an emission payload from a composition (one entry per beat_key).
 *
 * Per-format reassembly. Mirrors the shape produced by produceContent that
 * renderEmission expects.
 */
function reassembleEmission({ comp, format, platform, styleLanguage, slotKey }) {
  if (format === 'post') {
    const hookContent = comp.hook?.content || {};
    const captionEntry = comp.caption?.content;
    const caption = typeof captionEntry === 'string' ? captionEntry : captionEntry?.caption_text || '';
    return {
      slot_key: slotKey,
      format: 'post',
      platform,
      style_language: styleLanguage,
      emitted_variant: hookContent._emitted_variant || comp.body?.content?._emitted_variant || 'paper_on_ink',
      content: {
        headline: hookContent.headline || '',
        body:     comp.body?.content?.body || hookContent.body || '',
        eyebrow:  hookContent.eyebrow || comp.body?.content?.eyebrow || null,
        cta:      hookContent.cta || null,
        image:    hookContent.image || { prompt: null, palette_references: [] },
        emphasis_run: hookContent.emphasis_run || null,
        _fact_refs:   hookContent._fact_refs || [],
      },
      caption,
      hashtags: [],
    };
  }
  if (format === 'carousel') {
    // Build slides[] by picking one variation per slide_N beat_key
    const slides = [];
    for (let i = 0; i < 8; i++) {
      const c = comp[`slide_${i}`]?.content || {};
      slides.push({
        card_role: c._card_role || (i === 0 ? 'cover' : (i === 7 ? 'cta' : 'interior')),
        card_index: i,
        emitted_variant: c._emitted_variant || 'paper_on_ink',
        content: {
          headline: c.headline || '',
          body:     c.body || '',
          eyebrow:  c.eyebrow || null,
          cta:      c.cta || null,
          image:    c.image || { prompt: null, palette_references: [] },
          emphasis_run: c.emphasis_run || null,
          _fact_refs:   c._fact_refs || [],
        },
      });
    }
    return {
      slot_key: slotKey,
      format: 'carousel',
      platform,
      style_language: styleLanguage,
      visual_world: comp.slide_0?.content?._visual_world || '',
      caption_text: '',
      image_hook:   '',
      slides,
    };
  }
  if (format === 'ad') {
    // Ad variations: collect per ad_variation_number
    const variations = [];
    for (let i = 1; i <= 3; i++) {
      const headline = comp[`ad${i}_headline`]?.content;
      const body     = comp[`ad${i}_body`]?.content;
      const desc     = comp[`ad${i}_description`]?.content;
      const cta      = comp[`ad${i}_cta`]?.content;
      const image    = comp[`ad${i}_image`]?.content;
      if (!headline) continue;
      variations.push({
        variation_number: i,
        headline:    headline?.text || '',
        body:        body?.text || '',
        description: desc?.text || '',
        cta:         cta?.text || '',
        image: {
          prompt: image?.prompt || null,
          palette_references: image?.palette_references || [],
        },
        _fact_refs: headline?._fact_refs || [],
      });
    }
    return { slot_key: slotKey, format: 'ad', platform, style_language: styleLanguage, variations };
  }
  throw new Error(`compose: unsupported format "${format}"`);
}

/**
 * Compose approved variations into renderable workspace_run_outputs rows.
 *
 * @param {object} args
 * @param {string} args.scriptId
 * @param {string} args.styleLanguage
 * @param {string} args.format
 * @param {string} args.platform
 * @param {string} args.slotKey
 * @param {object} args.placement       - the placement object from the slot (renderer needs it)
 * @param {object} args.brandKit
 * @param {object} args.brandProfile
 * @param {string} args.runId
 * @param {string} args.userId
 * @param {number} args.itemIndex
 * @param {object} args.item             - workspace_run.items[itemIndex]
 * @param {object} args.keys             - { falKey, anthropicKey, ... }
 * @param {string} args.designLanguageId
 * @param {string} [args.username]
 * @param {number} [args.maxCompositions=16]
 * @returns {Promise<{ written_count: number, skipped_count_due_to_cap: number }>}
 */
export async function composeApproved({
  scriptId,
  styleLanguage,
  format,
  platform,
  slotKey,
  placement,
  brandKit,
  brandProfile,
  runId,
  userId,
  itemIndex,
  item,
  keys,
  designLanguageId,
  username,
  maxCompositions = 16,
}) {
  const supabase = getSupabase();

  // 1. Load keep + edited variations for (script, style, format, platform)
  const { data: variations, error } = await supabase
    .from('style_variations')
    .select('*')
    .eq('script_id', scriptId)
    .eq('style_language', styleLanguage)
    .eq('format', format)
    .eq('platform', platform)
    .in('status', ['keep', 'edited'])
    .order('beat_key', { ascending: true })
    .order('variation_index', { ascending: true });
  if (error) throw new Error(`compose: load variations failed: ${error.message}`);
  if (!variations || variations.length === 0) {
    return { written_count: 0, skipped_count_due_to_cap: 0, reason: 'no_approved_variations' };
  }

  // 2. Group by beat_key. Use edited_content if present.
  const byBeat = {};
  for (const v of variations) {
    const content = v.edited_content || v.content;
    (byBeat[v.beat_key] = byBeat[v.beat_key] || []).push({ ...v, content });
  }
  const beatKeys = Object.keys(byBeat).sort();
  const beatLists = beatKeys.map((k) => byBeat[k]);

  // 3. Cartesian product (capped)
  let combos = cartesian(beatLists);
  let skipped = 0;
  if (combos.length > maxCompositions) {
    skipped = combos.length - maxCompositions;
    combos = combos.slice(0, maxCompositions);
  }

  // 4. For each composition, reassemble and render.
  let written = 0;
  for (const combo of combos) {
    const comp = {};
    combo.forEach((v, i) => { comp[beatKeys[i]] = v; });
    const emission = reassembleEmission({ comp, format, platform, styleLanguage, slotKey });
    const outputConfigSlot = { slot_key: slotKey, format, platform, placement };
    const r = await renderEmission({
      emission,
      outputConfigSlot,
      brandKit,
      brandProfile,
      supabase,
      runId,
      userId,
      itemIndex,
      item,
      keys,
      designLanguageId,
      username,
    });
    if (r.ok) written++;
    else console.error(`[compose] renderEmission failed for ${slotKey}: ${r.error}`);
  }

  return { written_count: written, skipped_count_due_to_cap: skipped };
}

export default { composeApproved };
