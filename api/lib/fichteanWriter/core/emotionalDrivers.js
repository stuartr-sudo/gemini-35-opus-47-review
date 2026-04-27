/**
 * Emotional Drivers — The 5 psychological engines behind all Fichtean content.
 *
 * Originally defined in api/lib/brandMode.js. Moved here as the single source of
 * truth for every format (Shorts, LinkedIn, Carousel, Email, Ads, Social).
 *
 * ─── THEORETICAL GROUNDING ────────────────────────────────────────────────
 * Each driver is anchored in peer-reviewed behavioural psychology. Every
 * driver ALSO leverages one of the three pull mechanisms (information gap,
 * open loop, the gap) from core/narrativeTheory.js — pull mechanisms are the
 * STRUCTURAL engine; emotional drivers are the EMOTIONAL voltage that runs
 * through them.
 *
 *   FEAR      — Kahneman & Tversky, Prospect Theory (1979). Losses feel
 *               roughly 2× as strong as equivalent gains. The driver works
 *               by revealing a LOSS the viewer did not know they were
 *               exposed to. Pairs best with SPECIFICITY SIGNAL hooks.
 *
 *   IDENTITY  — Russell Belk, "Possessions and the Extended Self" (JCR 1988).
 *               People buy the version of themselves they want to be. The
 *               driver works by presenting a DICHOTOMY the viewer must
 *               categorise themselves into. Pairs best with PARADOX hooks.
 *
 *   CURIOSITY — George Loewenstein, "The Psychology of Curiosity" (1994).
 *               Curiosity is the DISCOMFORT of incomplete information — an
 *               aversive state, not a pleasure. This driver IS the
 *               Information Gap mechanism in its rawest form. Pairs
 *               directly with INFORMATION GAP hooks.
 *
 *   INJUSTICE — Jonathan Haidt, Moral Foundations Theory (2004). Fairness/
 *               cheating is a universal moral trigger across cultures. The
 *               driver works by revealing a SYSTEM that benefits the few
 *               at the expense of the many. Pairs best with CONTRADICTION
 *               hooks (fact that violates a sense of how things should be).
 *
 *   WONDER    — Keltner & Haidt, "Approaching Awe, a Moral, Spiritual and
 *               Aesthetic Emotion" (2003). Awe creates lasting positive
 *               association with whatever provokes it. The driver works by
 *               revealing SCALE or BEAUTY the viewer did not expect. Pairs
 *               best with CONFESSION or PARADOX hooks that feel intimate.
 *
 * SENTENCE RHYTHM IS DRIVER-SPECIFIC. Flattening every script to the same
 * cadence is the single most common writing failure in this system.
 *   - Fear → DECELERATION (sentences shorten, dread compresses)
 *   - Identity → PIVOT (first half one world, second half the mirror)
 *   - Curiosity → ACCELERATION (each revelation faster, gap widens)
 *   - Injustice → ACCUMULATION (fact on fact on fact, moral weight stacks)
 *   - Wonder → BREATHING (longer pauses, let the beautiful detail land)
 *
 * Each driver has:
 *   - tension_mechanic: the structural engine that creates pull-through
 *   - script_instruction: what the writer must do
 *   - pacing_note: sentence rhythm that matches the driver
 *   - failure_modes: predictable ways the driver gets mangled
 *
 * Design note: brandMode.js re-exports from here for backward-compatibility
 * until all call sites have been migrated.
 */

