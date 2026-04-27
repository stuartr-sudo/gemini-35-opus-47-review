/**
 * DeBono × Schwartz — Audience framing primitives for the Fichtean Writer.
 *
 * Two frameworks that compose, plus a third (Schwartz's Market Sophistication)
 * that governs HOW AGGRESSIVELY the claim in a hook must punch.
 *
 * ─── THEORETICAL FOUNDATIONS ──────────────────────────────────────────────
 *
 * EDWARD DE BONO — SIX THINKING HATS (1985)
 * Originally a meeting-facilitation methodology for "Parallel Thinking" —
 * everyone in a group wearing the same hat at the same time so the
 * conversation moves in one direction instead of devolving into adversarial
 * debate. White = information. Red = feeling/intuition (no justification
 * required). Black = critical caution. Yellow = optimism / benefits.
 * Green = creativity / lateral moves. Blue = process / meta-thinking.
 *
 * STITCH'S ADAPTATION: We use the hats not for meetings but as LENSES ON
 * AN AUDIENCE. Same audience, different hat, completely different content.
 * The meanings have been shifted to fit audience analysis:
 *   - White: situation facts about their world
 *   - Red: the feelings they have but haven't named
 *   - Black: the failures, scars, and objections they carry
 *   - Yellow: the life they aspire to
 *   - Green: the non-obvious reframes that change the problem
 *   - Blue: the decision process they navigate to say yes
 *
 * This is NOT orthodox de Bono. A reviewer familiar with the original
 * methodology will notice the shift. The adaptation is deliberate — we
 * kept the six-hat structure because it maps cleanly to six distinct
 * content angles; we dropped the meeting-context because our job is
 * writing to an absent audience, not facilitating a room.
 *
 * EUGENE M. SCHWARTZ — BREAKTHROUGH ADVERTISING (1966)
 * The definitive work on direct-response copywriting. Two frameworks from
 * this book shape the Fichtean Writer:
 *
 *   FRAMEWORK A — THE 5 STAGES OF AWARENESS (Chapter 3)
 *   WHERE the audience is on the journey, from "doesn't know the problem
 *   exists" to "knows your product solves it." Determines what you CAN say.
 *   Unaware buyers can't be pitched features. Most-aware buyers don't need
 *   the problem explained.
 *
 *   FRAMEWORK B — THE 5 STAGES OF MARKET SOPHISTICATION (Chapter 4)
 *   HOW JADED the market is about claims in this category. First-to-market
 *   can make a simple direct claim. A fifth-stage market has heard every
 *   claim and every mechanism — only a new dimension (identity, community,
 *   experience) will cut through. Orthogonal to awareness.
 *
 *   FRAMEWORK C — MASS DESIRE (Chapter 1-2)
 *   The copywriter does not CREATE desire. They CHANNEL existing desire.
 *   "The power, the force, the overwhelming urge to own that makes
 *   advertising work, comes from the market itself, and not from the copy."
 *   This is why Stitch's research engine pulls raw, verbatim audience
 *   evidence instead of having the writer imagine audience feelings.
 *
 * ─── HOW THE THREE FRAMEWORKS COMPOSE ─────────────────────────────────────
 *
 *   SCHWARTZ AWARENESS = WHERE they are (journey position)
 *   SCHWARTZ SOPHISTICATION = HOW JADED the market is (claim density)
 *   DE BONO HAT = WHICH LENS the writer uses on them
 *
 * A problem-aware audience (Schwartz) in a fifth-stage sophistication market
 * (Schwartz) viewed through the Red Hat (de Bono) tells the writer:
 *   "Voice their frustration in their own words (Red Hat). Don't explain
 *    the problem (Problem-Aware). Don't make a louder claim than your
 *    competitors (stage 5 sophistication) — bring a new dimension instead,
 *    like identity or community."
 *
 * The HAT_AWARENESS_MATRIX encodes hat × awareness compatibility. Market
 * sophistication modulates HOW the chosen pairing executes at the hook
 * level (see MARKET_SOPHISTICATION_STAGES and getSophisticationGuidance).
 *
 * ─── DESIGN DECISION: RAW AMMUNITION OVER SUMMARIES ───────────────────────
 * When the AudienceResearchEngine populates a brand's hat analysis, each
 * hat stores verbatim quotes, real numbers, real stories — NOT analyst
 * summaries. The writer is fed "$22,400 over eight months and got three
 * leads" (Reddit comment, verbatim) — not "businesses worry about wasted
 * ad spend." The difference is the difference between content that gets
 * scrolled past and content that stops someone. This is Schwartz's "mass
 * desire" principle operationalised: we give the writer the actual
 * language the market is already using, and the writer channels it.
 */

