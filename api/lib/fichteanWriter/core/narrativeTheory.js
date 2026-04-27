/**
 * Narrative Theory — The engines beneath the Fichtean Writer.
 *
 * This module teaches the writer WHY the rules work. Every format in Stitch
 * rests on three classes of theory, all of which compose:
 *
 *   1. PULL MECHANISMS — what keeps the reader on the line.
 *        - Information Gap   (Loewenstein 1994)   — sentence / hook level
 *        - Open Loop         (Zeigarnik 1927)     — whole-piece level
 *        - The Gap           (Bem 1972 + Zeigarnik) — brand-content level
 *
 *   2. ARC THEORY — how the piece is shaped so the tension keeps escalating.
 *        - Fichtean Curve    (Gardner, via Fichte) — rising wave, in media res
 *        - Freytag's Pyramid (1863)                — 5-part reference shape
 *        - Mini-Arc          (Swain, Scene & Sequel) — every unit has its own arc
 *
 *   3. HOOK TECHNIQUES — the five moves that open a loop in the first line.
 *        - Paradox, Contradiction, Information Gap, Specificity Signal, Confession
 *
 * The system-prompt builders at the bottom extract an ACTIONABLE subset for the
 * LLM. The full theoretical content here is a reference for developers,
 * reviewers, and for when a format adapter wants to go deeper.
 */

// ─── PULL MECHANISMS ─────────────────────────────────────────────────────────

/**
 * Three nested scales at which reader pull operates.
 *
 * An Information Gap lasts seconds. An Open Loop lasts the whole piece. The
 * Gap lasts beyond the piece itself — the viewer carries the unclosed tension
 * with them and closes it by looking at who published the work.
 *
 * A single great Short uses all three simultaneously:
 *   - The FIRST LINE opens an information gap.
 *   - The WHOLE SCRIPT is an open loop that the kicker reframes.
 *   - The BRAND ITSELF is a gap the viewer closes by noticing the channel.
 */
