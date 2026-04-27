/**
 * Craft Rules — Universal writing discipline applied across all formats.
 *
 * These rules were forged in the Shorts production engine (productionEngine.js)
 * and generalised here. Each format adapter composes these rules with
 * format-specific constraints (e.g. LinkedIn's 210-char "see more" fold,
 * a Google RSA headline's 30-character ceiling).
 *
 * Craft Rules govern SENTENCE-LEVEL discipline (max-words, banned phrases,
 * connectors, richness, specificity). Narrative Theory (core/narrativeTheory.js)
 * governs STRUCTURE-LEVEL discipline (pull mechanisms, arc shape, hook
 * technique). buildCraftRulesSection() composes both via the
 * `includeNarrativeTheory` flag so every format gets the same structural
 * foundation by default.
 */

import { buildNarrativeTheorySection } from './narrativeTheory.js';

// ─── SENTENCE-LEVEL RULES ────────────────────────────────────────────────────

export const SENTENCE_RULES = {
  max_words_per_sentence: 15,
  no_semicolons: true,
  no_which_clauses: true,
  prefer_fragments: true,
  rule_text: `SENTENCE RULES (MANDATORY — violating these produces bad writing):
- Every sentence UNDER 15 words. No exceptions.
- NO semicolons. Ever. Break into two sentences.
- NO "which" followed by a clause. Break into two sentences.
- If a sentence has a comma + "and" + more info — break it into two sentences.
- If a sentence has an em dash + a clause — consider breaking it.
- Fragmented sentences are GOOD: "Crimson waterfalls. Glowing plants. Blocks that broke the game's own physics."
- Each sentence should be its own micro-revelation.

BAD: "In Java 1.17 a rare world-gen glitch created the 'Crimson Cascade' — it shows up in only 0.003% of worlds, and as of early 2026 only about 150 players ever documented finding it."
GOOD: "In 2021, a player loaded a new world and found something impossible. Crimson waterfalls. Glowing plants that don't exist in the game's code. They posted screenshots. Almost nobody believed them."`,
};

// ─── BANNED PHRASES AND PATTERNS ─────────────────────────────────────────────

export const UNIVERSAL_BANNED_PHRASES = [
  'But here\'s where it gets interesting',
  'And that\'s not even the weird part',
  'And that\'s not even the strangest part',
  'Now pay attention to this part',
  'What nobody expected was',
  'It remains one of',
  'One-of-a-kind specimen',
  // Added 2026-04-19 (writer quality overhaul): common AI-slop signals.
  'The truth is',
  'Here\'s the reality',
  'Here\'s the thing',
  'What if I told you',
  'The secret to',
  'In today\'s world',
  'At the end of the day',
  'Let\'s be real',
  'Let\'s be honest',
  'Believe it or not',
  'Plot twist',
  'Spoiler alert',
  'The reality is',
  'What most people don\'t realize',
  'Nobody talks about this',
  'This is going to blow your mind',
  'I\'ll never look at',
  'Wait for it',
];

export const BANNED_OPENERS = [
  'Turns out', // overused kicker opener
  'Let me tell you about',
  'In this video',
  'Today we\'re going to',
  'So basically',
  'Interestingly enough',
  // Added 2026-04-19 (writer quality overhaul): scroll-worn hook openers.
  'The truth is',
  'Here\'s the thing',
  'What if I told you',
  'Ever wondered',
  'Have you ever',
  'Did you know',
  'Picture this',
  'Imagine',
  'Let me paint a picture',
  'Story time',
  'Quick story',
  'Real talk',
  'PSA',
  'Hot take',
  'Unpopular opinion',
  'Hear me out',
];

export const AI_CLICHES = [
  'landscape', // "the landscape of"
  'leverage',
  'delve into',
  'tapestry',
  'it\'s important to note',
  'in the realm of',
  'navigate the complexities',
  'unlock the potential',
  'elevate your',
  'supercharge',
  // Added 2026-04-19 (writer quality overhaul): marketing-deck tells.
  'game-changer',
  'game changing',
  'revolutionary',
  'cutting-edge',
  'state-of-the-art',
  'paradigm shift',
  'seamless',
  'robust',
  'holistic',
  'synergy',
  'streamline',
  'optimize for',
  'drill down',
  'deep dive into',
  'at scale',
  'world-class',
  'next-level',
  'thought leader',
];