// ─── SCHWARTZ'S 5 AWARENESS STAGES ──────────────────────────────────────────

export const SCHWARTZ_AWARENESS_STAGES = {
  unaware: {
    key: 'unaware',
    name: 'Unaware',
    order: 1,
    description: 'Audience does not know they have the problem. They are living with symptoms they have normalised — or they do not yet feel the pain acutely enough to name it.',
    writer_instruction: 'Do NOT name the problem directly. Do NOT pitch anything. Your job is to make them FEEL the problem by describing a symptom they recognise as their own. The goal of the piece is a single thought in their head: "wait — that\'s me."',
    hook_approach: 'Start with an observed symptom or a scene from their life. Not a claim, not a statistic — an image or feeling they know without knowing why.',
    failure_mode: 'Teaching them what the problem is called. The moment you name the category, they file it as "not my problem" and move on.',
    example_shift: 'NOT "You might have an undiagnosed ad spend leak." BUT "You run another campaign. The leads don\'t come. You tell yourself it\'s seasonality."',
  },

  problem_aware: {
    key: 'problem_aware',
    name: 'Problem-Aware',
    order: 2,
    description: 'Audience knows the problem exists and affects them. They feel the pain. They have NOT yet considered that a solution category exists — or they do not know what to call it.',
    writer_instruction: 'Crystallise their existing frustration into a sentence they wish they had written themselves. Do NOT explain the problem to them (they already know it better than you). Do NOT jump to solutions. Make them feel finally understood.',
    hook_approach: 'Voice the exact frustration in their own language. The sharper and more specific the framing, the more shareable the content.',
    failure_mode: 'Explaining the problem they are already living. Condescension masquerading as education.',
    example_shift: 'NOT "Many businesses overspend on paid acquisition." BUT "You have spent three months watching the CAC number climb and nothing in the reports explains it."',
  },

  solution_aware: {
    key: 'solution_aware',
    name: 'Solution-Aware',
    order: 3,
    description: 'Audience knows solution categories exist and is actively evaluating approaches. They are comparing options at the conceptual level — not specific vendors yet.',
    writer_instruction: 'Differentiate your category. Surface the non-obvious trade-off between approaches. Show you understand the landscape they are navigating — the tools they have already tried, the advice they are tired of hearing.',
    hook_approach: 'Challenge a common piece of category advice they are probably following. Reframe the problem in a way that changes which solution wins.',
    failure_mode: 'Pitching your product inside category content. They are not ready yet — you will lose the trust.',
    example_shift: 'NOT "Our platform solves this." BUT "The three approaches every team tries in order — and the one they arrive at too late."',
  },

  product_aware: {
    key: 'product_aware',
    name: 'Product-Aware',
    order: 4,
    description: 'Audience knows about your product (or products like it) and is evaluating whether to buy. Price, features, trust, fit — they are stress-testing.',
    writer_instruction: 'Resolve objections. Demonstrate specific proof. Show the use case that mirrors their situation closely enough that they think "that is literally me." Aspirations and specificity land here more than any other stage.',
    hook_approach: 'Case-study fragment. Customer quote. A specific outcome number tied to a specific scenario.',
    failure_mode: 'Repeating features they have already read on your website. Generic testimonials with no texture.',
    example_shift: 'NOT "Our customers love us." BUT "Ellie runs a four-person fitness brand. Her CAC dropped 41% in six weeks. Here is what she changed."',
  },

  most_aware: {
    key: 'most_aware',
    name: 'Most-Aware',
    order: 5,
    description: 'Audience is convinced but has not yet acted. They need a reason to move NOW, not later. Friction, inertia, and competing priorities are the real enemies here.',
    writer_instruction: 'Reduce friction or create urgency — but NEVER fake urgency. Remove the last objection. Show the cost of one more week of waiting. Offer a specific, low-risk next step.',
    hook_approach: 'A specific offer, a specific deadline, a specific cost of inaction. Or a one-line removal of the friction keeping them stuck.',
    failure_mode: 'Classic marketing "limited time" pressure. Fake scarcity poisons the relationship they were about to buy into.',
    example_shift: 'NOT "Act now!" BUT "The audit takes 20 minutes. If we find nothing, you get the 20 minutes back."',
  },
};