export const PULL_MECHANISMS = {
  information_gap: {
    key: 'information_gap',
    name: 'The Information Gap',
    origin: 'George Loewenstein, "The Psychology of Curiosity: A Review and Reinterpretation" (Psychological Bulletin, 1994).',
    scale: 'Sentence / hook level. Operates in seconds.',
    thesis: 'Curiosity is not pleasure-seeking — it is an AVERSIVE state. The brain treats a small, specific piece of missing information the way the body treats an itch: a nagging deprivation that demands resolution. The reader keeps reading to close the gap, not because they are enjoying themselves.',
    mechanism: 'A gap only exists when the reader already has some knowledge adjacent to the topic. Zero knowledge = no gap, just confusion. Complete knowledge = no gap, just boredom. The writer\'s job is to place the reader at the EDGE of their existing knowledge and then point to a specific piece just out of reach.',
    the_five_triggers: [
      {
        name: 'Question without answer',
        example: '"Why are fingerprints unique — even for identical twins?"',
      },
      {
        name: 'Unresolved sequence',
        example: '"Three things went wrong that year. Here are the first two."',
      },
      {
        name: 'Violated expectation',
        example: '"The safest investment on the planet lost $2.1 trillion last year."',
      },
      {
        name: 'Access to information others have',
        example: '"Every senior PM knows this one question that junior PMs never think to ask."',
      },
      {
        name: 'Forgotten knowledge',
        example: '"You used to know this in school. Most people have forgotten. Here it is again."',
      },
    ],
    writer_rules: [
      'The gap must be SPECIFIC — "the weird thing that happened" is vague and dies. "The single sentence in the 300-page seller agreement that makes you liable" is specific and pulls.',
      'The gap must be ADJACENT to something the reader already knows. Gaps far from existing knowledge produce confusion, not curiosity.',
      'A gap opened in the hook must be CLOSED before the piece ends — or explicitly converted into The Gap (brand content). Opened gaps that stay open feel like bait.',
      'One gap per hook. Stacking multiple gaps in the first sentence overwhelms — the reader picks none of them and scrolls.',
    ],
    failure_modes: [
      'Generic curiosity bait ("You won\'t believe what happened next") — the gap is not specific enough to hook anyone particular.',
      'Rhetorical questions with obvious answers — no real gap, just a pretence of one.',
      'Teaser-and-switch — opening a gap about X, then delivering content about Y. Burns trust permanently.',
    ],
  },

  open_loop: {
    key: 'open_loop',
    name: 'The Open Loop',
    origin: 'Bluma Zeigarnik (1927): incomplete tasks occupy mental attention more than completed ones. Extended by Loewenstein and widely used in serial storytelling, direct-response copy, and modern short-form video.',
    scale: 'Whole-piece level. Operates across the duration of the piece.',
    thesis: 'The brain allocates attention to unfinished tasks until they are closed. A story that opens a question and ESCALATES the tension toward its resolution hijacks that attention continuously. The Zeigarnik Effect is why a waiter remembers unpaid orders but forgets them the instant the bill is settled — and why a viewer who has left your hook open cannot scroll.',
    mechanism: 'The Information Gap opens the loop. The middle of the piece DEEPENS the loop (does not just restate it — each beat must widen the tension). The end CLOSES the loop with a reframe, not a summary. If the ending merely confirms what the hook promised, the piece feels flat. The close must make the reader see the hook differently in retrospect.',
    structure: {
      open: 'A contradiction, paradox, or information gap in the first line. This IS the opening of the loop — not a preamble to one.',
      deepen: 'Each subsequent beat makes the tension bigger, not just more detailed. A beat that only adds texture without raising stakes is filler.',
      close: 'The final line reframes what the hook promised. The reader\'s understanding of the hook SHIFTS in the last beat. If the close is "and that\'s how it happened" — the loop has been shut, not closed.',
    },
    composition: 'In ads — the ad as a SYSTEM tells the story: primary text opens the loop, image deepens it, headline closes with the reframe. Elements never written in isolation. In Shorts — the hook opens the loop, the escalation beats deepen it, the kicker closes it with a single quotable line. In LinkedIn posts — the first 210 characters (before "see more") must open a loop strong enough to earn the click.',
    writer_rules: [
      'Every piece has exactly ONE dominant open loop. Secondary loops are permitted only if they nest inside the dominant one and close before it does.',
      'If you cannot state the dominant loop in a single sentence, it is not clear enough to execute. Write the sentence first, then the piece.',
      'The close must REFRAME the hook, not merely resolve it. "She looked in the box and found the key" is a shut loop. "She looked in the box and realised the key was never what was missing" is a closed loop.',
      'The length of the piece is determined by how long the loop can reasonably stay open. A 60-second open loop stretched to 90 seconds goes slack. A 180-second loop compressed to 60 seconds feels truncated. Right-size the tension to the format.',
    ],
    failure_modes: [
      'Loop-and-list — opening with tension then delivering a listicle. The tension dissipates at the first bullet point.',
      'Flat resolution — the close answers the hook question literally instead of reframing it. Technically complete, emotionally empty.',
      'Multi-loop churn — opening three different loops in the first twenty seconds. The reader cannot hold them all; they choose none.',
      'Premature resolution — closing the loop in the middle of the piece. Everything after that point is perceived as filler, even if the content is strong.',
    ],
  },

  the_gap: {
    key: 'the_gap',
    name: 'The Gap',
    origin: 'Composite mechanism specific to Stitch brand content. Combines Zeigarnik (open loop persistence), Loewenstein (curiosity discomfort), and Bem\'s Self-Perception Theory (1972): people infer their attitudes from observing their own behaviour and its context. When the viewer closes a loop themselves by inferring from context, they OWN the conclusion — and the association sticks far harder than any told conclusion.',
    scale: 'Brand-viewer relationship level. Operates AFTER the piece ends.',
    thesis: 'Brand content creates a problem the viewer now feels urgently but has no solution for — and then refuses to offer one. The viewer carries the unresolved tension past the end of the video, looks at who published it, and infers the solution themselves. Because THEY made the inference, they own it. That ownership creates stronger brand association than any call to action could produce.',
    mechanism: 'The script opens an Information Gap. The body of the piece escalates it into an Open Loop. But instead of closing the loop INSIDE the piece with a reframe, brand content leaves the loop STRUCTURALLY OPEN — it closes the NARRATIVE loop (the story resolves) while leaving the PROBLEM loop alive. The viewer is left with a clearly-felt problem, a recognisable character, and no guidance on what to do next. The channel name is the only clue. The viewer has to look — and by looking, they perform the action that seals the association.',
    the_test: 'The single most important test in brand writing: "If the script closes the gap, it is an ad. If the viewer closes the gap themselves, it is brand content."',
    why_ctas_destroy_it: 'A CTA shortcuts the self-perception step. The moment the script says "book a call" or "learn more" or even "maybe it\'s time to think about protection," the viewer no longer has to do any cognitive work. They do not infer — they are told. The ownership disappears and the content immediately becomes indistinguishable from advertising. The Gap collapses.',
    theoretical_stack: [
      'ZEIGARNIK EFFECT keeps the problem memorable — the viewer cannot forget it, because it is unresolved.',
      'LOEWENSTEIN INFORMATION GAP creates the itch — the viewer NEEDS to close the gap.',
      'BEM\'S SELF-PERCEPTION is the payoff — the viewer looks at the channel, infers the connection, and concludes "these people must know how to solve this" from their own observation. Because THEY inferred it, they trust it.',
    ],
    writer_rules: [
      'The brand name appears ZERO times in the script. No logo references, no product names, no "link in bio," no sentence that implies a product exists.',
      'The problem must be FELT urgently by the end. If the viewer finishes calm, The Gap has failed — there is no tension left to motivate the inference step.',
      'The kicker is a CHOICE or REFRAME, never an instruction. "You can read it as a seller. Or you\'ll read it as a defendant." The viewer steps onto the path themselves.',
      'No sentence nudges toward a solution category. "Maybe it\'s time to check..." is a CTA with the serial numbers filed off. If the script suggests WHAT to do, The Gap collapses into an ad.',
      'The channel identity must match the solution space. The Gap only works when the viewer, on looking at who published the piece, can plausibly connect them to the unresolved problem. A brand channel that publishes off-topic content cannot leverage The Gap — the inference step fails.',
    ],
    failure_modes: [
      'Closing the gap in the kicker — "this is why you need X" converts brand content into an ad instantly.',
      'Nudging without naming — "there are tools out there that can help" is still a CTA, just softened. The viewer still feels told.',
      'Leaving the narrative loop open — the STORY must resolve (the Amazon seller got sued, the payout was $2.3M). Only the PROBLEM loop stays open (what can I do about my exposure?). Confusing these produces a frustrating viewing experience.',
      'Solving the problem in the content — "here\'s how to avoid this" closes the problem loop inside the piece. The viewer leaves satisfied but without reason to investigate the brand. Useful content; bad brand content.',
    ],
  },
};