export const EMOTIONAL_DRIVERS = {
  // ── FEAR / LOSS AVERSION ──────────────────────────────────────────────
  // Kahneman: losses feel ~2x stronger than equivalent gains.
  fear: {
    key: 'fear',
    name: 'Fear / Loss Aversion',
    description: 'Content that makes the viewer feel the weight of what they could lose. Cautionary tales, real consequences, hidden risks.',
    tension_mechanic: 'The viewer discovers a risk they didn\'t know existed. Each beat reveals the risk is bigger/closer than they thought. The climax shows the full consequence. The kicker makes it personal.',
    script_instruction: 'The story should follow a real or realistic scenario where things went wrong. Ground it in specific numbers, dates, and consequences. The viewer should finish thinking "that could be me." NEVER use generic fear-mongering — every claim must be factually grounded. The fear should feel like a revelation, not a threat.',
    pacing_note: 'Decelerate toward the climax. Sentences get shorter. Each word carries more weight. Compression builds dread. The kicker is quiet and personal — a whisper, not a shout.',
    sentence_rhythm: 'deceleration',
    failure_modes: [
      'Fear without specificity — "bad things can happen" means nothing',
      'Fear without a path forward — the viewer should feel motivated, not helpless',
      'Fear fatigue — if every video is scary, the audience stops watching',
      'Exaggeration that undermines credibility — stick to real cases and real numbers',
    ],
    visual_approach: 'Restricted framing, close-ups, shallow depth of field. Desaturated palette with shadow-heavy compositions. Claustrophobic negative space — subject pushed to frame edge. Light sources: single harsh practicals, flashlight beams, screen glow in darkness. Textures: cold surfaces, condensation on glass, worn materials, peeling paint. Camera: slow push-in or static lock — no movement feels more unsettling than movement.',
    pairs_well_with_hat: ['black', 'white'],
    pairs_well_with_awareness: ['problem_aware', 'solution_aware'],
  },

  // ── IDENTITY / ASPIRATION ─────────────────────────────────────────────
  // Belk: people buy the version of themselves they want to be.
  identity: {
    key: 'identity',
    name: 'Identity / Aspiration',
    description: 'Content that makes the viewer categorize themselves and aspire to level up. The tension is self-recognition — "am I the amateur or the professional?"',
    tension_mechanic: 'The hook presents a dichotomy (two types of people, two approaches, two outcomes). The escalation reveals what separates them — and it\'s not what the viewer expects. The climax shows the specific behavior or decision that defines the professional. The kicker makes the viewer choose which side they\'re on.',
    script_instruction: 'Frame the content as a comparison between two approaches, two mindsets, or two types of people. NEVER be condescending about the "amateur" side — the viewer is probably there and you need them to feel motivated, not judged. The "professional" side should feel achievable, not elite. The brand\'s domain expertise should shine through the SPECIFICITY of the insight, not through self-promotion.',
    pacing_note: 'Pivot in the middle. First half establishes the dichotomy. Second half forces the viewer to choose. The kicker is a mirror, not a warning. Parallel structure because the choice is binary.',
    sentence_rhythm: 'pivot',
    failure_modes: [
      'Judging or shaming the viewer for being the "amateur" type',
      'Making the "professional" side feel unachievable',
      'Being vague about what actually differentiates the two types',
      'Sounding like a LinkedIn thought leader — be specific and grounded',
    ],
    visual_approach: 'Split compositions and mirror imagery. Before/after framing with selective focus shifting between subjects. Clean, aspirational lighting on the "professional" side — soft key with fill. Flat, unflattering light on the "amateur" side — overhead fluorescent, no shaping. Symmetrical framing that breaks as the dichotomy resolves. Camera: smooth tracking or dolly revealing the contrast.',
    pairs_well_with_hat: ['yellow', 'green'],
    pairs_well_with_awareness: ['solution_aware', 'product_aware'],
  },

  // ── CURIOSITY / EDUCATION ─────────────────────────────────────────────
  // Loewenstein: curiosity is the discomfort of incomplete information.
  curiosity: {
    key: 'curiosity',
    name: 'Curiosity / Education',
    description: 'Content that reveals something the viewer didn\'t know about the domain. The tension is the information gap — "how is that possible?" or "why does it work that way?"',
    tension_mechanic: 'The hook presents a surprising or counterintuitive fact. The escalation peels back layers — each beat reveals a deeper level of "how this actually works." The climax delivers the full picture. The kicker reframes what the viewer thought they knew.',
    script_instruction: 'Lead with the most SURPRISING insight, not the most important one. The viewer needs to feel "wait, WHAT?" in the first 3 seconds. Then explain the mechanism clearly — the viewer should feel smarter by the end, not confused. Use analogies and specific examples. The brand\'s expertise is demonstrated through the DEPTH and ACCURACY of the explanation.',
    pacing_note: 'Accelerate through escalation. Each revelation comes faster than the last. The information gap widens. The viewer is pulled forward by wanting to know, not by dreading what\'s next. The kicker reframes everything into a single insight that makes the whole video click.',
    sentence_rhythm: 'acceleration',
    failure_modes: [
      'Starting with the obvious instead of the surprising',
      'Explaining without grounding in specific examples',
      'Being so educational it feels like a lecture — maintain conversational tone',
      'Not connecting the knowledge back to the viewer\'s life',
    ],
    visual_approach: 'Reveal compositions — layers peeling back, macro/detail shots pulling out to wide context. Camera pushes toward the subject of interest (push-ins, motivated zooms). High clarity, sharp focus on the surprising detail with soft bokeh separating it from background. Bright, clean palette — key light on the reveal, fill everywhere else. Textures: polished, precise, laboratory-clean surfaces.',
    pairs_well_with_hat: ['green', 'white'],
    pairs_well_with_awareness: ['problem_aware', 'solution_aware'],
  },

  // ── INJUSTICE / MORAL OUTRAGE ─────────────────────────────────────────
  // Haidt: fairness/cheating is a universal moral trigger.
  injustice: {
    key: 'injustice',
    name: 'Injustice / Moral Outrage',
    description: 'Content that exposes something unfair in the domain. The tension is moral — "this shouldn\'t be happening." Extremely shareable because people want others to know.',
    tension_mechanic: 'The hook presents a fact that feels wrong. The escalation reveals the system or structure that allows it. The climax shows who benefits and who loses. The kicker makes the viewer feel empowered to respond differently.',
    script_instruction: 'Ground EVERY claim in verifiable facts. Injustice content that exaggerates or manipulates destroys brand credibility permanently. The outrage must be EARNED through evidence, not manufactured through rhetoric. Show the specific mechanism of unfairness — who profits, who pays, how the system enables it. The viewer should finish feeling informed and empowered, not just angry.',
    pacing_note: 'Accumulate through evidence. Fact on fact on fact. Each one adds moral weight. The climax is not a scare — it is a quiet "and that\'s how it works." The system is the villain, never a person. Always punch up.',
    sentence_rhythm: 'accumulation',
    failure_modes: [
      'Manufacturing outrage without evidence',
      'Punching down — always punch up at systems/institutions, never at individuals',
      'Leaving the viewer feeling helpless instead of empowered',
      'Being preachy — present the facts and let the viewer feel the injustice themselves',
    ],
    visual_approach: 'Documentary framing — evidence-style compositions, stark contrast, unflinching wide shots that refuse to look away. Harsh overhead or fluorescent lighting with no warmth. Raw textures: institutional tile, concrete, chain-link, paperwork stacks. Camera holds steady — no stylised movement, let the evidence speak. Split-screen or side-by-side compositions for inequality. Muted palette with occasional red or yellow accent on the injustice.',
    pairs_well_with_hat: ['black', 'white'],
    pairs_well_with_awareness: ['problem_aware', 'solution_aware'],
  },

  // ── WONDER / AWE ──────────────────────────────────────────────────────
  // Keltner & Haidt: awe increases generosity and creates lasting positive brand association.
  wonder: {
    key: 'wonder',
    name: 'Wonder / Awe',
    description: 'Content that makes the viewer marvel at something in the domain. The tension is fascination — "how is this possible?" driven by wonder rather than confusion.',
    tension_mechanic: 'The hook presents something beautiful, extraordinary, or almost impossible to believe. The escalation reveals the mechanism behind the wonder — each layer should deepen the awe, not diminish it. The climax shows the full scale or implications. The kicker connects the wonder to the viewer\'s own life.',
    script_instruction: 'Lead with the most awe-inspiring detail. Use sensory language — make the viewer SEE, FEEL, or HEAR the wonder. The explanation of HOW it works should INCREASE the awe, not reduce it to mundane mechanics. The brand\'s domain expertise shines through the depth of understanding — showing the viewer something beautiful that only an expert would know to look for.',
    pacing_note: 'Breathe. Longer pauses. Let the awe land. Do not rush the beautiful detail. The kicker makes the wonder personal — "this is happening inside you right now."',
    sentence_rhythm: 'breathing',
    failure_modes: [
      'Explaining away the wonder — the mechanism should be MORE amazing than the surface',
      'Being too abstract — ground the awe in specific, concrete details',
      'No personal connection — "cool fact" isn\'t enough, connect it to the viewer\'s experience',
      'Overusing superlatives — "the most amazing thing ever" means nothing. Show, don\'t label.',
    ],
    visual_approach: 'Wide establishing shots with scale contrasts — small human figure against vast landscape, single cell against the cosmos, one flame in a dark cathedral. Warm backlighting, golden hour, rim lighting that halos the subject. Slow push-ins that progressively reveal scale. Deep depth with foreground/midground/background all in play. Rich saturated palette — amber, teal, deep blue. Textures: natural materials, bioluminescence, crystalline surfaces, water reflections.',
    pairs_well_with_hat: ['green', 'yellow'],
    pairs_well_with_awareness: ['unaware', 'problem_aware'],
  },
};

/**
 * Get a driver by key, throw if unknown.
 */
export function getDriver(key) {
  const driver = EMOTIONAL_DRIVERS[key];
  if (!driver) throw new Error(`Unknown emotional driver: ${key}. Valid: ${Object.keys(EMOTIONAL_DRIVERS).join(', ')}`);
  return driver;
}

/**
 * Build a system-prompt section describing the chosen driver.
 * Used by all format adapters.
 */
export function buildDriverSection(driverKey) {
  const driver = getDriver(driverKey);
  return `═══ EMOTIONAL DRIVER: ${driver.name} ═══

${driver.description}

TENSION MECHANIC:
${driver.tension_mechanic}

SCRIPT INSTRUCTION:
${driver.script_instruction}

SENTENCE RHYTHM (match this cadence or the content feels templated):
${driver.pacing_note}

FAILURE MODES FOR THIS DRIVER:
${driver.failure_modes.map(f => `- ${f}`).join('\n')}

VISUAL APPROACH (apply to all visual prompts and image briefs):
${driver.visual_approach}
`;
}

export default { EMOTIONAL_DRIVERS, getDriver, buildDriverSection };