// ─── DE BONO'S SIX THINKING HATS (refined for audience analysis) ────────────

export const DE_BONO_HATS = {
  white: {
    key: 'white',
    name: 'White Hat — Situation Facts',
    icon: '⚪',
    question: 'What is actually happening to them?',
    description: 'Market facts, data about their situation, objectively true regardless of whether the audience is aware of them. "Meta CPMs rose 20% year-over-year" is White Hat whether any given prospect knows it or not.',
    writer_instruction: 'Lead with a specific, verifiable data point about their world. Numbers, dates, rulings, industry shifts. The hook is the fact itself — cold, clean, no commentary. Let the implication land on the viewer instead of telling them what to feel about it.',
    raw_evidence_type: 'Industry data, regulatory changes, market statistics, sourced reports — with publication date and source.',
    failure_mode: 'Generic facts that could apply to any audience. Stating the obvious. Statistics without a specific stake for the viewer.',
    content_pattern: 'Cold opener with a number. Escalation stacks additional data. Kicker reframes what the data means for them personally.',
  },

  red: {
    key: 'red',
    name: 'Red Hat — Feeling',
    icon: '🔴',
    question: 'What do they feel?',
    description: 'Emotions, frustrations, the exact language they use when they talk about this with peers. Not the clean corporate framing — the raw sentence. "I am tired of watching my CAC climb while nobody can tell me why."',
    writer_instruction: 'Write in their voice, using their words. Short fragmented sentences that sound like a confession or a complaint. The viewer should recognise the feeling immediately — they might have never said it out loud, but they have thought it exactly that way. Raw quotes from forums and reviews are gold here.',
    raw_evidence_type: 'Verbatim quotes from Reddit, forum threads, reviews, support tickets, sales-call recordings. Tone-preserving — not paraphrased.',
    failure_mode: 'Corporate emotion-naming ("frustrated," "overwhelmed"). Sympathy voice from outside the audience looking in. Writing ABOUT the feeling instead of FROM it.',
    content_pattern: 'Hook is a feeling-in-their-words. Escalation stacks specific moments when the feeling hits. Kicker names the feeling for the first time in a way that validates it.',
  },

  black: {
    key: 'black',
    name: 'Black Hat — What Has Gone Wrong',
    icon: '⚫',
    question: 'What has gone wrong, or could go wrong?',
    description: 'Past failures, objections, risks, scars. NOT just fears — also the things that have already happened that they refuse to repeat. The HVAC owner who paid $22,400 for three leads is not afraid — he is scarred. Risk assessments from inside the wound.',
    writer_instruction: 'Use concrete failure stories with names, numbers, timelines. Past tense is often more powerful than hypothetical. A real outcome that happened to someone recognisable is worth ten warnings about what might happen.',
    raw_evidence_type: 'Case studies with dollar amounts, real complaints, documented failures, post-mortems, objection patterns from sales calls.',
    failure_mode: 'Hypothetical fear-mongering ("imagine if..."). Generic risk language that could apply to anyone. Creating anxiety without giving the viewer a way to feel agency.',
    content_pattern: 'Hook is a specific cost or consequence already paid. Escalation shows how the failure unfolded step by step. Kicker transforms the wound into awareness.',
  },

  yellow: {
    key: 'yellow',
    name: 'Yellow Hat — Aspiration',
    icon: '🟡',
    question: 'What do they hope for?',
    description: 'Desired outcomes, aspirations, the state they are actually trying to get to. Not the feature they want — the LIFE they want. A founder does not want better ad tooling; they want the feeling of a predictable month.',
    writer_instruction: 'Paint the destination, not the vehicle. Sensory details of the outcome. What does their desk look like when the problem is solved? What does their Monday feel like? The aspiration must be specific enough that the viewer can imagine living in it.',
    raw_evidence_type: 'Customer success stories with texture, quotes from people who "arrived," before/after descriptions that are sensory not abstract.',
    failure_mode: 'Generic positivity ("success," "freedom," "scale"). Abstract benefits disconnected from the viewer\'s specific life. Aspirations so big they feel fake.',
    content_pattern: 'Hook is a sensory fragment of the destination. Escalation shows the small daily shifts. Kicker places the viewer inside the destination without lecturing.',
  },

  green: {
    key: 'green',
    name: 'Green Hat — Non-Obvious Angle',
    icon: '🟢',
    question: 'What is the non-obvious angle?',
    description: 'Lateral insights, reframes, the contrarian take that changes how the problem looks. The thing everyone gets wrong. The counterintuitive move. The connection nobody has drawn between this problem and something adjacent.',
    writer_instruction: 'Start with a claim that contradicts the consensus in the audience\'s space. Back it with specific evidence. This is the most shareable hat because it gives the audience social currency — they forward it to feel informed. Green Hat content must be TRUE and DEFENSIBLE; a clever-sounding contrarian take that falls apart on inspection burns trust.',
    raw_evidence_type: 'Original analysis, overlooked data points, cross-industry parallels, expert takes that contradict mainstream advice.',
    failure_mode: 'Contrarian-for-contrarian-sake hot takes. Reframes that do not actually hold up to scrutiny. Being different instead of being right.',
    content_pattern: 'Hook is the contrarian claim stated flatly. Escalation is evidence stacking. Climax is the reframe that makes the whole problem look different. Kicker gives the viewer the new frame in one quotable line.',
  },

  blue: {
    key: 'blue',
    name: 'Blue Hat — Decision-Making',
    icon: '🔵',
    question: 'How do they make decisions?',
    description: 'Buying process, approval chain, triggers. Who signs off. What information they need before they can say yes. The budget cycle. The committee. The three questions their boss will ask them. The hidden stakeholder who can veto the deal silently.',
    writer_instruction: 'Map the decision process explicitly. What is the sequence of steps from "aware of the problem" to "signed contract"? Content at this level arms the audience to navigate their own internal politics. It says: "we understand your world isn\'t just about what YOU want — here is how to get the others on board."',
    raw_evidence_type: 'Buyer journey research, approval process documentation, common stakeholder objection patterns, win/loss analysis from sales.',
    failure_mode: 'Assuming the audience makes decisions alone when they do not. Skipping over stakeholder dynamics. Speaking only to the economic buyer when three others have veto power.',
    content_pattern: 'Hook names the decision-process friction. Escalation walks through stakeholder perspectives. Kicker gives the viewer a specific move that unblocks their path.',
  },
};