// ─── ARC THEORY ──────────────────────────────────────────────────────────────

/**
 * Three shapes the writer can impose on a piece to keep tension moving forward.
 *
 * The DEFAULT shape for every Stitch format is the Fichtean Curve — a rising
 * wave of tension with no exposition runway, starting at or near the first
 * crisis. Freytag's Pyramid is included as a reference so the writer
 * understands what they are explicitly NOT doing. The Mini-Arc is a fractal
 * tool: every sentence, paragraph, and scene should be a small Fichtean arc
 * inside the larger arc of the piece.
 */
export const ARC_TYPES = {
  fichtean: {
    key: 'fichtean',
    name: 'The Fichtean Curve',
    origin: 'Named for Johann Gottlieb Fichte (German philosopher, 1762–1814) via John Gardner\'s "The Art of Fiction" (1984). Gardner described it as an alternative to Freytag\'s pyramid for modern storytelling — one that suits short-form, compressed narrative better than classical dramatic structure.',
    default_for: 'All Stitch formats. This is the baseline arc.',
    shape: 'A rising wave of tension punctuated by smaller crises, each one raising the stakes from the last, leading to a single climactic revelation and a short reframing kicker. No exposition runway. No denouement.',
    beats: [
      {
        name: 'HOOK',
        purpose: 'Open the loop. Start in media res — in the middle of tension, not before it. The reader should feel the pull from the first sentence.',
        rule: 'The hook is not an introduction to the story. It IS the story starting. If the hook sounds like a setup, it is not a hook.',
      },
      {
        name: 'CONTEXT',
        purpose: 'Ground the reader in who and where, FAST. Just enough scene for the reader to recognise themselves or project into the character. Specific fragments, not narration.',
        rule: 'Context must deepen the tension, not explain it away. Every detail added to context should make the hook MORE alive, not calmer.',
      },
      {
        name: 'ESCALATION (1-3 beats)',
        purpose: 'Each beat is a small crisis that raises the stakes from the previous one. Wave, not ramp. Each escalation should reveal a new dimension of the problem, not just more of the same.',
        rule: 'If an escalation beat could be removed without losing anything, it is filler — cut it. If it could be reordered, it is not escalating — fix it.',
      },
      {
        name: 'CLIMAX',
        purpose: 'The largest revelation. The moment the reader realises the full shape of what the hook promised. Often the most emotionally dense and slowest-paced section.',
        rule: 'The climax pays off the hook, but does not close the loop. The reframe is for the kicker.',
      },
      {
        name: 'KICKER',
        purpose: 'One quotable line that reframes the whole piece. The reader\'s understanding of the hook shifts. The loop closes (in channel content) or intentionally stays open (in brand content, as The Gap).',
        rule: 'The kicker is not a summary. A summary shuts the loop; a reframe closes it. The difference is whether the reader leaves thinking or leaves nodding.',
      },
    ],
    why_it_works: 'The compressed, in-media-res structure suits the attention economy. Modern viewers have near-zero tolerance for exposition. The Fichtean Curve respects this by front-loading tension and refusing to pause for setup. Every beat earns its place by raising stakes.',
  },

  freytag: {
    key: 'freytag',
    name: 'Freytag\'s Pyramid (reference only — NOT the Stitch default)',
    origin: 'Gustav Freytag, "Die Technik des Dramas" (1863). Five-act dramatic structure: exposition → rising action → climax → falling action → denouement. Designed for full-length stage plays.',
    default_for: 'Legacy reference. Never use this shape for Stitch content.',
    shape: 'A symmetric pyramid. Long exposition setting up character and world, rising action leading to a central climax, then a long wind-down (falling action + denouement) resolving every thread.',
    why_we_reject_it: 'The exposition phase and the falling action / denouement are fatal in short-form. The attention economy will not pay for setup, and any resolution beyond the kicker feels like explaining the joke. Freytag\'s pyramid is included in this module so the writer can recognise it in competitors\' content — long-form ad copy, traditional blog posts, LinkedIn thought-leadership — and deliberately avoid it.',
    rule: 'If a draft has an opening paragraph that could be deleted without losing meaning, Freytag has crept in. Delete it.',
  },

  mini_arc: {
    key: 'mini_arc',
    name: 'The Mini-Arc (Scene & Sequel)',
    origin: 'Dwight Swain, "Techniques of the Selling Writer" (1965). Proposed that every SCENE in a novel has its own miniature arc: Goal → Conflict → Disaster, followed by a Sequel: Reaction → Dilemma → Decision. Adapted here to the unit-level craft of compressed writing.',
    default_for: 'Every sub-unit of a Stitch piece — every sentence, paragraph, beat, and scene.',
    thesis: 'The Fichtean Curve is the macro shape. The Mini-Arc is the fractal. Inside each escalation beat there is a smaller arc — a micro-hook, a micro-tension, a micro-payoff. A piece whose big arc rises beautifully but whose paragraph arcs are flat will feel boring despite strong structure. Mini-arcs are the engine that keeps the reader moving at the sentence level.',
    applications: {
      sentence_level: {
        description: 'Every sentence opens and closes a tiny loop. The opening clause creates a small expectation; the rest of the sentence either subverts, deepens, or fulfils it.',
        example_flat: '"Ellie ran a small fitness brand and her customer acquisition cost was too high."',
        example_mini_arc: '"Ellie ran a four-person fitness brand. Her CAC had been climbing for eight months. Nothing in the reports explained it."',
        why_it_works: 'Three sentences, three mini-arcs. Each one opens a question the next sentence partially answers and partially deepens. The reader cannot stop at any sentence boundary.',
      },
      paragraph_level: {
        description: 'Every paragraph has its own hook (the first line creates a pull), its own escalation (the middle lines deepen), and its own micro-kicker (the final line lands the point). If you can remove the final line without losing anything, the paragraph has no mini-arc.',
      },
      scene_level: {
        description: 'Every escalation beat in a Fichtean piece is a scene. It has a goal (what is the beat trying to establish?), a conflict (what complicates it?), and a disaster (how does it make the overall tension worse?). If a beat has no disaster — if it does not make things WORSE — it is not escalating, it is padding.',
      },
      ad_level: {
        description: 'In compressed ad formats, the mini-arc and the full arc collapse into one. A 30-character Google RSA headline IS a sentence mini-arc — it opens and closes a micro-loop in one line. A LinkedIn introText primaryText has one mini-arc in the first 210 characters to earn the "See more" click, then another mini-arc from there to the kicker.',
      },
    },
    writer_rules: [
      'Every sentence opens a tiny tension the next sentence advances or subverts. Sentences that do not are filler.',
      'Every paragraph has a first line that pulls, a middle that deepens, and a last line that lands. Paragraphs that end on filler have no mini-arc.',
      'Every escalation beat must end with things WORSE than it started. No worse = no mini-arc = padding.',
      'In ad copy where each element is one line, each element is one mini-arc. Primary text, image concept, headline — each must open-deepen-close as its own micro-loop while also serving the ad-level loop.',
    ],
  },
};

