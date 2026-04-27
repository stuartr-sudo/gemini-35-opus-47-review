/**
 * Structural Outlier Analysis — extracts structural DNA from top-performing videos.
 *
 * Unlike simple outlier title search, this module:
 *   1. Searches for viral videos in a niche (via Exa)
 *   2. Pulls their transcripts (via Exa content fetch or YouTube API)
 *   3. Extracts structural metrics: beat timing, hook length, sentence stats
 *   4. Returns AGGREGATED metrics the writer can target
 *
 * Example output fed to writer:
 *   "Top performers in {niche}:
 *    - Avg 7 beats, 22-sec hook-to-escalation gap
 *    - Hooks under 6 words in 70% of cases
 *    - Climax at 78% of video length (not midpoint)
 *    - Avg sentence: 8.3 words, 38% fragments"
 *
 * This gives the writer structural benchmarks, not just content inspiration.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';

// ─── TRANSCRIPT SEARCH (via Exa) ────────────────────────────────────────

async function searchOutlierTranscripts(niche, exaKey, { numResults = 6 } = {}) {
  const nicheClean = String(niche).replace(/_/g, ' ');
  const query = `site:youtube.com/shorts ${nicheClean} viral 2025 2026 million views`;

  try {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'x-api-key': exaKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        numResults,
        type: 'auto',
        useAutoprompt: true,
        contents: {
          text: { maxCharacters: 5000, includeHtmlTags: false },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      console.error('[structuralOutliers] Exa search failed:', res.status);
      return [];
    }
    const data = await res.json();
    return (data.results || [])
      .map(r => ({
        title: r.title,
        url: r.url,
        text: r.text || '',
        publishedDate: r.publishedDate,
      }))
      .filter(r => r.text && r.text.length > 200);  // need transcript-like content
  } catch (err) {
    console.error('[structuralOutliers] Search error:', err.message);
    return [];
  }
}

// ─── DETERMINISTIC SENTENCE-LEVEL ANALYSIS ──────────────────────────────

/**
 * Split transcript text into sentences/fragments and compute stats.
 */
function analyzeTextStructure(text) {
  if (!text || text.length < 100) return null;

  // Remove excessive whitespace, timestamps, and boilerplate
  const cleaned = text
    .replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]/g, '')     // [0:15] or [1:23:45]
    .replace(/\(\d+:\d{2}\)/g, '')                   // (0:15)
    .replace(/\s+/g, ' ')
    .trim();

  // Split into sentences (approximate — rely on . ! ? followed by space or end)
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (sentences.length === 0) return null;

  const wordCounts = sentences.map(s => s.split(/\s+/).filter(Boolean).length);
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  const avgLen = totalWords / sentences.length;
  const shortest = Math.min(...wordCounts);
  const longest = Math.max(...wordCounts);

  // Fragment ratio: sentences that DON'T look grammatically complete (< 4 words AND no verb marker)
  const fragments = sentences.filter(s => {
    const wc = s.split(/\s+/).filter(Boolean).length;
    return wc < 4;
  });
  const fragmentRatio = fragments.length / sentences.length;

  return {
    sentence_count: sentences.length,
    total_words: totalWords,
    avg_sentence_length: parseFloat(avgLen.toFixed(2)),
    shortest_sentence_words: shortest,
    longest_sentence_words: longest,
    fragment_ratio: parseFloat(fragmentRatio.toFixed(3)),
    first_sentence: sentences[0]?.slice(0, 200),
    last_sentence: sentences[sentences.length - 1]?.slice(0, 200),
  };
}

// ─── CLAUDE-POWERED STRUCTURAL EXTRACTION ───────────────────────────────

const VideoStructureSchema = z.object({
  url: z.string(),
  title: z.string(),
  beat_count: z.number().describe('Estimated number of distinct content beats in this transcript (hook, context, escalation, climax, kicker — count them)'),
  hook_word_count: z.number().describe('Number of words in the hook (first 1-2 sentences before context begins)'),
  hook_type: z.string().describe('Hook pattern — "paradox", "mystery", "number/specificity", "character_intro", "direct_question", "contrast", etc.'),
  climax_position_pct: z.number().describe('Where the climax (main reveal/payoff) occurs as % of total video length. 50 = midpoint, 80 = near the end.'),
  kicker_type: z.string().describe('Kicker pattern — "quotable line", "loop back to hook", "mirror question", "final reframe", "open ended"'),
  narrative_structure: z.enum(['linear','reveal_first','flashback','pattern_stacking','list','investigation']).describe('Overall narrative pattern'),
  information_pacing: z.enum(['dense','steady','accelerating','decelerating']),
  use_of_specifics: z.enum(['heavy','moderate','light']).describe('How much the transcript uses specific numbers/names/dates vs generalizations'),
});