// ─── HAT × AWARENESS COMPATIBILITY MATRIX ───────────────────────────────────

/**
 * Weight 0-5 for each (hat, awareness) combination.
 *   5 = electric pairing, lead with this
 *   4 = strong signal
 *   3 = works, standard choice
 *   2 = workable with skill, usually not first choice
 *   1 = weak, avoid unless there is a specific reason
 *   0 = dead combination, refuse unless explicitly overridden
 *
 * Each cell has a rationale. The writer consults the rationale when
 * explaining its choice back to the caller.
 */
export const HAT_AWARENESS_MATRIX = {
  unaware: {
    white: { weight: 0, rationale: 'Facts do not land on people who do not know the problem is theirs. They file the data under "interesting but not about me" and scroll.' },
    red:   { weight: 5, rationale: 'Electric pairing. Describe the feeling before they have named it. The response is "wait — that is me" and the awareness stage advances in a single beat.' },
    black: { weight: 2, rationale: 'Risks can land if they are wrapped in a concrete story they can imagine themselves inside. Abstract risk does not work yet.' },
    yellow:{ weight: 1, rationale: 'Aspirations without problem-awareness are just marketing. They have no tension to pull them forward into the content.' },
    green: { weight: 3, rationale: 'A non-obvious frame can bypass the "not my problem" filter by making the audience curious about an adjacent idea.' },
    blue:  { weight: 0, rationale: 'No decision process matters if they do not know they need to decide anything.' },
  },
  problem_aware: {
    white: { weight: 3, rationale: 'Specific data validates what they already feel. Works well when paired with a verbatim quote.' },
    red:   { weight: 5, rationale: 'Peak pairing for shareable hooks. Voice their frustration in their words and they forward it to every peer.' },
    black: { weight: 5, rationale: 'Scarred-buyer content lands hardest here. They recognise the failure story and it raises the stakes on their own situation.' },
    yellow:{ weight: 2, rationale: 'Aspiration is premature — they are still living in the problem. Show glimmers, not destinations.' },
    green: { weight: 4, rationale: 'Reframing the problem they already feel changes which solution category wins. Strong for thought-leadership.' },
    blue:  { weight: 1, rationale: 'They are not shopping for a solution yet — decision-process content is too early.' },
  },
  solution_aware: {
    white: { weight: 4, rationale: 'Market-level data helps them evaluate approaches. Industry shifts, category-level trends.' },
    red:   { weight: 3, rationale: 'The feeling is becoming fatigue from tool-hopping. Name that fatigue and you earn trust.' },
    black: { weight: 4, rationale: 'Failure stories of specific approaches help them rule out categories. Case-based differentiation.' },
    yellow:{ weight: 4, rationale: 'They want to picture the destination. Specific outcome stories land well.' },
    green: { weight: 5, rationale: 'Peak pairing for category education. Contrarian takes on standard approaches move them toward your frame.' },
    blue:  { weight: 3, rationale: 'Starting to matter — they are building the internal case. Give them the framing for that conversation.' },
  },
  product_aware: {
    white: { weight: 2, rationale: 'Market data has diminishing returns here. They are comparing products, not categories.' },
    red:   { weight: 2, rationale: 'Emotion is de-prioritised once they are stress-testing features. Still useful as a flavour, not a lead.' },
    black: { weight: 3, rationale: 'Objection-resolution content works if it addresses specific concerns about your product.' },
    yellow:{ weight: 5, rationale: 'Peak pairing. Customer success stories with texture close deals here. Their situation mirrored back at them.' },
    green: { weight: 4, rationale: 'Non-obvious reasons your product wins the comparison. Reframes that make competitors irrelevant.' },
    blue:  { weight: 5, rationale: 'Peak pairing. Arm them to sell the decision internally. Stakeholder talking points, approval hacks.' },
  },
  most_aware: {
    white: { weight: 1, rationale: 'More data at this stage is noise. They already believe.' },
    red:   { weight: 1, rationale: 'Emotional content is not the friction anymore. The friction is inertia.' },
    black: { weight: 2, rationale: 'Cost-of-inaction framing can unstick them — if it is grounded, not pressure-y.' },
    yellow:{ weight: 4, rationale: 'One more vivid picture of the outcome, or a testimonial from someone exactly like them.' },
    green: { weight: 3, rationale: 'A reframe of the waiting itself ("the real risk is another quarter like this one").' },
    blue:  { weight: 5, rationale: 'Peak pairing. Remove the specific procedural friction stopping them. "The audit takes 20 minutes" is Blue Hat.' },
  },
};