// ─── HOOK TECHNIQUES ─────────────────────────────────────────────────────────

/**
 * The five Fichtean hook techniques. Each is a PROVEN way to open a loop in
 * the first line. The ad copy engine references these by name in its Zod
 * schema (hook_technique enum), and every format's quality gate asks which
 * technique the hook uses.
 */
export const HOOK_TECHNIQUES = {
  paradox: {
    key: 'paradox',
    name: 'Paradox',
    description: 'Two things that should not both be true, stated side by side. The reader cannot scroll until they understand how both can coexist.',
    mechanism: 'Opens a very large information gap by asserting that the reader\'s model of the world is incomplete. The gap is "which of these is actually true, and how?"',
    rules: [
      'Both halves must be verifiably true — a false paradox burns trust.',
      'State them raw, no explanation. The reader will interrogate them.',
      'Shortest form wins. "Your raise costs you money." is a paradox. Longer versions dilute it.',
    ],
    examples: [
      '"Your raise costs you money."',
      '"The safest investment destroyed $2.1 trillion."',
      '"Amazon sold it. He got sued."',
    ],
    pairs_best_with: ['green', 'white'],
  },

  contradiction: {
    key: 'contradiction',
    name: 'Contradiction',
    description: 'A fact that violates a widely-held belief. The reader\'s expectation is set up and immediately broken.',
    mechanism: 'Exploits "violated expectation" — one of Loewenstein\'s five information-gap triggers. The reader must update their model.',
    rules: [
      'The belief being contradicted must be genuinely widespread, not a straw man.',
      'The fact must be specific and verifiable. Vague contradictions read as contrarianism.',
      'Show the fact, do not editorialise. The reader discovers the contradiction themselves.',
    ],
    examples: [
      '"73% of Series B companies that raise on "efficiency" miss their next milestone."',
      '"The lowest-performing ad variant in the test won the campaign."',
      '"Sellers with five-star ratings are the ones getting sued."',
    ],
    pairs_best_with: ['green', 'black'],
  },

  information_gap: {
    key: 'information_gap',
    name: 'Pure Information Gap',
    description: 'A sentence that names a specific missing piece of knowledge and refuses to give it. Loewenstein in its most literal form.',
    mechanism: 'Explicitly creates the itch. The reader continues because the missing piece is adjacent to something they already know and value.',
    rules: [
      'The gap must be specific — "the one thing senior PMs know" beats "the secret to PM success."',
      'The gap must be adjacent to existing knowledge. If the reader does not already know what a PM is, the gap does not pull.',
      'Never bait-and-switch. If the hook promises knowledge X, the piece must deliver knowledge X (or explicitly reframe it in the kicker).',
    ],
    examples: [
      '"The single sentence in the 300-page seller agreement that makes you personally liable."',
      '"Three questions every VC asks before they decide in the first five minutes. Here are the first two."',
      '"The number every senior PM has memorised. Every junior PM is guessing."',
    ],
    pairs_best_with: ['green', 'white', 'blue'],
  },

  specificity_signal: {
    key: 'specificity_signal',
    name: 'Specificity Signal',
    description: 'A hyper-specific number, date, name, or detail that signals "this is a real story, not a generic claim." The specificity itself is the hook.',
    mechanism: 'Triggers attentional capture. The reader\'s pattern-match system treats specificity as evidence of reality, and generic claims as evidence of fiction. The viewer\'s brain flags the specific number as "this is true and probably matters."',
    rules: [
      'The specificity must carry weight — "$22,400 over eight months" is a specificity signal; "around $20,000 over several months" is not.',
      'Do not prefix with signals ("Fun fact:" or "Interestingly,"). The number IS the hook, not the setup.',
      'If the specific fact is checkable and you are wrong, the whole piece collapses. Verify.',
    ],
    examples: [
      '"$22,400 over eight months. Three leads. All unqualified."',
      '"In 2021, a California court held an Amazon seller personally liable for a $45,000 settlement."',
      '"73% of teams that skip this step miss their next milestone."',
    ],
    pairs_best_with: ['white', 'black'],
  },

  confession: {
    key: 'confession',
    name: 'Confession',
    description: 'An admission — from the writer, the brand\'s implied voice, or the character — that implies more of the story is about to unfold. Pulls through intimacy rather than surprise.',
    mechanism: 'Opens a loop via implied backstory. The reader senses "something real happened here" and continues to find out what.',
    rules: [
      'The confession must feel voluntary, not constructed. A confession that sounds written has no pull.',
      'Specificity still applies — "I was wrong about something big" is weaker than "I was wrong about the one thing I spent six years telling founders."',
      'Confessions from the audience\'s world ("you have thought this but never said it") also count — a quiet confession on their behalf is as strong as one from the writer.',
    ],
    examples: [
      '"For six years I told founders to raise earlier. I was wrong."',
      '"Most of us have opened our own landing page and cringed. Here is what I kept doing wrong."',
      '"I ran our last campaign at a loss on purpose. It was the best decision we made."',
    ],
    pairs_best_with: ['red', 'green'],
  },
};

