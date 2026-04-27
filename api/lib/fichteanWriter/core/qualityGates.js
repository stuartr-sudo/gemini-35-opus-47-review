/**
 * Quality Gates — Post-generation validators.
 *
 * These run AFTER generation and return an array of violations.
 * They do NOT block output — they annotate. The UI shows violations
 * as warnings the user can decide to fix.
 *
 * Composable: a caller picks which gates to run depending on format.
 */

import {
  UNIVERSAL_BANNED_PHRASES,
  BANNED_OPENERS,
  AI_CLICHES,
  CTA_PATTERNS,
  SELLING_PATTERNS,
  HEDGING_WORDS,
} from './craftRules.js';

/**
 * A violation record.
 * { type, severity: 'critical'|'warning'|'info', message, match? }
 */

// ─── GATE: BRAND MODE ────────────────────────────────────────────────────────

/**
 * Scan text for brand-mode violations: brand name, CTAs, selling language.
 */
export function validateBrandMode(text, brandName) {
  const violations = [];
  const lower = text.toLowerCase();

  if (brandName && lower.includes(brandName.toLowerCase())) {
    violations.push({
      type: 'brand_name',
      severity: 'critical',
      message: `Brand name "${brandName}" appears in the content. Brand-mode content must never name the brand.`,
      match: brandName,
    });
  }

  for (const pattern of CTA_PATTERNS) {
    if (lower.includes(pattern)) {
      violations.push({
        type: 'cta',
        severity: 'critical',
        message: `CTA language detected: "${pattern}". Brand-mode content must not contain CTAs.`,
        match: pattern,
      });
    }
  }

  for (const pattern of SELLING_PATTERNS) {
    if (lower.includes(pattern)) {
      violations.push({
        type: 'selling',
        severity: 'warning',
        message: `Selling language detected: "${pattern}". Brand-mode content should not reference the brand directly.`,
        match: pattern,
      });
    }
  }

  return violations;
}

// ─── GATE: SENTENCE DISCIPLINE ───────────────────────────────────────────────

/**
 * Flag sentences over the word limit, semicolons, "which" clauses.
 */
export function validateSentenceDiscipline(text, { maxWords = 15 } = {}) {
  const violations = [];
  // Split on sentence-ending punctuation while preserving context for errors
  const sentences = text
    .replace(/\[BEAT\]/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    const cleaned = sentence.replace(/[^\w\s'-]/g, '');
    const wordCount = cleaned.split(/\s+/).filter(Boolean).length;

    if (wordCount > maxWords) {
      violations.push({
        type: 'sentence_too_long',
        severity: 'warning',
        message: `Sentence is ${wordCount} words (limit ${maxWords}): "${sentence.slice(0, 80)}${sentence.length > 80 ? '...' : ''}"`,
        match: sentence,
      });
    }

    if (sentence.includes(';')) {
      violations.push({
        type: 'semicolon',
        severity: 'warning',
        message: `Semicolon found — split into two sentences: "${sentence.slice(0, 80)}${sentence.length > 80 ? '...' : ''}"`,
        match: sentence,
      });
    }

    if (/\b,\s*which\b/i.test(sentence)) {
      violations.push({
        type: 'which_clause',
        severity: 'info',
        message: `",which" clause detected — consider splitting: "${sentence.slice(0, 80)}${sentence.length > 80 ? '...' : ''}"`,
        match: sentence,
      });
    }
  }

  return violations;
}

// ─── GATE: BANNED PHRASES ────────────────────────────────────────────────────

export function validateBannedPhrases(text) {
  const violations = [];
  const lower = text.toLowerCase();

  for (const phrase of UNIVERSAL_BANNED_PHRASES) {
    if (lower.includes(phrase.toLowerCase())) {
      violations.push({
        type: 'banned_phrase',
        severity: 'warning',
        message: `Overused phrase: "${phrase}". Rewrite with a content-driven connector.`,
        match: phrase,
      });
    }
  }

  for (const cliche of AI_CLICHES) {
    if (lower.includes(cliche.toLowerCase())) {
      violations.push({
        type: 'ai_cliche',
        severity: 'warning',
        message: `AI-cliché word: "${cliche}". Replace with specific language.`,
        match: cliche,
      });
    }
  }

  return violations;
}

// ─── GATE: KICKER / CLOSING LINE ─────────────────────────────────────────────

export function validateKicker(kickerText) {
  const violations = [];
  const lower = kickerText.toLowerCase().trim();

  for (const opener of BANNED_OPENERS) {
    if (lower.startsWith(opener.toLowerCase())) {
      violations.push({
        type: 'kicker_opener',
        severity: 'warning',
        message: `Kicker starts with overused opener: "${opener}". Vary the opening.`,
        match: opener,
      });
    }
  }

  // Check for fourth-wall breaks and CTAs in the kicker specifically
  for (const pattern of CTA_PATTERNS) {
    if (lower.includes(pattern)) {
      violations.push({
        type: 'kicker_cta',
        severity: 'critical',
        message: `Kicker contains CTA language: "${pattern}". Kickers must stay inside the narrative.`,
        match: pattern,
      });
    }
  }

  return violations;
}

// ─── GATE: HEDGING ───────────────────────────────────────────────────────────

export function validateHedging(text) {
  const violations = [];
  const lower = ` ${text.toLowerCase()} `;
  for (const word of HEDGING_WORDS) {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    const matches = lower.match(regex);
    if (matches && matches.length > 0) {
      violations.push({
        type: 'hedging',
        severity: 'info',
        message: `Hedging word "${word}" appears ${matches.length}x — prefer specific claims.`,
        match: word,
      });
    }
  }
  return violations;
}

// ─── COMPOSED GATES ──────────────────────────────────────────────────────────

/**
 * Run every gate relevant to a long-form Fichtean piece (Short, carousel, email).
 */
export function runFullGate({
  text,
  kickerText = null,
  brandName = null,
  maxWords = 15,
}) {
  const violations = [];
  violations.push(...validateSentenceDiscipline(text, { maxWords }));
  violations.push(...validateBannedPhrases(text));
  violations.push(...validateHedging(text));
  if (kickerText) violations.push(...validateKicker(kickerText));
  if (brandName) violations.push(...validateBrandMode(text, brandName));

  const critical = violations.filter(v => v.severity === 'critical').length;
  const warning = violations.filter(v => v.severity === 'warning').length;
  const info = violations.filter(v => v.severity === 'info').length;

  return {
    violations,
    summary: { critical, warning, info, total: violations.length },
    passed: critical === 0,
  };
}

/**
 * Run a lightweight gate appropriate for micro copy (ads, single-line hooks).
 * Skips sentence-length (headlines are intentionally tight) and hedging.
 */
export function runMicroGate({ text, brandName = null }) {
  const violations = [];
  violations.push(...validateBannedPhrases(text));
  if (brandName) violations.push(...validateBrandMode(text, brandName));
  return {
    violations,
    summary: {
      critical: violations.filter(v => v.severity === 'critical').length,
      warning: violations.filter(v => v.severity === 'warning').length,
      info: 0,
      total: violations.length,
    },
    passed: violations.filter(v => v.severity === 'critical').length === 0,
  };
}

export default {
  validateBrandMode,
  validateSentenceDiscipline,
  validateBannedPhrases,
  validateKicker,
  validateHedging,
  runFullGate,
  runMicroGate,
};