export const CTA_PATTERNS = [
  'link in bio', 'sign up', 'get started', 'learn more at', 'visit our',
  'check out our', 'subscribe to', 'follow us', 'join our', 'download our',
  'use code', 'promo code', 'discount', 'free trial', 'click the link',
  'tap the link', 'head to our', 'available at', 'shop now', 'buy now',
  'order now', 'get yours', 'limited time', 'act now', 'don\'t miss',
  'comment', 'save this', 'like and subscribe', 'pause here', 'replay',
  'if this helped you',
];

export const SELLING_PATTERNS = [
  'our product', 'our service', 'our platform', 'our solution', 'our tool',
  'our app', 'our team', 'our company', 'we offer', 'we provide',
  'we built', 'we created', 'we designed', 'we help', 'we make',
  'you should buy', 'you should try', 'you should use',
];

export const HEDGING_WORDS = [
  'might',
  'could',
  'perhaps',
  'possibly',
  'somewhat',
  'relatively',
  'arguably',
];

// ─── CONNECTOR RULES ─────────────────────────────────────────────────────────

export const CONNECTOR_RULES = `THE CONNECTOR RULE: Write connectors that feel like the NEXT THING A FASCINATED PERSON WOULD SAY. Not a signpost. Not a formula. The natural next breath.

How to write a great connector:
1. SPECIFIC to the content. "Then the second photo loaded" belongs to THIS story and no other.
2. CARRIES INFORMATION, not just signals a transition. "The timeline didn't match" advances the story. "Now pay attention to this part" is an empty instruction.
3. MATCHES THE NICHE TONE. Horror whispers. Finance calculates. Science marvels.
4. NEVER the same phrase twice in one piece. If you reach for the same connector pattern, the content isn't escalating enough — fix the content, not the connector.

HARD RULES:
- At least 3 connectors per piece, ALL DIFFERENT from each other
- NEVER use any banned connector phrase
- If a connector could work in ANY piece about ANY topic, it's too generic. Rewrite it to be specific to THIS story.`;

// ─── RICHNESS VS CUTTING ─────────────────────────────────────────────────────

export const RICHNESS_RULES = `RICHNESS IS NOT FILLER

Concision means no WASTED words. It does NOT mean fewest possible words. A piece that's technically tight but feels thin is worse than one that takes an extra 10 seconds to ground you in a scene.

FILLER (cut these):
- "So basically what happened was..."
- "It's important to note that..."
- "Interestingly enough..."
- Repeating something already said
- Adjectives that don't add information ("very," "really," "incredibly")

RICHNESS (keep these):
- Sensory details that put the viewer IN the scene ("A kitchen table, a laptop, and a wholesale deal from Guangzhou")
- The human moment before the crisis that makes the viewer identify with the character
- The second piece of evidence that transforms a claim into a pattern
- The folklore connection that makes a modern story feel ancient
- The specific number that makes a vague threat concrete
- The [BEAT] pause that lets a revelation land instead of rushing past it

A richer piece with one layer of story will always outperform a thinner piece that's technically tight but emotionally flat. When in doubt, add a LAYER — don't trim to the bone.`;

// ─── SPECIFICITY OVER ADJECTIVES ─────────────────────────────────────────────

export const SPECIFICITY_RULES = `SPECIFICITY OVER ADJECTIVES

"Terrifying" tells me nothing.
"Too thin. Too tall. Standing at the end of streets where nobody should be." — that's terror through DETAIL.

- Horror: Describe the wrong detail, not the emotion.
- Finance: Give the exact number, not "a lot."
- Science: Give the comparison, not "really big."
- History: Name the person's age and what they were doing, not "a brave soldier."

The label is always weaker than the detail.`;

// ─── VISUAL LANGUAGE RULES ───────────────────────────────────────────────────

export const VISUAL_LANGUAGE_RULES = `VISUAL LANGUAGE RULES

When writing visual prompts or image briefs, follow this structure:
1. SUBJECT first — the key noun or action from the narration. What is the viewer looking at?
2. LIGHTING second — source, direction, temperature. Not "nice lighting" but "warm practicals with soft fill from screen left."
3. ATMOSPHERE third — depth layers, textures, materials. What can you touch?

CINEMATOGRAPHIC PRECISION:
- Use specific lens language: "85mm shallow DoF" not "blurry background"
- Name the light SOURCE: "single overhead fluorescent" not "dim lighting"
- Describe light DIRECTION: "rim-lit from behind" not "dramatic lighting"
- Include TEXTURE and MATERIAL: "brushed concrete, condensation on glass" not "industrial setting"
- Specify DEPTH: "sharp foreground hand, soft midground figure, blurred background corridor"
- Name the camera MOVE: "slow dolly left" not "camera moves"

DESCRIBE ONE FROZEN MOMENT:
- Not a sequence ("she walks to the door and opens it")
- One instant: "her hand on the brass doorknob, knuckles white, hallway light cutting across her wrist"
- The image generation model creates ONE frame — give it ONE moment to freeze

GROUND ABSTRACT MOODS IN PHYSICAL DETAIL:
- "eerie" → "green-tinged fluorescent flicker, one bulb dead, wet floor reflecting the remaining light"
- "warm" → "amber practicals, soft window-light spill across a wool blanket, steam rising from a mug"
- "tense" → "shallow DoF, tight framing, subject pushed to frame edge, single bead of sweat on temple"
- "luxurious" → "specular highlights on polished marble, brass fixtures catching warm key light, velvet texture"

EVERY visual prompt should answer three questions:
1. What is the SUBJECT? (the specific thing the viewer's eye goes to first)
2. Where is the LIGHT? (source, direction, colour temperature)
3. What can you TOUCH? (textures, materials, surfaces)`;