// ─── BEAT PROTOCOL ───────────────────────────────────────────────────────────

/**
 * "Beat" is used two ways in this system. The writer must not confuse them.
 *
 *   1. STRUCTURAL BEATS — the named units of the Fichtean Curve:
 *        hook, context, escalation_1, escalation_2, climax, kicker.
 *      These are the skeleton of the piece. Each is a distinct narrative
 *      function (open the loop, ground the viewer, raise stakes, etc.).
 *      Structural beats are referenced by name, never in brackets.
 *
 *   2. [BEAT] MARKERS — literal tokens embedded inside voiceover text that
 *      control PAUSE TIMING when the narration is spoken by TTS. The
 *      pipeline converts every [BEAT] into a brief pause ("..." for
 *      Gemini/ElevenLabs, "<#0.8#>" for MiniMax, "..." for Maya). They
 *      are a RHYTHM tool, not a structure tool.
 *
 * The confusion risk: a writer told to "add another beat to the climax"
 * might add a new structural beat (wrong — climax is one structural unit)
 * OR insert another [BEAT] pause (usually right — gives the revelation
 * breathing room). The two uses live side-by-side throughout the system.
 *
 * Rule of thumb for the writer:
 *   - If it changes the SHAPE of the piece, it's a structural beat.
 *   - If it changes the RHYTHM of a sentence or paragraph, it's a [BEAT].
 */