const BatchAnalysisSchema = z.object({
  videos: z.array(VideoStructureSchema).describe('One entry per video analyzed'),
});

const SYSTEM_PROMPT = `You are a structural analyst for short-form video. You extract the STRUCTURAL DNA of transcripts — not what they SAY, but HOW they're built.

YOUR OUTPUT: For each transcript, extract structural metrics that can be TARGETED by a writer. Be quantitative where possible.

COUNTING BEATS:
- A beat is a distinct content unit with its own purpose (hook, context, escalation_1, etc.)
- Count natural pivots in the narrative — where the speaker changes topic or escalates tension
- Typical short: 5-9 beats

ESTIMATING CLIMAX POSITION:
- The climax is the main reveal or payoff — where the hook's tension resolves (or crystallizes)
- Express as % of total transcript length (50 = midpoint, 80 = 80% through)
- Top-performing shorts usually land climax at 70-85%, NOT midpoint

HOOK WORD COUNT: Count the first 1-2 sentences that establish the hook. Don't count the context beat.

HOOK TYPE: Classify as:
- paradox: two contradictory truths stated together
- mystery: "I saw X and I still don't know what it was"
- number/specificity: leads with a surprising specific number/date
- character_intro: opens on a character doing something
- direct_question: literally asks a question
- contrast: "Everyone thinks X. But actually Y."

KICKER TYPE:
- quotable line: a standalone quotable sentence
- loop back to hook: explicitly references opening
- mirror question: ends with a question that mirrors the hook
- final reframe: reframes everything just said
- open ended: trails off without resolution

Be specific. Don't return "unclear" — make your best assessment from the transcript.`;

/**
 * Analyze multiple video transcripts in parallel. Returns structural data per video.
 */
async function analyzeVideosWithClaude(videos, userEmail) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) return [];
  if (!videos?.length) return [];

  const client = new Anthropic({ apiKey: anthropicKey });

  // Compose a single batch analysis request
  const videosBlock = videos.map((v, i) => (
    `VIDEO ${i + 1}:
URL: ${v.url}
TITLE: ${v.title}
TRANSCRIPT (truncated):
${(v.text || '').slice(0, 3000)}`
  )).join('\n\n---\n\n');

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 3072,
      system: SYSTEM_PROMPT,
      tools: [{
        name: 'batch_structural_analysis',
        description: 'Analyze structural DNA of multiple viral videos',
        input_schema: zodToJsonSchema(BatchAnalysisSchema),
      }],
      tool_choice: { type: 'tool', name: 'batch_structural_analysis' },
      messages: [{
        role: 'user',
        content: `Extract structural DNA from these ${videos.length} viral short-form videos.

${videosBlock}

Return structural metrics for each video.`,
      }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) return [];

    if (response.usage && userEmail) {
      logCost({
        username: userEmail,
        category: 'anthropic',
        operation: 'structural_outlier_analysis',
        model: 'claude-sonnet-4-6',
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
      }).catch(() => {});
    }

    return toolUse.input.videos || [];
  } catch (err) {
    console.error('[structuralOutliers] Batch analysis failed:', err.message);
    return [];
  }
}

// ─── AGGREGATOR ────────────────────────────────────────────────────────

/**
 * Aggregate individual video structures into niche-level benchmarks.
 */