// ─── SCHWARTZ'S 5 STAGES OF MARKET SOPHISTICATION ────────────────────────────

/**
 * Market Sophistication governs HOW AGGRESSIVELY a claim must punch to cut
 * through. It is ORTHOGONAL to awareness — a problem-aware audience can be
 * in a stage-1 market (first mover, simple claim works) or a stage-5 market
 * (hyper-jaded, must bring new dimension).
 *
 * Source: Eugene M. Schwartz, "Breakthrough Advertising" (1966), Chapter 4.
 * Adapted here for content writing, not just headline construction.
 *
 * RULE OF THUMB for the writer:
 *   - In a low-sophistication market, state the claim plainly. Embellishment
 *     is wasted effort — the market has not yet heard any claim.
 *   - In a high-sophistication market, escalate: add mechanism, add proof,
 *     add specificity, or — best of all — reframe the category.
 *   - At stage 5, the claim itself is commoditised. The only move left is
 *     to bring something the category has never had: an identity, a
 *     community, a distinct voice, a new dimension of value.
 */
export const MARKET_SOPHISTICATION_STAGES = {
  stage_1: {
    key: 'stage_1',
    name: 'Stage 1 — First to Market',
    description: 'No one has made this kind of claim in this category before. The market has no antibodies. Direct, plain claims work because the reader has nothing to compare them against.',
    hook_approach: 'State the claim directly. "This does X." No mechanism needed — the claim IS the novelty.',
    writer_instruction: 'Resist the urge to embellish. The audience has not heard any claim in this space — adding specificity or proof now is wasted. Save it for later stages of the market.',
    example_hook: '"This pill helps you lose weight."',
    failure_mode: 'Over-writing. A first-mover claim buried in embellishment signals "this is a follower, not a leader."',
  },
  stage_2: {
    key: 'stage_2',
    name: 'Stage 2 — Competitors Arrive',
    description: 'Other brands are making the same claim. The reader has heard it a few times. Going louder or bigger is the classic (and often effective) move.',
    hook_approach: 'Amplify the claim. "This does X, twice as fast." "X, and here is how much." Numbers and comparison statements enter.',
    writer_instruction: 'Add scale, speed, or specificity to the basic claim. Do not yet explain the mechanism — that comes later.',
    example_hook: '"Lose 30 pounds in 30 days."',
    failure_mode: 'Raising the claim past believability. A bigger number that no one trusts collapses the claim entirely.',
  },
  stage_3: {
    key: 'stage_3',
    name: 'Stage 3 — Claims Escalate, Audience Skeptical',
    description: 'The market has heard too many claims. The audience no longer trusts bigger numbers. They want to know HOW.',
    hook_approach: 'Lead with mechanism. "This does X because of [specific mechanism]." The mechanism is the new differentiator.',
    writer_instruction: 'Introduce the mechanism — the specific reason the claim works. This is where proof, specificity, and named processes enter the hook. Not "lose 30 pounds" but "lose 30 pounds by disrupting the glucose-insulin cycle."',
    example_hook: '"Lose 30 pounds by disrupting the glucose-insulin cycle."',
    failure_mode: 'Mechanism as filler. A vague mechanism ("unique formula") is often worse than no mechanism — it signals evasion.',
  },
  stage_4: {
    key: 'stage_4',
    name: 'Stage 4 — Mechanism Wars',
    description: 'The market has heard the mechanism. Competitors are now also claiming mechanisms. The reader asks: "whose mechanism is actually different?"',
    hook_approach: 'Differentiate the mechanism or show a BETTER/SIMPLER mechanism. Proof points, clinical studies, specific techniques named.',
    writer_instruction: 'Your mechanism must clearly beat the competing mechanisms. Add evidence, specificity, and comparative framing. Name why this mechanism is better — simpler, faster, more elegant, backed by different proof.',
    example_hook: '"The only glucose-insulin intervention that works without medication — because it uses [specific technique]."',
    failure_mode: 'Mechanism-stacking. Adding complexity to look impressive instead of actually differentiating. The audience tunes out.',
  },
  stage_5: {
    key: 'stage_5',
    name: 'Stage 5 — Jaded (Identity / New Dimension)',
    description: 'The market has seen every claim and every mechanism. Claims themselves are now commoditised. The reader will not respond to another claim — only to something that operates on a DIFFERENT axis. Identity. Community. Experience. Voice. Category reframe.',
    hook_approach: 'Bring a new dimension — identity, experience, community, or a total reframe of the category. The Fichtean Curve excels at stage 5 because it uses NARRATIVE, not claims.',
    writer_instruction: 'Do not make a claim. Tell a story, offer an identity, or reframe the category. A claim at stage 5 will be ignored regardless of its truth. The viewer is not shopping for better products — they are shopping for who they want to be and who they want to be among.',
    example_hook: '"This is what a founder who refuses to raise looks like in month 18."',
    failure_mode: 'Reflexively making another claim. The jaded market has inoculated against claims — any new one dies on arrival.',
  },
};

