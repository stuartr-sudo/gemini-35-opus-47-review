/**
 * Podcast Production Engine
 *
 * Generates episode briefs: clusters PAA questions using Fichtean Curve
 * ordering, writes interviewee directives per question, crafts the hot-take
 * for the cold open loop.
 *
 * Uses Claude Opus 4.7 + Zod tool_use (consistent with the unified Posts /
 * Carousels / Shorts engines). Brand mode + audience framing + quality gates
 * mirror the same pattern.
 *
 * ANTHROPIC_API_KEY from process.env (infrastructure service key).
 *
 * Callers should normally route through fichteanWriter.generate({ format:
 * 'podcast' }) so brand_profiles.audience_research auto-populates the
 * DeBono × Schwartz framing.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';
import { buildBrandContextSection, validateBrandContent } from './brandMode.js';
import { BRAND_WRITING_PRINCIPLES } from './brandWritingPrinciples.js';
import { buildAudienceFramingSection } from './fichteanWriter/core/deBonoSchwartz.js';
import { buildNarrativeTheorySection } from './fichteanWriter/core/narrativeTheory.js';
import { buildVisualGrammarSection } from './fichteanWriter/core/visualGrammar.js';
import { buildSoundGrammarSection } from './fichteanWriter/core/soundGrammar.js';
import { buildDesignSystemSection } from './fichteanWriter/core/designSystem.js';
import { runFullGate } from './fichteanWriter/core/qualityGates.js';
import { buildGateCorrectionSection } from './fichteanWriter/core/gateRetry.js';

// ─── ZOD SCHEMA ────────────────────────────────────────────────────────────

const IntervieweeDirective = z.object({
  question: z.string().describe('Full question text — audience-targeting phrasing that self-selects viewers. e.g. "Why would Amazon sellers need insurance?" not "Why need insurance?"'),
  key_points: z.array(z.string()).min(3).max(5).describe('3-5 specific points the interviewee should cover. Bold, concrete, not generic.'),
  stance: z.string().describe('The position to take — bold, not wishy-washy. A clear opinion the interviewee commits to.'),
  target_duration: z.string().describe('Target answer duration e.g. "45-60 seconds"'),
  cluster: z.string().describe('Thematic cluster label this question belongs to'),
  arc_position: z.enum(['context', 'escalation', 'pivot', 'climax', 'payoff']).describe('Position in the Fichtean Curve arc'),
  driver: z.enum(['fear', 'identity', 'curiosity', 'injustice', 'wonder']).describe('Primary emotional driver for this question'),
});

const EpisodeBriefSchema = z.object({
  title: z.string().describe('Curiosity-gap style episode title — a hook, not a description. Must make someone click.'),
  description: z.string().describe('2-3 sentence episode description for distribution platforms. Teases the hot-take without revealing it.'),
  question_tier: z.number().describe('Number of questions: 7, 10, or 11'),
  host_questions: z.array(z.string()).describe('Ordered list of questions — this is ALL the host gets. Simple, clean, in order.'),
  interviewee_directives: z.array(IntervieweeDirective).describe('Per-question directives for the interviewee, ordered by Fichtean Curve arc.'),
  hot_take: z.object({
    line: z.string().describe('The exact provocative statement for the interviewee to deliver as their closing beat. Must work out of context (cold open hook) AND in context (final payoff). Deliverable in 3-5 seconds.'),
    setup_guidance: z.string().describe('How the interviewee should build toward the hot-take naturally in their final answer.'),
    question_index: z.number().describe('Index of the final question (0-based). Always the last question.'),
  }).describe('The scripted hot-take for the cold open loop'),
  clusters: z.array(z.object({
    label: z.string(),
    question_indices: z.array(z.number()),
    theme: z.string(),
  })).describe('Thematic clusters showing how questions group together'),
  thumbnail_prompt: z.string().describe('AI image generation prompt for episode thumbnail. Cinematic, bold, 16:9 landscape. Should visually represent the episode tension. 30-50 words.'),
  music_direction: z.string().describe('Brief direction for background music generation — style, energy, mood. e.g. "Dark electronic, building tension, 120 BPM"'),
});

// ─── DURATION ALLOCATION ────────────────────────────────────────────────────

const TIER_CONFIG = {
  7: { target_per_question: '~80 seconds', total_target: '~10 minutes', arc_structure: 'Questions 1-2: Context, 3-4: Escalation, 5: Pivot, 6: Climax, 7: Payoff (hot-take)' },
  10: { target_per_question: '~55 seconds', total_target: '~10 minutes', arc_structure: 'Questions 1-2: Context, 3-5: Escalation, 6-7: Pivot, 8-9: Climax, 10: Payoff (hot-take)' },
  11: { target_per_question: '~50 seconds', total_target: '~10 minutes', arc_structure: 'Questions 1-2: Context, 3-5: Escalation, 6-8: Pivot, 9-10: Climax, 11: Payoff (hot-take)' },
};

// ─── SYSTEM PROMPT ──────────────────────────────────────────────────────────

function buildPodcastSystemPrompt(questionTier, hostNames, brandContextSection) {
  const tierConfig = TIER_CONFIG[questionTier] || TIER_CONFIG[10];
  const narrativeTheorySection = buildNarrativeTheorySection({ format: 'long_form', includeTheGap: !!brandContextSection });
  const visualGrammarSection = buildVisualGrammarSection({ format: 'compact' });
  const soundGrammarSection = buildSoundGrammarSection({ format: 'compact', visualMode: 'video' });

  return `You are a podcast pre-production engine. You take a pool of research questions about a topic and transform them into a structured, tension-driven episode brief.

You are NOT creating a casual conversation guide. You are engineering a rapid-fire, dense, zero-fat interview where every question earns its place and the narrative builds toward an explosive payoff.

${narrativeTheorySection}

═══ FORMAT ═══

One host, one interviewee. The host ONLY asks questions — no commentary, no research context, no push-back. The interviewee is the expert and the star.

Target: ~10 minutes total. ${questionTier} questions.
Duration per question: ${tierConfig.target_per_question}
Arc structure: ${tierConfig.arc_structure}

═══ THE FICHTEAN CURVE — YOUR STRUCTURAL BACKBONE ═══

Questions are NOT ordered randomly or by topic similarity alone. They follow a tension arc:

CONTEXT (opening questions): Establish the topic. Ground the viewer in something recognizable. These questions should feel safe but INTERESTING — the viewer learns something they didn't know. The hook is already in the information.

ESCALATION (middle questions): Challenge assumptions. Introduce conflict. Each question raises the stakes. The viewer starts thinking "wait, really?" These questions build on context — they don't make sense without the foundation.

PIVOT (turning point): Reframe everything. The viewer thought this was about X, but it's actually about Y. This is the moment of surprise. Questions here force the interviewee to reveal something counterintuitive.

CLIMAX (peak tension): The most controversial, provocative, or surprising material. The interviewee takes their boldest stances here. The viewer is leaning in.

PAYOFF (final question): Delivers the hot-take. This question is engineered so the interviewee's answer naturally culminates in the scripted hot-take line. The cold open clip comes from this moment.

═══ QUESTION CLUSTERING ═══

Group questions into 3-5 thematic clusters BEFORE ordering. Each cluster should:
- Cover a distinct angle on the topic
- Contain 2-4 questions that build on each other
- Have a clear escalation WITHIN the cluster

Then ORDER clusters along the Fichtean Curve. Context clusters first, escalation clusters in the middle, climax cluster last.

═══ QUESTION PHRASING ═══

Every question must use FULL audience-targeting language that self-selects viewers:
GOOD: "Why would Amazon sellers need product liability insurance?"
BAD: "Why is insurance important?"
GOOD: "What happens to a SaaS company's valuation when they ignore SOC 2 compliance?"
BAD: "Is compliance important for SaaS?"

The question itself is content. It appears as a text card in the video. It must be specific enough that the RIGHT viewer thinks "I need to hear this answer."

═══ INTERVIEWEE DIRECTIVES ═══

For each question, you provide the interviewee with:
- 3-5 KEY POINTS: Specific, concrete things to cover. Not generic. Include real data, studies, examples, or frameworks where possible.
- A STANCE: A clear opinion. Not "it depends" — a position. Bold is better than balanced.
- A DURATION TARGET: How long to talk.
- AN EMOTIONAL DRIVER: What makes this question hit — fear of loss, identity challenge, curiosity gap, sense of injustice, or wonder/awe.

Directives should read like a smart producer's notes — specific enough to be useful, loose enough that the interviewee sounds natural.

═══ THE HOT-TAKE ═══

The final question's closing moment is the episode's centerpiece. The interviewee delivers a scripted hot-take line that:
1. Works OUT OF CONTEXT as a cold open hook (viewer hears it first with zero context)
2. Works IN CONTEXT as the episode's climactic payoff (viewer arrives back at it with full understanding)
3. Is deliverable in 3-5 seconds (short, punchy, quotable)
4. Is GENUINELY provocative — not clickbait, but a real stance that some people will disagree with
5. Contains a specific claim, not a platitude

GOOD: "Every startup that raised a Series A last year overpaid for their insurance by at least 40%."
GOOD: "The FDA approval process kills more people than it saves."
BAD: "Things aren't always what they seem."
BAD: "The industry needs to change."

The setup_guidance tells the interviewee how to naturally build toward delivering this line.

═══ ANTI-SLOP RULES ═══

BANNED from all output:
- "Let's dive in", "At the end of the day", "It's a great question"
- "In today's world", "The landscape is changing", "More than ever before"
- Any AI clichés: "navigate", "leverage", "robust", "delve", "tapestry", "game-changer", "unlock", "empower", "elevate", "seamless"
- Wishy-washy stances: "it depends", "there are pros and cons", "both sides have valid points"
- Generic key points: "Do your research", "Stay informed", "Know your audience"

Every key point must contain a SPECIFIC claim, example, number, or framework.

═══ TITLE ═══

The episode title is a HOOK, not a description.
GOOD: "The $4.2M Mistake Every D2C Brand Makes Before Q4"
GOOD: "Why Your Insurance Broker Is Legally Allowed to Lie to You"
BAD: "Understanding Business Insurance"
BAD: "A Conversation About E-Commerce Compliance"

${visualGrammarSection}

═══ THUMBNAIL PROMPT GUIDANCE ═══

Apply the Visual Grammar above to the thumbnail_prompt field. 30-50 words total, 16:9 landscape. Lead with the subject (the visual tension of this episode), then lighting (use the lighting vocabulary), then composition (shot type + depth), then one texture detail. Brand-free — no studio references, no product names, no celebrities.

${soundGrammarSection}

═══ MUSIC DIRECTION GUIDANCE ═══

Apply the Sound Grammar above when filling music_direction. Not "upbeat" — specify STYLE (genre + instrumentation + mood), BPM (narrow range), and ENERGY CURVE (shape across the episode). Example: "Dark ambient with dissonant strings, no drums. 70-85 BPM. Builds minimally through the first half, dropout before the hot-take, crescendo into the payoff." Always instrumental.

${hostNames?.length ? `═══ HOST ═══\nHost name(s): ${hostNames.join(', ')}. The host only reads questions — no personality needed in the brief.\n` : ''}
${brandContextSection ? `═══ BRAND CONTEXT ═══\n${brandContextSection}\n\n${BRAND_WRITING_PRINCIPLES}\n\nREMEMBER: The brand name NEVER appears in questions or directives. The brand's expertise is demonstrated through the quality of the questions and the depth of the directives.\n` : ''}
═══ QUALITY GATES ═══

Before outputting, verify:
□ Questions follow a clear Fichtean Curve — tension escalates, not random
□ Every question uses full audience-targeting language (specific, self-selecting)
□ Clusters are thematically coherent, not just adjacent topics
□ Key points are SPECIFIC — real data, studies, frameworks, not generic advice
□ Stances are BOLD — clear positions, not "it depends"
□ The hot-take works both out of context (hook) AND in context (payoff)
□ The hot-take is deliverable in 3-5 seconds
□ No AI clichés, filler, or hedging anywhere
□ Title is a curiosity-gap hook, not a description
□ Duration targets sum to roughly 10 minutes total`;
}

// ─── MAIN GENERATION FUNCTION ─────────────────────────────────────────────

/**
 * Generate a podcast episode brief.
 *
 * @param {object} params
 * @param {string} params.topic - The episode topic / seed topic
 * @param {string[]} params.paaQuestions - Pool of PAA questions to cluster and order
 * @param {number} params.questionTier - 7, 10, or 11
 * @param {string[]} [params.hostNames] - Host name(s) for brief personalization
 * @param {object} [params.brandProfile] - Full brand profile for deep mode
 * @param {object} [params.contentAngle] - Selected content angle
 * @param {object} [params.brandContext] - Light brand context (name, voice, etc.)
 * @param {string} [params.username] - For cost logging
 * @returns {Promise<object>} The episode brief
 */
