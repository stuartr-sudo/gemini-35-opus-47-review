/**
 * Voice Pass — rewrites each beat's voiceover in a specific voice.
 *
 * Preserves Fichtean structure exactly. Only changes WORD CHOICE, SENTENCE
 * RHYTHM, and PROSODY to match the fingerprint. Runs AFTER all structural
 * passes (draft/critique/revise/polish) and BEFORE final validators.
 */

import Anthropic from '@anthropic-ai/sdk';
import { logCost } from './costLogger.js';
import { formatFingerprintForWriter } from './voiceMemory.js';

const VOICE_PASS_SYSTEM = `You rewrite voiceover lines in a specific voice WITHOUT changing their meaning, facts, structure, or emotional arc.

INPUT: Original voiceover text + a voice fingerprint.
OUTPUT: The same text rewritten in the voice's rhythm, phrasing, and prosody.

STRICT RULES:
1. PRESERVE MEANING. Every fact, detail, name, number must remain.
2. PRESERVE STRUCTURE. Sentence count can vary slightly but the beat's role must hold.
3. MATCH RHYTHM. Sentence length patterns, fragment usage, punctuation must match fingerprint.
4. USE SIGNATURE PHRASING. Deploy the voice's distinctive phrases where they fit naturally.
5. RESPECT [BEAT] MARKERS. Keep [BEAT] pauses intact — they're TTS signals.
6. NO NEW CONTENT. Do not invent details, jokes, or context.
7. NEVER start with banned phrases: "Did you know", "In this video", "Hey guys", "Turns out"

OUTPUT: ONLY the rewritten voiceover text. No preamble. No explanation.`;

/**
 * Apply a voice fingerprint to a production package. Rewrites each beat's
 * voiceover in the voice's style while preserving everything else.
 *
 * @param {object} params
 * @param {object} params.pkg - Production package
 * @param {object} params.fingerprint - Voice fingerprint from voiceMemory.extractVoiceFingerprint
 * @param {string} [params.userEmail]
 * @returns {Promise<object>} Updated package with new voiceovers + metadata
 */
export async function applyVoicePass({ pkg, fingerprint, userEmail }) {
  if (!fingerprint) return { pkg, applied: false };
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) return { pkg, applied: false };

  const client = new Anthropic({ apiKey: anthropicKey });
  const fingerprintBlock = formatFingerprintForWriter(fingerprint);

  const newBeats = [];
  let totalInput = 0;
  let totalOutput = 0;

  // Process beats serially (context matters less than atomic rewrites)
  for (let i = 0; i < pkg.beats.length; i++) {
    const beat = pkg.beats[i];
    if (!beat.voiceover || beat.voiceover.length < 5) {
      newBeats.push(beat);
      continue;
    }

    const userPrompt = `${fingerprintBlock}

BEAT TYPE: ${beat.beat_type}
ORIGINAL VOICEOVER:
${beat.voiceover}

Rewrite this voiceover in the fingerprint's voice. Same meaning. Different voice.`;

    try {
      const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        system: VOICE_PASS_SYSTEM,
        messages: [{ role: 'user', content: userPrompt }],
      });
      const text = response.content.find(c => c.type === 'text')?.text?.trim() || beat.voiceover;
      newBeats.push({ ...beat, voiceover: text, voiceover_original: beat.voiceover });
      if (response.usage) {
        totalInput += response.usage.input_tokens || 0;
        totalOutput += response.usage.output_tokens || 0;
      }
    } catch (err) {
      console.warn(`[voicePass] Beat ${i} failed: ${err.message}`);
      newBeats.push(beat);
    }
  }

  const narration_full = newBeats.map(b => b.voiceover).join(' ');
  const total_word_count = narration_full.split(/\s+/).filter(Boolean).length;

  if (userEmail && totalInput > 0) {
    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'voice_pass',
      model: 'claude-sonnet-4-6',
      input_tokens: totalInput,
      output_tokens: totalOutput,
    }).catch(() => {});
  }

  return {
    pkg: { ...pkg, beats: newBeats, narration_full, total_word_count },
    applied: true,
    beats_rewritten: newBeats.length,
  };
}