/**
 * Produce the writer-facing guidance for a given market sophistication stage.
 * Optional — only injected when the caller knows the category\'s sophistication
 * (e.g. from brand profile, competitive research, or explicit override).
 */
export function getSophisticationGuidance(stageKey) {
  const stage = MARKET_SOPHISTICATION_STAGES[stageKey];
  if (!stage) throw new Error(`Unknown market sophistication stage: ${stageKey}. Valid: ${Object.keys(MARKET_SOPHISTICATION_STAGES).join(', ')}`);
  return stage;
}

/**
 * Build the market sophistication section of a system prompt. Optional
 * companion to buildAudienceFramingSection — injected when known.
 */
export function buildMarketSophisticationSection(stageKey) {
  if (!stageKey) return '';
  const stage = MARKET_SOPHISTICATION_STAGES[stageKey];
  if (!stage) return '';
  return `\n═══ MARKET SOPHISTICATION (Schwartz, Stage ${stage.key.split('_')[1]}/5) ═══

${stage.name}
${stage.description}

HOOK APPROACH FOR THIS STAGE:
${stage.hook_approach}

WRITER INSTRUCTION:
${stage.writer_instruction}

EXAMPLE HOOK AT THIS STAGE:
${stage.example_hook}

FAILURE MODE TO AVOID:
${stage.failure_mode}
`;
}