export const BEAT_PROTOCOL = {
  structural: {
    name: 'Structural Beats',
    definition: 'The named narrative units of the Fichtean Curve.',
    vocabulary: ['hook', 'context', 'escalation_1', 'escalation_2', 'escalation_3', 'escalation_4', 're_hook', 'climax', 'kicker', 'buffer'],
    scope: 'The whole piece. A Short has 5-7 structural beats. Each beat has its own voiceover, visual prompt, SFX cues, transition.',
    referenced_as: 'By name in schemas and prompts. Never in brackets.',
  },
  marker: {
    name: '[BEAT] Pause Markers',
    definition: 'A literal token embedded INSIDE voiceover text that controls TTS pause timing and reading rhythm.',
    vocabulary: ['[BEAT]'],
    scope: 'Inside one sentence, paragraph, or block of voiceover. Operates at the rhythm level — ~0.8 second pause in TTS output.',
    referenced_as: 'The literal string "[BEAT]" (exact brackets, uppercase). Pipeline converts to provider-specific pause tokens at TTS time.',
    placement_rules: [
      'After the hook sentence — let the paradox or gap land before deepening.',
      'Between the climax\'s separate revelations — give each one its own landing.',
      'Before a reveal: "The answer is... [BEAT] ..." the anticipation IS the payoff.',
      'After a shocking statement — silence multiplies impact.',
      'Before the final kicker line — the quietest moment is often the loudest.',
      'At least 2 [BEAT] pauses in the climax of any piece over 45 seconds.',
    ],
    failure_modes: [
      'Using [BEAT] between every sentence — the rhythm flattens into a monotone.',
      'Skipping [BEAT] in the climax — revelations compress into one sentence, each one getting less weight than the one before.',
      'Using [BEAT] where a period would do — [BEAT] is a LONGER pause than a period. Save it for moments that earn the silence.',
      'Forgetting [BEAT] in fear-driven deceleration scripts — these depend on pauses widening as the piece compresses.',
    ],
  },
  joint_rule: 'Structural beats govern SHAPE. [BEAT] markers govern RHYTHM. Both matter. Neither substitutes for the other.',
};

/**
 * Build the Beat Protocol section for system-prompt injection.
 * Use for engines that produce spoken content (narration / voiceover).
 * Not applicable to pure text engines (emails, posts, ads).
 */
export function buildBeatProtocolSection() {
  return `═══ BEAT PROTOCOL — TWO MEANINGS, BOTH MATTER ═══

"Beat" is used two ways in this system. Do not confuse them.

1. STRUCTURAL BEATS — the named units of the Fichtean Curve: ${BEAT_PROTOCOL.structural.vocabulary.join(', ')}. They are the SKELETON of the piece. Each has its own voiceover, visual prompt, SFX, and transition. Referenced by name (never in brackets).

2. [BEAT] PAUSE MARKERS — the literal token [BEAT] inserted INSIDE voiceover text to control pause timing when read by TTS. The pipeline converts each [BEAT] into a ~0.8 second pause. They are a RHYTHM tool, not a structure tool.

RULE OF THUMB:
• If you change the SHAPE of the piece, you change a STRUCTURAL beat.
• If you change the RHYTHM of a sentence or paragraph, you add or remove a [BEAT].

WHERE [BEAT] EARNS ITS PLACE:
- After the hook sentence — let the paradox or gap land.
- Between climax revelations — each revelation needs its own landing. "The glitch was real. [BEAT] It would never come back. [BEAT] And those 150 worlds? Now officially the rarest biome in Minecraft history."
- Before a reveal — anticipation IS the payoff: "The answer is... [BEAT] ..."
- After a shocking statement — silence multiplies impact.
- Before the final kicker — the quietest moment is often the loudest.
- At least 2 [BEAT] pauses in the climax of any piece over 45 seconds.

[BEAT] FAILURE MODES (never do these):
- One between every sentence — the rhythm flattens into a monotone.
- None in the climax — revelations compress and each one loses weight.
- Where a period would do — [BEAT] is LONGER than a period. Save it for moments that earn the silence.
- In fear-driven deceleration scripts without widening them — fear depends on pauses lengthening as the piece compresses.`;
}

