/**
 * Voice Memory — extracts voice fingerprints from sample text.
 *
 * A fingerprint captures HOW a creator/brand writes — sentence rhythm,
 * fragment usage, distinctive phrasing, connector vocabulary — separate
 * from WHAT they write about. It can then be applied to any structured
 * script as a "voice pass" to make the output sound like that creator.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';

// ─── FINGERPRINT SCHEMA ────────────────────────────────────────────────

const FingerprintSchema = z.object({
  voice_summary: z.string().describe('One-sentence description of this voice. E.g., "Curtis Connor: deadpan-then-explosive; short fragments stacked into punchlines; casual profanity; pop-culture parentheticals."'),
  sentence_patterns: z.object({
    avg_length_estimate: z.number().describe('Rough average words-per-sentence. Short-form creators usually 5-15.'),
    fragment_ratio_estimate: z.number().min(0).max(1).describe('Rough proportion of sentences that are fragments (not grammatically complete). 0.0 = never, 1.0 = always.'),
    rhythm: z.enum(['staccato','flowing','punctuated','mixed']).describe('Overall sentence rhythm'),
    rhythm_description: z.string().describe('Specific description of the rhythm — e.g., "Short setups, then a long sentence that pays off, then three one-word fragments."'),
  }),
  distinctive_phrasing: z.array(z.string()).describe('Specific phrases, connectors, or verbal tics this voice uses repeatedly. Quote exact phrases when possible. 5-15 items.'),
  vocabulary_notes: z.string().describe('Register (formal/casual), slang usage, technicality, any distinctive word choices'),
  prosodic_markers: z.array(z.string()).describe('How this voice creates rhythm visually — em dashes? ellipses? ALL CAPS for emphasis? (BEAT) pauses? Line breaks? List specific markers used.'),
  opening_patterns: z.array(z.string()).describe('How this voice tends to START beats/paragraphs. E.g., "Often opens with a one-word fragment that labels the thing." or "Drops in mid-action with no setup."'),
  closing_patterns: z.array(z.string()).describe('How this voice tends to END beats/paragraphs. E.g., "Closes with a one-liner that reframes everything." or "Trails off with ellipses for dramatic effect."'),
  tone_markers: z.array(z.string()).describe('Emotional/attitudinal markers. E.g., "Sarcastic asides in parens." or "Genuine earnestness with no irony." or "Mock-serious academic voice for comedic distance."'),
  do_use: z.array(z.string()).describe('Specific things to DO when writing in this voice. 5-10 concrete directives.'),
  dont_use: z.array(z.string()).describe('Specific things to AVOID. Anti-patterns that would break this voice. 5-10 directives.'),
});

const SYSTEM_PROMPT = `You are a voice analyst. Given a sample of someone's writing or transcribed speech, extract a precise "voice fingerprint" that captures HOW they write — not what they write about.

Your output is prescriptive: it will be used as instructions to rewrite other scripts in this voice. Every field must be specific, quotable, and actionable.

WHAT MAKES A GOOD FINGERPRINT:
- Cites SPECIFIC phrases from the sample, not generic labels
- Distinguishes this voice from a generic confident voice
- Names both what to DO and what to AVOID
- Captures prosody (rhythm, punctuation tics, line breaks, capitalization)

BAD FINGERPRINT (too generic):
- "Casual and conversational tone"
- "Uses short sentences"
- "Engaging and relatable"

GOOD FINGERPRINT (specific, actionable):
- "Opens with one-word setups: 'Okay.' 'Right.' 'Look.' Then jumps to action."
- "Uses 'literally' as a rhythmic pause-word before punchlines"
- "Closes beats with '[beat]...which, by the way, is fucking insane.' — the 'by the way' parenthetical is signature"
- "Never uses 'moreover', 'furthermore', 'additionally' — uses 'And' or just no connector"

DO NOT invent patterns not present in the sample. If the sample is short or uniform, report honestly that the fingerprint has limited confidence.`;

/**
 * Extract a voice fingerprint from sample text.
 *
 * @param {object} params
 * @param {string} params.sampleText - Raw text/transcript sample. 500-10000 chars ideal.
 * @param {string} [params.voiceName] - Optional name for the voice (helps Claude's mental model)
 * @param {string} [params.sourceType] - user_sample | creator_transcripts | past_scripts | brand_voice
 * @param {string} [params.userId]
 * @param {string} [params.userEmail]
 * @returns {Promise<object|null>} Fingerprint object or null on failure
 */