// ─── LOOKUP HELPERS ──────────────────────────────────────────────────────────

/**
 * Get the compatibility weight and rationale for a (hat, awareness) pair.
 */
export function getHatAwarenessCompatibility(hatKey, awarenessKey) {
  const stage = HAT_AWARENESS_MATRIX[awarenessKey];
  if (!stage) throw new Error(`Unknown awareness stage: ${awarenessKey}`);
  const cell = stage[hatKey];
  if (!cell) throw new Error(`Unknown hat: ${hatKey}`);
  return cell;
}

/**
 * Suggest the best hat for a given awareness stage.
 * Returns an array of { hatKey, weight, rationale } sorted high-to-low.
 */
export function suggestHatsForAwareness(awarenessKey) {
  const stage = HAT_AWARENESS_MATRIX[awarenessKey];
  if (!stage) throw new Error(`Unknown awareness stage: ${awarenessKey}`);
  return Object.entries(stage)
    .map(([hatKey, cell]) => ({ hatKey, ...cell }))
    .sort((a, b) => b.weight - a.weight);
}

/**
 * Validate a caller's requested (hat, awareness) pair.
 * Returns { ok: boolean, weight, rationale, alternatives?: [...] }
 * If weight < 2, ok=false and alternatives are suggested.
 */
export function validateHatAwarenessPairing(hatKey, awarenessKey, { allowLowSignal = false } = {}) {
  const { weight, rationale } = getHatAwarenessCompatibility(hatKey, awarenessKey);
  if (weight >= 2 || allowLowSignal) {
    return { ok: true, weight, rationale };
  }
  const alternatives = suggestHatsForAwareness(awarenessKey)
    .filter(alt => alt.weight >= 4)
    .slice(0, 3);
  return {
    ok: false,
    weight,
    rationale,
    alternatives,
    refusal_message: `${hatKey.toUpperCase()} HAT × ${awarenessKey.toUpperCase()} is a low-signal pairing (weight ${weight}/5). ${rationale} Consider: ${alternatives.map(a => `${a.hatKey} (weight ${a.weight})`).join(', ')}.`,
  };
}

/**
 * Build a section of system prompt describing the audience framing
 * for the writer. Injected after the niche/brand context.
 */
export function buildAudienceFramingSection({
  awarenessKey,
  hatKey,
  hatEvidence = null, // { insights: [...], raw_evidence: [{ quote, source_url, source_type, verbatim, context }, ...] }
  brandDomain = null,
  sophisticationKey = null, // optional Schwartz market sophistication stage
}) {
  if (!awarenessKey && !hatKey) return '';

  const stage = SCHWARTZ_AWARENESS_STAGES[awarenessKey];
  const hat = DE_BONO_HATS[hatKey];
  const { weight, rationale } = hatKey && awarenessKey
    ? getHatAwarenessCompatibility(hatKey, awarenessKey)
    : { weight: null, rationale: null };

  let out = `\n═══ AUDIENCE FRAMING (DeBono × Schwartz) ═══\n\n`;

  if (stage) {
    out += `AWARENESS STAGE: ${stage.name} (${stage.order}/5)\n`;
    out += `${stage.description}\n\n`;
    out += `WRITER INSTRUCTION FOR THIS STAGE:\n${stage.writer_instruction}\n\n`;
    out += `HOOK APPROACH: ${stage.hook_approach}\n`;
    out += `FAILURE MODE TO AVOID: ${stage.failure_mode}\n\n`;
  }

  if (hat) {
    out += `LENS: ${hat.name}\n`;
    out += `The question this lens asks: ${hat.question}\n`;
    out += `${hat.description}\n\n`;
    out += `WRITER INSTRUCTION FOR THIS LENS:\n${hat.writer_instruction}\n\n`;
    out += `CONTENT PATTERN: ${hat.content_pattern}\n`;
    out += `FAILURE MODE TO AVOID: ${hat.failure_mode}\n\n`;
  }

  if (weight !== null) {
    out += `COMPATIBILITY NOTE: This pairing has a signal weight of ${weight}/5. ${rationale}\n\n`;
  }

  if (hatEvidence?.raw_evidence?.length) {
    out += `═══ RAW AMMUNITION — USE VERBATIM ═══\n`;
    out += `The following are real quotes, numbers, and stories pulled from audience research for ${brandDomain || 'this audience'}. These are NOT summaries. They are the actual words people used. Weave specific quotes and numbers directly into your script — do NOT paraphrase them into corporate language. The specificity is what stops the scroll.\n\n`;
    for (const ev of hatEvidence.raw_evidence) {
      const quote = ev.verbatim ? `"${ev.quote}"` : ev.quote;
      out += `- ${quote}`;
      if (ev.source_type) out += ` [${ev.source_type}]`;
      if (ev.context) out += ` — ${ev.context}`;
      out += `\n`;
    }
    out += `\n`;
  }

  if (hatEvidence?.insights?.length) {
    out += `SYNTHESISED INSIGHTS (use as orientation, not as content):\n`;
    for (const insight of hatEvidence.insights) {
      out += `- ${insight}\n`;
    }
    out += `\n`;
  }

  if (sophisticationKey) {
    out += buildMarketSophisticationSection(sophisticationKey);
  }

  return out;
}