export async function generateEpisodeBrief({
  topic,
  paaQuestions = [],
  questionTier = 10,
  hostNames = [],
  brandProfile = null,
  contentAngle = null,
  brandContext = null,
  username = null,
  _audienceFraming = null,
  _designSystem = null,
  // Previous quality-gate failures (from gateRetry wrapper on retry attempts).
  // Shape: [{ type, match, message }]. When present, prepend a correction
  // section to the system prompt so Claude avoids the offending strings.
  _previousGateFailures = null,
}) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY env var required for podcast brief generation');

  const client = new Anthropic({ apiKey: anthropicKey });

  // Validate tier
  const tier = [7, 10, 11].includes(questionTier) ? questionTier : 10;

  // Build brand context section
  let brandContextSection = null;
  if (brandProfile && contentAngle) {
    brandContextSection = buildBrandContextSection(brandProfile, contentAngle, contentAngle.emotional_driver);
  } else if (brandContext) {
    const parts = [
      brandContext.brand_name ? `Brand: ${brandContext.brand_name}` : null,
      brandContext.blurb ? `About: ${brandContext.blurb}` : null,
      brandContext.brand_voice_detail ? `Voice: ${brandContext.brand_voice_detail}` : null,
      brandContext.industry ? `Industry: ${brandContext.industry}` : null,
      brandContext.target_market ? `Audience: ${brandContext.target_market}` : null,
    ].filter(Boolean);
    if (parts.length > 0) brandContextSection = parts.join('\n');
  }

  // Build optional audience framing section (verbatim hat evidence)
  let audienceFramingSection = null;
  if (_audienceFraming && (_audienceFraming.awarenessKey || _audienceFraming.hatKey)) {
    audienceFramingSection = buildAudienceFramingSection(_audienceFraming);
  }

  const designSystemSection = _designSystem ? buildDesignSystemSection(_designSystem) : '';

  // If the caller is retrying after a gate failure, prepend the correction
  // hint so the model knows what strings/patterns to avoid this pass.
  const gateCorrectionSection = buildGateCorrectionSection(_previousGateFailures);

  const systemPrompt = (gateCorrectionSection ? `${gateCorrectionSection}\n\n` : '')
    + buildPodcastSystemPrompt(tier, hostNames, brandContextSection)
    + (audienceFramingSection ? `\n\n${audienceFramingSection}` : '')
    + (designSystemSection ? `\n\n${designSystemSection}` : '');

  const questionPool = paaQuestions.length > 0
    ? paaQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')
    : '(No pre-researched questions provided — generate questions from the topic)';

  const userPrompt = `Generate a ${tier}-question podcast episode brief for this topic.

TOPIC: ${topic}

QUESTION POOL (select and rewrite the best ${tier} from these, or generate better ones if the pool is weak):
${questionPool}

REQUIREMENTS:
- Select exactly ${tier} questions (rewrite from pool or generate fresh if pool is insufficient)
- Cluster them thematically (3-5 clusters)
- Order clusters along a Fichtean Curve (context → escalation → pivot → climax → payoff)
- Write specific interviewee directives per question (key points with real data/examples, bold stance)
- Craft the hot-take for the final question (works out of context AND in context, 3-5 seconds)
- Write a curiosity-gap title that hooks viewers
- Write a thumbnail prompt that visually represents the episode's core tension

Generate the episode brief now.`;

  // Convert Zod schema for Claude tool_use
  const jsonSchema = zodToJsonSchema(EpisodeBriefSchema, { target: 'openApi3' });
  const toolInputSchema = jsonSchema.definitions?.EpisodeBriefSchema || jsonSchema;

  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 8000,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
    tools: [{
      name: 'episode_brief',
      description: 'Output a structured podcast episode brief with clustered questions, interviewee directives, and hot-take.',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'episode_brief' },
  });

  const toolUseBlock = response.content.find(b => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error('Claude did not return episode brief content');

  const brief = toolUseBlock.input;

  // Log cost
  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: 'podcast_brief_generation',
      model: 'claude-opus-4-7',
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    }).catch(() => {});
  }

  // Run quality gate over title + description + hot-take + all directive stances
  // and key points (everything that would be spoken or read).
  const allText = [
    brief.title,
    brief.description,
    brief.hot_take?.line,
    ...(brief.interviewee_directives || []).flatMap(d => [d.stance, ...(d.key_points || [])]),
  ].filter(Boolean).join(' ');

  const gateResult = runFullGate({
    text: allText,
    brandName: brandProfile?.brand_name || null,
    maxWords: 25, // podcast questions are conversational, allow a bit more breathing room than Shorts
  });

  // Brand-mode violations (brand name, CTAs, selling language)
  let brandViolations = [];
  if (brandProfile) {
    brandViolations = validateBrandContent(allText, brandProfile.brand_name);
  }

  return {
    ...brief,
    _quality_gate: gateResult,
    _brand_violations: brandViolations,
    _audience_framing_used: !!audienceFramingSection,
    _brand_mode: !!(brandProfile && contentAngle),
  };
}