function aggregateStructures(videoStructures, deterministicStats) {
  if (!videoStructures.length) return null;

  const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  const median = (arr) => {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const mode = (arr) => {
    const counts = {};
    for (const v of arr) counts[v] = (counts[v] || 0) + 1;
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  };

  const beatCounts = videoStructures.map(v => v.beat_count).filter(Boolean);
  const hookWords = videoStructures.map(v => v.hook_word_count).filter(Boolean);
  const climaxPcts = videoStructures.map(v => v.climax_position_pct).filter(Boolean);
  const hookTypes = videoStructures.map(v => v.hook_type).filter(Boolean);
  const kickerTypes = videoStructures.map(v => v.kicker_type).filter(Boolean);
  const narrativeStructures = videoStructures.map(v => v.narrative_structure).filter(Boolean);
  const specificUse = videoStructures.map(v => v.use_of_specifics).filter(Boolean);

  const allSentenceAvgs = deterministicStats.map(d => d?.avg_sentence_length).filter(n => typeof n === 'number');
  const allFragmentRatios = deterministicStats.map(d => d?.fragment_ratio).filter(n => typeof n === 'number');

  return {
    sample_size: videoStructures.length,
    beat_count: {
      avg: parseFloat(avg(beatCounts).toFixed(1)),
      median: median(beatCounts),
      min: Math.min(...beatCounts),
      max: Math.max(...beatCounts),
    },
    hook_word_count: {
      avg: parseFloat(avg(hookWords).toFixed(1)),
      median: median(hookWords),
    },
    climax_position_pct: {
      avg: parseFloat(avg(climaxPcts).toFixed(1)),
      median: median(climaxPcts),
    },
    sentence_avg_length: {
      avg: parseFloat(avg(allSentenceAvgs).toFixed(2)),
    },
    fragment_ratio: {
      avg: parseFloat(avg(allFragmentRatios).toFixed(3)),
    },
    most_common_hook_type: mode(hookTypes),
    most_common_kicker_type: mode(kickerTypes),
    most_common_narrative_structure: mode(narrativeStructures),
    most_common_specificity: mode(specificUse),
    sources: videoStructures.map(v => ({ url: v.url, title: v.title })),
  };
}

// ─── MAIN FUNCTION ─────────────────────────────────────────────────────

/**
 * Run structural outlier analysis for a niche.
 *
 * @param {object} params
 * @param {string} params.niche - Niche key
 * @param {string} [params.userEmail]
 * @returns {Promise<object|null>} Aggregated structural benchmarks, or null if unavailable
 */
export async function analyzeStructuralOutliers({ niche, userEmail }) {
  const exaKey = process.env.EXA_API_KEY;
  if (!exaKey) {
    console.warn('[structuralOutliers] EXA_API_KEY not set — skipping');
    return null;
  }

  // Step 1: search for transcripts
  const videos = await searchOutlierTranscripts(niche, exaKey, { numResults: 6 });
  if (!videos.length) return null;

  // Step 2: deterministic text stats per video
  const deterministicStats = videos.map(v => analyzeTextStructure(v.text));

  // Step 3: Claude batch analysis
  const videoStructures = await analyzeVideosWithClaude(videos, userEmail);

  if (!videoStructures.length) return null;

  // Step 4: aggregate
  const benchmarks = aggregateStructures(videoStructures, deterministicStats);
  benchmarks.niche = niche;
  benchmarks._generated_at = new Date().toISOString();

  return benchmarks;
}

/**
 * Format benchmarks as a text block for writer injection.
 */
export function formatOutlierBenchmarksForWriter(benchmarks) {
  if (!benchmarks) return '';
  const parts = [];
  parts.push('═══ STRUCTURAL OUTLIER BENCHMARKS (match these numbers — this is what WINS in this niche) ═══');
  parts.push(`Based on ${benchmarks.sample_size} viral short-form videos in this niche.`);
  parts.push('');
  parts.push('BEAT COUNT:');
  parts.push(`  Target: ${benchmarks.beat_count.avg} beats (median ${benchmarks.beat_count.median}, range ${benchmarks.beat_count.min}-${benchmarks.beat_count.max})`);
  parts.push('');
  parts.push('HOOK:');
  parts.push(`  Target length: ${benchmarks.hook_word_count.avg} words (median ${benchmarks.hook_word_count.median})`);
  parts.push(`  Most common pattern: ${benchmarks.most_common_hook_type}`);
  parts.push('');
  parts.push('CLIMAX POSITION:');
  parts.push(`  Target: ${benchmarks.climax_position_pct.avg}% of video length (median ${benchmarks.climax_position_pct.median}%)`);
  parts.push(`  NOT midpoint. Top performers land climax late — around 75-85% through the video.`);
  parts.push('');
  parts.push('SENTENCE-LEVEL:');
  parts.push(`  Avg sentence length: ${benchmarks.sentence_avg_length.avg} words`);
  parts.push(`  Fragment ratio: ${benchmarks.fragment_ratio.avg} (${Math.round(benchmarks.fragment_ratio.avg * 100)}% of sentences are fragments)`);
  parts.push('');
  parts.push(`KICKER: Most common pattern: ${benchmarks.most_common_kicker_type}`);
  parts.push(`NARRATIVE STRUCTURE: ${benchmarks.most_common_narrative_structure}`);
  parts.push(`SPECIFICITY: ${benchmarks.most_common_specificity}`);
  parts.push('');
  parts.push('MATCH THESE BENCHMARKS. Deviation is fine if you have a specific reason, but default to hitting them.');
  return parts.join('\n');
}