/**
 * Build the Schwartz AWARENESS stage section (one stage's full instruction).
 * Called by systemPrompt.js Block 12 for each of the 5 awareness stages so
 * Opus has the writer_instruction / hook_approach / failure_mode / example
 * for every stage in the cached prefix.
 *
 * (Distinct from buildMarketSophisticationSection above, which renders the
 * Schwartz MARKET SOPHISTICATION framework — different keys, different data.)
 */
export function buildAwarenessStageSection(awarenessKey) {
  if (!awarenessKey) return '';
  const stage = SCHWARTZ_AWARENESS_STAGES[awarenessKey];
  if (!stage) return '';
  return `── Stage ${stage.order}/5 — ${stage.name} (key: \`${stage.key}\`) ──
${stage.description}

WRITER INSTRUCTION FOR THIS STAGE:
${stage.writer_instruction}

HOOK APPROACH:
${stage.hook_approach}

FAILURE MODE TO AVOID:
${stage.failure_mode}

EXAMPLE SHIFT:
${stage.example_shift}`;
}

/**
 * Build the full 30-cell HAT × AWARENESS compatibility matrix as a table the
 * Writer can read directly when picking + applying a pairing. Replaces the
 * earlier 5-line prose summary that lost ~80% of the rationale strings.
 *
 * Each cell shows weight (0-5) and the bespoke rationale string from
 * HAT_AWARENESS_MATRIX. Renders compactly so it fits in the cached prefix.
 */
export function buildHatAwarenessMatrixSection() {
  const hats = ['white', 'red', 'black', 'yellow', 'green', 'blue'];
  const stages = ['unaware', 'problem_aware', 'solution_aware', 'product_aware', 'most_aware'];
  const out = ['── HAT × AWARENESS COMPATIBILITY MATRIX (30 cells, weight 0-5) ──', ''];
  out.push('Weight 5 = peak pairing. Weight 0 = avoid. Use this to confirm or refine a chosen recommended_pairings selection — the synthesis already weighed against the brand\'s evidence; this matrix is the GENERAL theory.');
  out.push('');
  for (const stage of stages) {
    const stageInfo = SCHWARTZ_AWARENESS_STAGES[stage];
    out.push(`╞═══ ${stageInfo.name.toUpperCase()} (stage ${stageInfo.order}/5) ═══`);
    for (const hat of hats) {
      const cell = HAT_AWARENESS_MATRIX[stage]?.[hat];
      if (!cell) continue;
      const hatInfo = DE_BONO_HATS[hat];
      out.push(`  ${hat.padEnd(7)} × ${stage.padEnd(15)} = ${cell.weight}/5 — ${hatInfo.name}`);
      out.push(`            ${cell.rationale}`);
    }
    out.push('');
  }
  return out.join('\n');
}

// ─── DEFAULT EXPORTS ─────────────────────────────────────────────────────────

export default {
  SCHWARTZ_AWARENESS_STAGES,
  DE_BONO_HATS,
  HAT_AWARENESS_MATRIX,
  MARKET_SOPHISTICATION_STAGES,
  getHatAwarenessCompatibility,
  suggestHatsForAwareness,
  validateHatAwarenessPairing,
  getSophisticationGuidance,
  buildAudienceFramingSection,
  buildMarketSophisticationSection,
  buildAwarenessStageSection,
  buildHatAwarenessMatrixSection,
};