// ─── COMPOSITION HELPERS — SYSTEM PROMPT BUILDERS ────────────────────────────

/**
 * Compact narrative-theory section for injection into system prompts.
 *
 * The FULL theoretical content above is a reference — too long to inject on
 * every call. This builder extracts an actionable subset: the rules the
 * writer must follow, tied to the mechanism that justifies them.
 *
 * Options:
 *   format: 'long_form' | 'compact' | 'micro'
 *     - long_form: full mechanisms + arcs + hooks (Shorts, LinkedIn, Email)
 *     - compact: mechanisms + mini-arcs (Carousel, Social)
 *     - micro: mini-arc only (Ads — space is the hard constraint)
 *   includeTheGap: boolean — only relevant for brand content. Adds The Gap
 *     principle explicitly. Defaults false for non-brand calls.
 */
export function buildNarrativeTheorySection({
  format = 'long_form',
  includeTheGap = false,
} = {}) {
  const sections = [];

  // ── PULL MECHANISMS ──
  if (format === 'micro') {
    sections.push(`═══ NARRATIVE MECHANISM (MICRO — ad scale) ═══

Every ad — even at 30 characters — creates an OPEN LOOP the reader cannot ignore.

• HOOK — open the loop with a paradox, contradiction, information gap, specificity signal, or confession.
• BODY — deepen, do not just restate.
• CLOSE — reframe, not summarise. The reader\'s understanding of the hook SHIFTS in the last line.

An ad as a SYSTEM: primary text opens the loop, image deepens it, headline closes with a reframe. Never write these elements in isolation — they are beats in a compressed narrative.

MINI-ARC RULE: Each element is one sentence-mini-arc. Every line opens and closes a micro-loop while also serving the ad-level loop.`);
  } else {
    sections.push(`═══ PULL MECHANISMS — WHY THE READER STAYS ═══

Three nested scales of pull. Great pieces use all three.

1. THE INFORMATION GAP (sentence / hook level — Loewenstein 1994)
   Curiosity is an AVERSIVE state — the reader continues to close a nagging itch, not because they\'re enjoying themselves. A gap only exists when the reader has some knowledge adjacent to the topic. Place the reader at the EDGE of what they know, then point to a specific piece just out of reach.
   • Must be SPECIFIC. "The weird thing that happened" is dead. "The single sentence in the 300-page agreement that makes you liable" pulls.
   • Must be ADJACENT to existing knowledge. Gaps too far from what the reader knows produce confusion, not curiosity.
   • One gap per hook. Stacking gaps overwhelms and the reader picks none.

2. THE OPEN LOOP (whole-piece level — Zeigarnik 1927)
   The brain allocates attention to unfinished tasks until they close. A story that opens a question and ESCALATES toward its resolution hijacks that attention continuously.
   • Hook OPENS the loop. Body DEEPENS it (each beat widens the tension, never just restates). Close CLOSES with a REFRAME — not a summary. A summary shuts the loop; a reframe closes it. The difference is whether the reader leaves thinking or leaves nodding.
   • Every piece has exactly ONE dominant open loop. If you cannot state it in a single sentence, it is not clear enough to execute.
   • Right-size the tension to the format. A 60-second loop stretched to 90 seconds goes slack. A 180-second loop compressed to 60 feels truncated.`);

    if (includeTheGap) {
      sections.push(`3. THE GAP (brand-viewer level — Zeigarnik + Loewenstein + Bem\'s Self-Perception 1972)
   The brand\'s value lives in a GAP the script creates — a problem the viewer now feels urgently but has no solution for. The viewer closes the gap themselves by looking at who published the video. Because THEY inferred the connection, they own it. That ownership creates stronger brand association than any CTA.

   THE TEST:
   • If the SCRIPT closes the gap → it is an ad.
   • If the VIEWER closes the gap themselves → it is brand content.

   MECHANISM:
   • Zeigarnik keeps the problem memorable — unresolved tasks persist in attention.
   • Loewenstein creates the itch — the viewer NEEDS to close the gap.
   • Self-perception is the payoff — the viewer infers the solution from context, owns the conclusion, trusts it far more than anything told to them.

   RULES:
   • Brand name appears ZERO times. No logo references, no product names, no "link in bio," no sentence that implies a product exists.
   • No sentence nudges toward a solution. "Maybe it\'s time to think about..." is a CTA with serial numbers filed off. The viewer should not be guided — they should be LEFT WITH a problem so clearly felt that they go looking on their own.
   • The NARRATIVE loop resolves (the story ends). The PROBLEM loop stays open (the viewer still feels the pain). Conflating these is the most common brand-content failure — either the story feels unfinished, or the problem feels solved, or both.
   • The kicker is a CHOICE or REFRAME, never an instruction. "You can read it as a seller. Or you\'ll read it as a defendant." The viewer steps onto the path themselves.`);
    }
  }

  // ── ARC THEORY ──
  if (format === 'long_form') {
    sections.push(`═══ ARC THEORY — THE SHAPE OF THE PIECE ═══

THE FICHTEAN CURVE (the default — use this unless told otherwise):
A rising wave of tension punctuated by smaller crises, each one raising the stakes from the last. No exposition runway. No denouement. Starts in media res — in the middle of tension, not before it.

BEATS:
• HOOK — opens the loop. Not an introduction to the story; the story starting.
• CONTEXT — grounds the reader FAST. Enough scene to project into. Must DEEPEN the hook, not explain it away.
• ESCALATION (1–3 beats) — each a small crisis raising stakes from the last. Wave, not ramp. Each beat reveals a NEW dimension, not just more of the same.
• CLIMAX — the largest revelation. The moment the reader sees the full shape of what the hook promised.
• KICKER — one quotable line that REFRAMES the whole piece.

WHAT WE REJECT (Freytag\'s Pyramid, 1863):
Long exposition → rising action → climax → falling action → denouement. Symmetric, setup-heavy, resolution-heavy. Fatal in the attention economy. If a draft has an opening paragraph that could be deleted without losing meaning, Freytag has crept in. Delete it.`);
  }

  // ── MINI-ARC ── (applies at all scales)
  sections.push(`═══ MINI-ARC — THE FRACTAL RULE ═══

The Fichtean Curve is the macro shape. Every SUB-UNIT of the piece — every sentence, paragraph, beat — is a MINI-ARC with its own micro-hook, micro-escalation, and micro-close. A piece whose big arc rises but whose paragraph arcs are flat will feel boring despite the structure.

• SENTENCE mini-arc: every sentence opens a tiny tension the next one advances or subverts. Sentences that do not are filler.
• PARAGRAPH mini-arc: first line pulls, middle deepens, last line lands. Paragraphs that end on filler have no mini-arc.
• BEAT mini-arc: each escalation beat must end with things WORSE than they started. If a beat could be removed without damage, it is padding. If it could be reordered, it is not escalating.

Check: at every unit boundary, ask "did something shift?" If not, the mini-arc has collapsed — rewrite, don\'t patch.`);

  // ── HOOK TECHNIQUES ──
  if (format !== 'micro') {
    sections.push(`═══ HOOK TECHNIQUES — THE FIVE MOVES ═══

Every hook uses ONE of these five techniques. Name it explicitly in the quality check.

1. PARADOX — two truths that should not coexist. "Your raise costs you money." Shortest form wins.
2. CONTRADICTION — a specific fact that violates a widespread belief. "The lowest-performing ad variant won the campaign."
3. INFORMATION GAP — explicitly name a missing piece and refuse to give it. "The single sentence in the 300-page seller agreement that makes you liable."
4. SPECIFICITY SIGNAL — a hyper-specific number, date, or name that itself reads as evidence. "$22,400 over eight months. Three leads."
5. CONFESSION — an admission that implies more is about to unfold. "For six years I told founders to raise earlier. I was wrong."

RULES FOR ALL FIVE:
• Specific beats general. Every technique collapses into cliché when rendered vague.
• Verifiable or traceable. A fabricated paradox, specificity, or contradiction burns trust permanently.
• No signposting. Never prefix with "Fun fact:" or "Here\'s a wild one:". The hook IS the content — not a preface to it.`);
  }

  return sections.join('\n\n');
}

/**
 * Inline reference block for a single hook technique. Used by the ads engine
 * and other places that need to describe a specific technique in a quality
 * gate.
 */
export function getHookTechnique(key) {
  const tech = HOOK_TECHNIQUES[key];
  if (!tech) throw new Error(`Unknown hook technique: ${key}. Valid: ${Object.keys(HOOK_TECHNIQUES).join(', ')}`);
  return tech;
}

/**
 * Inline reference block for a pull mechanism. Useful for debugging and for
 * adapters that want to cite the mechanism they are leveraging.
 */
export function getPullMechanism(key) {
  const m = PULL_MECHANISMS[key];
  if (!m) throw new Error(`Unknown pull mechanism: ${key}. Valid: ${Object.keys(PULL_MECHANISMS).join(', ')}`);
  return m;
}

export default {
  PULL_MECHANISMS,
  ARC_TYPES,
  HOOK_TECHNIQUES,
  BEAT_PROTOCOL,
  buildNarrativeTheorySection,
  buildBeatProtocolSection,
  getHookTechnique,
  getPullMechanism,
};