// ─── COMPOSITION HELPERS ─────────────────────────────────────────────────────

/**
 * Build the full "craft rules" section of a system prompt.
 * Can be customised per format by passing extra banned phrases or adjusting
 * which sections are included.
 */
export function buildCraftRulesSection({
  extraBannedPhrases = [],
  extraBannedOpeners = [],
  includeConnectorRules = true,
  includeRichness = true,
  includeSpecificity = true,
  includeVisualRules = false,
  includeNarrativeTheory = true, // pull mechanisms + arcs + hook techniques
  isBrandContent = false,        // if true, narrative theory includes The Gap
  format = 'long_form', // long_form | compact | micro (for Ads)
} = {}) {
  const banned = [...UNIVERSAL_BANNED_PHRASES, ...extraBannedPhrases];
  const bannedOpeners = [...BANNED_OPENERS, ...extraBannedOpeners];

  const sections = [];

  // Narrative theory — structural foundation. Placed FIRST so the writer
  // has the shape of the piece before the sentence-level constraints land.
  if (includeNarrativeTheory) {
    sections.push(buildNarrativeTheorySection({ format, includeTheGap: isBrandContent }));
  }

  // Sentence rules — apply at all scales
  sections.push(`═══ WRITING VOICE — THE #1 RULE ═══

Read every sentence aloud. If it sounds like a textbook, rewrite it until it sounds like SPEECH.

${SENTENCE_RULES.rule_text}`);

  // Connector rules — for long-form content
  if (includeConnectorRules && format !== 'micro') {
    sections.push(`═══ CONNECTIVE TISSUE ═══

${CONNECTOR_RULES}`);
  }

  // Banned phrases
  sections.push(`═══ BANNED PHRASES — NEVER USE ═══
${banned.map(p => `  - "${p}"`).join('\n')}

BANNED OPENERS — NEVER start a hook, kicker, or section with:
${bannedOpeners.map(p => `  - "${p}..."`).join('\n')}

BANNED CTA LANGUAGE (kicker/close):
- Any direct CTA: "comment", "save", "like", "subscribe", "follow", "pause here", "replay", "link in bio"
- Any fourth-wall break instructing the viewer to do something

BANNED AI CLICHES:
${AI_CLICHES.map(p => `  - "${p}"`).join('\n')}

HEDGING WORDS — banned in headlines + first/last sentences of body:
${HEDGING_WORDS.map(p => `  - "${p}"`).join('\n')}
Hedging weakens conviction. State the claim. If the handoff doesn't ground a specific, write the GENERAL version with confidence ("the failure mode here is X"), not the hedged version ("X may sometimes apply"). The runtime gate flags occurrences as warnings.`);

  // Specificity
  if (includeSpecificity) {
    sections.push(`═══ ${SPECIFICITY_RULES}`);
  }

  // Richness — not relevant for micro ad copy
  if (includeRichness && format !== 'micro') {
    sections.push(`═══ ${RICHNESS_RULES}`);
  }

  // Visual language — for formats that produce visual prompts or image briefs
  if (includeVisualRules) {
    sections.push(`═══ ${VISUAL_LANGUAGE_RULES}`);
  }

  return sections.join('\n\n');
}

export default {
  SENTENCE_RULES,
  UNIVERSAL_BANNED_PHRASES,
  BANNED_OPENERS,
  AI_CLICHES,
  CTA_PATTERNS,
  SELLING_PATTERNS,
  HEDGING_WORDS,
  CONNECTOR_RULES,
  RICHNESS_RULES,
  SPECIFICITY_RULES,
  VISUAL_LANGUAGE_RULES,
  buildCraftRulesSection,
};