export async function extractVoiceFingerprint({ sampleText, voiceName, sourceType = 'user_sample', userId, userEmail }) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required');
  if (!sampleText || sampleText.length < 100) throw new Error('sampleText must be at least 100 characters');

  const client = new Anthropic({ apiKey: anthropicKey });

  // Truncate very long samples
  const truncated = sampleText.slice(0, 15000);

  const userPrompt = `Extract the voice fingerprint from this sample.
${voiceName ? `\nVOICE NAME (for context): ${voiceName}` : ''}
SOURCE TYPE: ${sourceType}

SAMPLE:
${truncated}

Return the full structured fingerprint. Be specific and quote exact phrases wherever possible.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 3072,
      system: SYSTEM_PROMPT,
      tools: [{ name: 'voice_fingerprint', description: 'Output the voice fingerprint', input_schema: zodToJsonSchema(FingerprintSchema) }],
      tool_choice: { type: 'tool', name: 'voice_fingerprint' },
      messages: [{ role: 'user', content: userPrompt }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) return null;

    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'voice_fingerprint',
      input_tokens: response.usage?.input_tokens || 0,
      output_tokens: response.usage?.output_tokens || 0,
      model: 'claude-sonnet-4-6',
    }).catch(() => {});

    return toolUse.input;
  } catch (err) {
    console.error('[voiceMemory] Fingerprint extraction failed:', err.message);
    throw err;
  }
}

/**
 * Format a fingerprint into instructions for the writer/voice pass.
 */
export function formatFingerprintForWriter(fingerprint) {
  if (!fingerprint) return '';
  const parts = [];
  parts.push('═══ VOICE FINGERPRINT (rewrite in THIS voice — preserve structure) ═══');
  parts.push(`SUMMARY: ${fingerprint.voice_summary}`);
  parts.push('');
  parts.push(`RHYTHM: ${fingerprint.sentence_patterns?.rhythm} — ${fingerprint.sentence_patterns?.rhythm_description}`);
  parts.push(`Avg sentence length: ~${fingerprint.sentence_patterns?.avg_length_estimate} words. Fragment ratio: ${fingerprint.sentence_patterns?.fragment_ratio_estimate}.`);
  parts.push('');
  if (fingerprint.distinctive_phrasing?.length) {
    parts.push('DISTINCTIVE PHRASING (use where they fit naturally):');
    for (const p of fingerprint.distinctive_phrasing) parts.push(`  - ${p}`);
    parts.push('');
  }
  if (fingerprint.prosodic_markers?.length) {
    parts.push('PROSODIC MARKERS (use these):');
    for (const m of fingerprint.prosodic_markers) parts.push(`  - ${m}`);
    parts.push('');
  }
  if (fingerprint.opening_patterns?.length) {
    parts.push('OPENING PATTERNS:');
    for (const o of fingerprint.opening_patterns) parts.push(`  - ${o}`);
    parts.push('');
  }
  if (fingerprint.closing_patterns?.length) {
    parts.push('CLOSING PATTERNS:');
    for (const c of fingerprint.closing_patterns) parts.push(`  - ${c}`);
    parts.push('');
  }
  if (fingerprint.tone_markers?.length) {
    parts.push('TONE MARKERS:');
    for (const t of fingerprint.tone_markers) parts.push(`  - ${t}`);
    parts.push('');
  }
  if (fingerprint.vocabulary_notes) {
    parts.push(`VOCABULARY: ${fingerprint.vocabulary_notes}`);
    parts.push('');
  }
  if (fingerprint.do_use?.length) {
    parts.push('DO:');
    for (const d of fingerprint.do_use) parts.push(`  ✓ ${d}`);
    parts.push('');
  }
  if (fingerprint.dont_use?.length) {
    parts.push("DON'T:");
    for (const d of fingerprint.dont_use) parts.push(`  ✗ ${d}`);
    parts.push('');
  }
  parts.push('CRITICAL: Voice changes WORDS and RHYTHM. It does NOT change STRUCTURE. The Fichtean beat assignments, information content, and emotional arc must remain identical. You are rewriting HOW each beat speaks, not WHAT each beat says.');
  return parts.join('\n');
}
