/**
 * Pattern Learning — captures script patterns at generation time + learns from feedback.
 *
 * Two-phase system:
 *   1. CAPTURE — when a script is generated, extract its structural pattern
 *      and save to script_patterns table (pending performance tag).
 *   2. LEARN — when generating new scripts, query patterns this user has
 *      tagged as 'viral' or 'good' for the same niche/brand, and inject
 *      them as inspiration.
 */

import { createClient } from '@supabase/supabase-js';

/**
 * Extract a structural pattern fingerprint from a production package.
 * Deterministic — no LLM. Captures the bones of what was written.
 *
 * @param {object} pkg - Production package
 * @returns {object} Pattern fingerprint
 */
export function extractPattern(pkg) {
  if (!pkg?.beats?.length) return null;

  const beatTypes = pkg.beats.map(b => b.beat_type);
  const sentences = (pkg.narration_full || '')
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);
  const wordCounts = sentences.map(s => s.split(/\s+/).filter(Boolean).length);
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  const avgLen = sentences.length ? totalWords / sentences.length : 0;
  const fragmentRatio = sentences.length ? wordCounts.filter(w => w < 4).length / sentences.length : 0;

  // Beat-by-beat summary
  const beatSummaries = pkg.beats.map((b, i) => ({
    index: i,
    type: b.beat_type,
    word_count: b.voiceover?.split(/\s+/).filter(Boolean).length || 0,
    has_text_overlay: !!b.text_overlay,
    transition: b.transition_out,
  }));

  return {
    // Structure
    beat_count: pkg.beats.length,
    beat_types: beatTypes,
    beat_summaries: beatSummaries,

    // Sentence-level stats
    sentence_count: sentences.length,
    total_word_count: totalWords,
    avg_sentence_length: parseFloat(avgLen.toFixed(2)),
    fragment_ratio: parseFloat(fragmentRatio.toFixed(3)),
    shortest_sentence: Math.min(...wordCounts, 0),
    longest_sentence: Math.max(...wordCounts, 0),

    // Content metadata
    hook_text: pkg.beats[0]?.voiceover?.slice(0, 200) || '',
    kicker_text: pkg.beats[pkg.beats.length - 1]?.voiceover?.slice(0, 200) || '',

    // Visual / music metadata
    visual_style: pkg.visual_style,
    music_style: pkg.music?.style,
    music_bpm: pkg.music?.bpm_range,

    // Multi-pass metadata (if present)
    emotional_arc: pkg._emotion_arc?.arc_name || null,
    peak_emotion: pkg._emotion_arc?.peak_emotion || null,
    post_structure: pkg._virality_thesis?.pattern_match || null,
    visual_language_motif: pkg._visual_language_plan?.motif?.name || null,
    shareability_score: pkg._virality_thesis?.shareability_score || null,
    sensory_grade: pkg._sensory_report?.grade || null,
  };
}

/**
 * Save a generated script's pattern to the database.
 *
 * @param {object} params
 * @param {object} params.pkg - Production package
 * @param {string} params.userId
 * @param {string} [params.brandKitId]
 * @param {string} [params.sourceType]
 * @param {string} [params.sourceRef]
 * @param {string} [params.seriesId]
 * @param {string} [params.draftId]
 * @param {string} [params.emotionalDriver]
 * @param {string} [params.contentAngleId]
 * @returns {Promise<object|null>} Saved row or null
 */
export async function captureScriptPattern(params) {
  const { pkg, userId, brandKitId, sourceType = 'shorts_builder', sourceRef, seriesId, draftId, emotionalDriver, contentAngleId } = params;
  if (!pkg || !userId) return null;

  const pattern = extractPattern(pkg);
  if (!pattern) return null;

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    const { data, error } = await supabase.from('script_patterns').insert({
      user_id: userId,
      brand_kit_id: brandKitId || null,
      source_type: sourceType,
      source_ref: sourceRef || null,
      series_id: seriesId || null,
      draft_id: draftId || null,
      title: pkg.title,
      niche: pkg.niche,
      topic: pkg.topic || pkg.title,
      narration_full: pkg.narration_full,
      pattern,
      performance_tag: 'unknown',
      emotional_driver: emotionalDriver || null,
      content_angle_id: contentAngleId || null,
    }).select().single();

    if (error) {
      console.error('[patternLearning] Save failed:', error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.error('[patternLearning] Save error:', err.message);
    return null;
  }
}

/**
 * Query past patterns tagged as 'viral' or 'good' for this user + niche.
 * Used during generation to inject winning patterns into the writer.
 *
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.niche
 * @param {string} [params.brandKitId]
 * @param {number} [params.limit=5]
 * @returns {Promise<Array>} Array of winning pattern rows
 */
export async function queryWinningPatterns({ userId, niche, brandKitId, limit = 5 }) {
  if (!userId || !niche) return [];

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  let query = supabase.from('script_patterns')
    .select('id, title, niche, topic, pattern, performance_tag, performance_notes, emotional_driver')
    .eq('user_id', userId)
    .eq('niche', niche)
    .in('performance_tag', ['viral', 'good'])
    .order('tagged_at', { ascending: false })
    .limit(limit);

  if (brandKitId) query = query.eq('brand_kit_id', brandKitId);

  const { data, error } = await query;
  if (error) {
    console.error('[patternLearning] Query failed:', error.message);
    return [];
  }
  return data || [];
}

/**
 * Format winning patterns as a writer-facing instruction block.
 */
export function formatWinningPatternsForWriter(patterns) {
  if (!patterns?.length) return '';

  const parts = [];
  parts.push('═══ YOUR WINNING PATTERNS (scripts you\'ve tagged as viral/good in this niche) ═══');
  parts.push(`${patterns.length} past winner(s) in this niche. Study their structure — don't copy topics, extract patterns.`);
  parts.push('');

  for (const p of patterns) {
    parts.push(`▸ ${p.performance_tag === 'viral' ? '🔥 VIRAL' : '✓ GOOD'}: "${p.title}"`);
    if (p.pattern?.beat_count) parts.push(`    Beats: ${p.pattern.beat_count} | Avg sentence: ${p.pattern.avg_sentence_length}w | Fragments: ${Math.round((p.pattern.fragment_ratio || 0) * 100)}%`);
    if (p.pattern?.peak_emotion) parts.push(`    Peak emotion: ${p.pattern.peak_emotion}`);
    if (p.pattern?.post_structure) parts.push(`    Post structure: ${p.pattern.post_structure}`);
    if (p.pattern?.hook_text) parts.push(`    Hook: "${p.pattern.hook_text.slice(0, 150)}${p.pattern.hook_text.length > 150 ? '...' : ''}"`);
    if (p.performance_notes) parts.push(`    Notes: ${p.performance_notes}`);
    parts.push('');
  }

  parts.push('PATTERN EXTRACTION: Look at the beat counts, sentence stats, and emotions above. What do these winners have in common? Aim to match their STRUCTURAL DNA — same beat count, same sentence rhythm, similar peak emotion — while telling a completely different story about THIS topic.');

  return parts.join('\n');
}
