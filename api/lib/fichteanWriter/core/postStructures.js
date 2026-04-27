/**
 * Post Structures — The 6 Fichtean-compressed structures used across
 * LinkedIn / Social / Carousel posts and adaptable to Ad copy.
 *
 * Previously duplicated between linkedinProductionEngine.js and
 * socialProductionEngine.js. Single source of truth here.
 *
 * Each structure compresses the Fichtean Curve into a pattern
 * appropriate for short-form written content where the reader
 * scrolls in a feed and decides within 2 seconds whether to stop.
 */

export const POST_STRUCTURES = {
  paradox: {
    key: 'paradox',
    name: 'The Paradox',
    one_liner: 'Two things that shouldn\'t both be true, but are.',
    pattern: [
      'HOOK: State both truths side by side. Raw, no explanation.',
      'CONTEXT: Deepen the tension — why these two facts feel impossible together.',
      'ESCALATION: Reveal the mechanism that makes the paradox real.',
      'PAYOFF: The reframe that resolves the tension without killing it.',
      'CLOSE: A one-line identity-shaped choice.',
    ],
    works_best_for: ['curiosity', 'injustice', 'wonder'],
    example_hook: 'You got a raise this year. And you\'re making less money.',
    failure_mode: 'Either truth sounds fake. If the viewer thinks "that can\'t be real" instead of "how can both be true?" — rewrite both lines.',
  },

  evidence_stack: {
    key: 'evidence_stack',
    name: 'Evidence Stack',
    one_liner: 'Three specific facts that make the conclusion inevitable.',
    pattern: [
      'HOOK: A claim that sounds provocative or counterintuitive.',
      'FACT 1: The first piece of evidence, with a specific number or source.',
      'FACT 2: The second piece of evidence that shifts interpretation.',
      'FACT 3: The third piece that closes the case.',
      'CLOSE: Name the pattern in one line.',
    ],
    works_best_for: ['injustice', 'fear', 'curiosity'],
    example_hook: 'Three things every Amazon seller agreement does that nobody reads.',
    failure_mode: 'Weak or generic facts. If any fact could be from any other industry, cut it. Every fact must be specific to the audience\'s world.',
  },

  story_pivot: {
    key: 'story_pivot',
    name: 'Story Pivot',
    one_liner: 'A specific moment, then the pivot that changed everything.',
    pattern: [
      'HOOK: A single sensory moment from a real situation.',
      'SETUP: One sentence of context — who, where, what was at stake.',
      'PIVOT: The moment it flipped. One sentence. No padding.',
      'OUTCOME: The consequence, in specifics not abstractions.',
      'CLOSE: The lesson as a mirror for the reader.',
    ],
    works_best_for: ['fear', 'identity', 'wonder'],
    example_hook: '2019. A kitchen table, a laptop, and a wholesale deal from Guangzhou.',
    failure_mode: 'Generic narrator voice. If the story could be told about anyone, it isn\'t grounded enough. Name details that the specific audience will recognise.',
  },

  myth_killer: {
    key: 'myth_killer',
    name: 'Myth Killer',
    one_liner: 'The thing everyone in your space believes — that is wrong.',
    pattern: [
      'HOOK: State the myth as if quoting popular opinion.',
      'WEDGE: The specific counter-evidence that breaks the myth.',
      'EXPLANATION: Why the myth persists — what\'s in it for whoever spreads it.',
      'TRUTH: The actual answer, backed by evidence.',
      'CLOSE: The one-line reframe that stays with the reader.',
    ],
    works_best_for: ['injustice', 'curiosity', 'identity'],
    example_hook: 'Everyone says low CPMs are the goal.',
    failure_mode: 'The "myth" is a strawman. If no one actually believes the thing you\'re killing, you\'re just rehearsing obvious points. Pick a real belief your audience holds.',
  },

  framework: {
    key: 'framework',
    name: 'Framework',
    one_liner: 'A named pattern or system the reader can apply.',
    pattern: [
      'HOOK: Name the framework in one line.',
      'STAGE 1: The first step, with a tell — how the reader knows they\'re here.',
      'STAGE 2: The second step, with the specific transition.',
      'STAGE 3: The third step, with the payoff.',
      'CLOSE: Where the reader is right now in the framework — and what to do next.',
    ],
    works_best_for: ['identity', 'curiosity'],
    example_hook: 'Most founders are stuck in Stage 2. They don\'t know it.',
    failure_mode: 'Generic frameworks. "3 Steps to Success" is noise. A framework earns attention by naming stages specific to the audience\'s world.',
  },

  quiet_confession: {
    key: 'quiet_confession',
    name: 'Quiet Confession',
    one_liner: 'An admission the reader has felt but never said out loud.',
    pattern: [
      'HOOK: A raw, personal-sounding confession in the first person.',
      'CONTEXT: The situation that produced the feeling.',
      'UNIVERSALISATION: "This is not just me" — the pattern revealed.',
      'INSIGHT: What the confession means for the reader.',
      'CLOSE: One line that validates the reader\'s own unspoken version.',
    ],
    works_best_for: ['identity', 'fear', 'injustice'],
    example_hook: 'I stopped reviewing our CAC report. I already knew what it said.',
    failure_mode: 'Manufactured vulnerability that reads performative. If the confession sounds crafted for engagement rather than real, it backfires. The sharper rule: write what your audience has thought but never typed.',
  },

  // ─── Added 2026-04-19 (writer quality overhaul) ──────────────────────────
  // Autopsy / How-To / Deep-Dive expand the structure catalog beyond the
  // original 6. Autopsy is the structural cousin of the Autopsy FORMAT
  // (competitor ad teardown) — here it can be applied to Posts, Carousels,
  // Thumbnails, etc., without requiring a competitor-video input pipeline.

  autopsy: {
    key: 'autopsy',
    name: 'Autopsy',
    one_liner: 'Take something that failed — or succeeded — and cut it open on the table.',
    pattern: [
      'HOOK: Name the thing by its result. One line. No hedge. "This ad spent $400k and converted nothing."',
      'SETUP: The single most visible surface detail. What the audience saw.',
      'INCISION 1: The first mechanism that failed or worked. Specific, not vague.',
      'INCISION 2: The second mechanism. Reveals a pattern, not an isolated flaw.',
      'DIAGNOSIS: The root cause, stated as a principle the reader can apply.',
      'CLOSE: The mirror — where is the reader doing the same thing right now?',
    ],
    works_best_for: ['injustice', 'curiosity', 'fear'],
    example_hook: 'This was the most-liked LinkedIn post of the quarter. It drove zero leads.',
    failure_mode: 'Autopsy without evidence is just opinion. Every incision must cite a specific mechanism — not "the copy was weak" but "the hook pointed inward (\'we built\'), not outward (\'you can\')". If you\'re using adjectives instead of mechanisms, you haven\'t cut deep enough.',
  },

  how_to_breakdown: {
    key: 'how_to_breakdown',
    name: 'How-To Breakdown',
    one_liner: 'A process the reader can do — with the non-obvious step that actually matters.',
    pattern: [
      'HOOK: Name the outcome + the specific threshold. Not "write better hooks" but "write hooks that hold viewers past second 3".',
      'CONTEXT: Why the generic advice fails. One sentence that reframes the problem.',
      'STEP 1: The first move. With a TELL — how the reader knows they did it right.',
      'STEP 2: The second move. With the transition from step 1.',
      'STEP 3 (THE NON-OBVIOUS ONE): The step nobody names. Weight this — it\'s the payoff of the piece.',
      'STEP 4 (optional): The consolidation that locks the pattern in.',
      'CLOSE: Which step the reader almost certainly skipped. Named.',
    ],
    works_best_for: ['identity', 'curiosity', 'injustice'],
    example_hook: 'How to write a cold email that gets a reply from a CEO (not a gatekeeper).',
    failure_mode: 'Steps that sound interchangeable. If Step 2 could swap places with Step 3, the sequence doesn\'t carry information. Each step must be the thing that unlocks the next. Also: if Step 3 is "follow up" or "iterate", it\'s filler, not a step.',
  },

  deep_dive: {
    key: 'deep_dive',
    name: 'Deep Dive',
    one_liner: 'Start with the surface, then descend one layer at a time until the reader sees the system behind it.',
    pattern: [
      'HOOK: The visible surface. What everyone sees.',
      'LAYER 1: The first thing beneath the surface. Adds one new variable.',
      'LAYER 2: The second layer. Connects variables. Shows the first pattern.',
      'LAYER 3: The system. Why all the surface phenomena are actually one thing.',
      'CLOSE: The reframe that makes the surface look different next time the reader sees it.',
    ],
    works_best_for: ['curiosity', 'wonder', 'identity'],
    example_hook: 'TikTok\'s algorithm doesn\'t care about your follower count.',
    failure_mode: 'Descending without adding information. Every layer must introduce a variable the previous layer didn\'t name. If Layer 2 is "and also there\'s more of this" — cut it. Readers descend for revelation, not repetition.',
  },
};

/**
 * Get a post structure by key.
 */
export function getPostStructure(key) {
  const s = POST_STRUCTURES[key];
  if (!s) throw new Error(`Unknown post structure: ${key}. Valid: ${Object.keys(POST_STRUCTURES).join(', ')}`);
  return s;
}

/**
 * Suggest the best structures for a given emotional driver.
 */
export function suggestStructuresForDriver(driverKey) {
  return Object.values(POST_STRUCTURES)
    .filter(s => s.works_best_for.includes(driverKey))
    .map(s => s.key);
}

/**
 * Build a system-prompt section explaining the chosen post structure.
 */
export function buildPostStructureSection(structureKey) {
  const s = getPostStructure(structureKey);
  return `═══ POST STRUCTURE: ${s.name} ═══

${s.one_liner}

PATTERN:
${s.pattern.map((p, i) => `${i + 1}. ${p}`).join('\n')}

EXAMPLE HOOK: "${s.example_hook}"

FAILURE MODE TO AVOID: ${s.failure_mode}`;
}

export default { POST_STRUCTURES, getPostStructure, suggestStructuresForDriver, buildPostStructureSection };
