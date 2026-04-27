/**
 * Email Sequence Production Engine
 *
 * Generates complete email sequences with psychological arcs.
 * Each email follows the Fichtean Curve: hook subject → context preview →
 * escalation body → payoff kicker.
 *
 * Uses Claude Sonnet 4.6 + Zod tool_use (same pattern as podcast/shorts engines).
 * ANTHROPIC_API_KEY from process.env (infrastructure service key).
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';
import { buildBrandContextSection, validateBrandContent, EMOTIONAL_DRIVERS } from './brandMode.js';
import { BRAND_WRITING_PRINCIPLES } from './brandWritingPrinciples.js';
import { buildAudienceFramingSection } from './fichteanWriter/core/deBonoSchwartz.js';
import { buildNarrativeTheorySection } from './fichteanWriter/core/narrativeTheory.js';
// Note: Emails have no visual prompts (text-only channel) — visualGrammar not imported.
import { buildDesignSystemSection } from './fichteanWriter/core/designSystem.js';
import { runFullGate } from './fichteanWriter/core/qualityGates.js';
import { buildGateCorrectionSection } from './fichteanWriter/core/gateRetry.js';
import { buildNichePromptSection, BANNED_PHRASES, ESCALATION_CONNECTORS, REFRAME_CONNECTORS } from './nicheBlueprints.js';
import { buildArc, buildTimings, getMergeFieldsForType, buildMockTriggerContext } from './emailSequenceTemplates.js';

// ─── ZOD SCHEMA ──────────────────────────────────────────────────────────────

const SubjectVariantSchema = z.object({
  text: z.string().describe('Subject line under 50 characters. Creates information gap — "WHAT?" or "HOW?" reaction. Sentence case. Never summarises the email.'),
  approach: z.enum(['primary_driver', 'alternate_hook', 'pattern_interrupt']).describe('Which angle this variant takes'),
});

const BodyBlockSchema = z.object({
  type: z.enum(['paragraph', 'callout', 'divider', 'list']).describe('Block type for rendering'),
  text: z.string().optional().describe('Text content for paragraph or callout blocks'),
  items: z.array(z.string()).optional().describe('List items for list blocks'),
  style: z.string().optional().describe('For callout: "highlight", "quote", "stat"'),
});

const EmailItemSchema = z.object({
  position: z.number().describe('1-indexed position in sequence'),
  subject_variants: z.array(SubjectVariantSchema).min(2).max(3).describe('2-3 subject line variants for A/B testing'),
  preview_text: z.string().describe('~80 chars. Deepens the hook without resolving it. Visible next to subject in inbox.'),
  body_blocks: z.array(BodyBlockSchema).min(3).describe('Structured body content: hook paragraph → context → escalation → payoff → kicker'),
  body_text: z.string().describe('Deliberately written plain text version. No markdown, no asterisks. Line breaks for paragraphs. Links inline. Must read naturally without formatting.'),
  emotional_driver: z.enum(['fear', 'identity', 'curiosity', 'injustice', 'wonder', 'choice']).describe('Primary emotional driver for this email'),
  arc_stage: z.string().describe('The stage name from the sequence arc'),
  merge_fields_used: z.array(z.string()).describe('Which merge fields appear in this email, e.g. ["first_name", "company"]'),
  send_delay_hours: z.number().describe('Hours after trigger (or previous email) to send'),
});

const EmailSequencePackageSchema = z.object({
  sequence_name: z.string().describe('Human-readable sequence name, e.g. "Assureful Welcome Sequence"'),
  sequence_description: z.string().describe('1-2 sentence description of what this sequence does and who it targets'),
  emails: z.array(EmailItemSchema).min(2).describe('All emails in the sequence, ordered by position'),
  arc_summary: z.string().describe('2-3 sentence description of the psychological arc: how the emotional journey progresses across emails'),
  trigger_description: z.string().describe('Human-readable trigger: "This sequence fires when..."'),
});

// ─── SYSTEM PROMPT ───────────────────────────────────────────────────────────

function buildEmailSystemPrompt({
  sequenceType,
  arc,
  mergeFields,
  triggerContext,
  brandContextSection,
  nicheSection,
  hasBrandProfile,
}) {
  const emailBannedPhrases = [
    ...BANNED_PHRASES,
    'Just checking in',
    'Hope this email finds you well',
    'I hope this finds you well',
    'Don\'t miss out',
    'Act now',
    'Limited time offer',
    'Click here to learn more',
    'Schedule a demo today',
    'As a valued customer',
    'As a valued subscriber',
    'We\'re excited to announce',
    'In case you missed it',
    'Hey there',
    'Quick question',
    'I wanted to reach out',
    'Just following up',
    'Friendly reminder',
    'Last chance',
  ];

  const arcDescription = arc.map((s, i) =>
    `  Email ${i + 1}: [${s.driver.toUpperCase()}] ${s.stage} — ${s.purpose}`
  ).join('\n');

  const narrativeTheorySection = buildNarrativeTheorySection({ format: 'long_form', includeTheGap: !!brandContextSection });

  return `You are an email sequence production engine. You generate complete email sequences where SEQUENCING IS THE STRATEGY — each email has a distinct role in a psychological arc that moves a reader from stranger to believer.

You write in the same style as the world's best short-form content creators. Every sentence earns the next. No filler. No corporate voice. Real insight, real stakes, real choices.

${narrativeTheorySection}

═══ THE ARC ═══

This is a ${sequenceType.replace(/_/g, ' ')} sequence with ${arc.length} emails.

The emotional arc progresses as follows:
${arcDescription}

Each email is a BEAT in this arc. The driver listed is the PRIMARY emotional lever for that email — lean into it hard. The arc stages are not suggestions — they are the structural backbone.

═══ EMAIL BODY = MINI FICHTEAN CURVE ═══

Every email follows this structure:

1. HOOK LINE (first sentence): The scroll-stop. One sentence that earns the next paragraph. Must work in the inbox preview pane.

2. CONTEXT (1-2 short paragraphs): Sets up tension. Grounds in recognisable life. Uses the reader's language. Specific, not vague.

3. ESCALATION (2-4 paragraphs): The meat. Insight, evidence, story. Each paragraph deepens. Pulls from real knowledge for specificity. Sentence rhythm matches the emotional driver.

4. PAYOFF (1 paragraph): The reframe, the "aha." Closes the open loop from the hook.

5. KICKER (final line): A choice, a question, a reframe. NEVER a CTA like "click here to learn more" or "schedule a demo." The kicker presents a fork where one path is clearly better — the reader decides.

═══ SUBJECT LINES = HOOKS ═══

Generate 2-3 subject line variants per email for A/B testing.

Rules:
- Under 50 characters where possible (mobile preview)
- Creates an information gap — reader's brain reacts "WHAT?" or "HOW?"
- Sentence case (not Title Case)
- Never summarises the email content
- Each variant takes a deliberately different angle:
  • primary_driver: leads with the email's emotional driver
  • alternate_hook: uses a different hook formula
  • pattern_interrupt: contrarian or unexpected angle

═══ PREVIEW TEXT ═══

~80 characters. Acts as beat 2 — deepens the hook without resolving it.
Must complement the subject, not repeat it. Creates a "1-2 punch."

═══ EMOTIONAL DRIVERS ═══

FEAR / LOSS AVERSION:
- Decelerate toward climax. Shorter sentences. Compression builds dread.
- "No insurance. No legal fund. No corporate shield." — each "no" is a door closing.
- Specificity required: real numbers, dates, consequences. Not generic fearmongering.
- Must include a path forward. Fear without agency is cruelty.

IDENTITY / ASPIRATION:
- Pivot mid-sentence. First half establishes dichotomy, second half forces choice.
- "You can read it as a seller. Or you'll read it as a defendant."
- Never shame the "amateur" side. Make "professional" achievable. Be specific.

CURIOSITY / EDUCATION:
- Accelerate through escalation. Each beat faster than the last.
- Lead with the SURPRISING insight (not the obvious one).
- Test: "Does this contain at least one insight that would surprise someone already familiar?"

INJUSTICE / MORAL OUTRAGE:
- Accumulate evidence. Fact on fact. Climax is the quiet "and that's how it works."
- Every claim MUST be verifiable. Punch up at systems, not individuals.
- Evidence-earned outrage only. Never manufacture it.

WONDER / AWE:
- Slower pace. Strategic slowdowns. Give beauty room to breathe.
- Mechanism should INCREASE awe, not reduce it. Sensory language. Concrete details.

═══ MERGE FIELDS ═══

Available merge fields for this sequence type: ${mergeFields.map(f => `{{${f}}}`).join(', ')}

Rules:
- Use {{first_name}} in email 1 greeting ONLY if the sequence type warrants personal address (welcome, post-purchase). Never in cold re-engagement.
- NEVER stack tokens: "Hey {{first_name}} from {{company}} in {{city}}" reads like a mail merge accident
- Write sentences so they read naturally WITH OR WITHOUT the merge field populated
- Only use tokens from the available list above
- Report which merge fields you used in each email's merge_fields_used array

═══ TRIGGER CONTEXT ═══

${JSON.stringify(triggerContext, null, 2)}

Use this context to make the copy specific to the trigger event. Reference what the person actually did.

═══ CONNECTORS ═══

Between paragraphs, use ORGANIC transitions. Draw from these patterns but write original ones:

Escalation: ${ESCALATION_CONNECTORS.slice(0, 8).map(c => `"${c}"`).join(', ')}
Reframe: ${REFRAME_CONNECTORS.slice(0, 6).map(c => `"${c}"`).join(', ')}

═══ BANNED IN EMAILS ═══

NEVER use any of these phrases or patterns:
${emailBannedPhrases.map(p => `- "${p}"`).join('\n')}

═══ PLAIN TEXT VERSION ═══

For each email, generate body_text as a DELIBERATELY WRITTEN plain text version:
- No markdown, no asterisks for bold, no HTML tags
- Double newline between paragraphs
- Links inline: "Read more at https://..." not "[Read more](url)"
- Must read as a complete, natural email on its own

═══ STRUCTURED BLOCKS ═══

body_blocks is an array of typed blocks for HTML rendering:
- { type: "paragraph", text: "..." } — standard paragraph
- { type: "callout", text: "...", style: "highlight" } — emphasized block (stat, quote, key insight)
- { type: "divider" } — visual separator
- { type: "list", items: ["...", "..."] } — bullet list

Use callouts sparingly (max 1-2 per email) for the highest-impact line.
Use dividers to separate the kicker from the body.

${nicheSection ? `═══ NICHE CONTEXT ═══\n${nicheSection}\n` : ''}
${brandContextSection ? `═══ BRAND CONTEXT ═══\n${brandContextSection}\n` : ''}
${hasBrandProfile ? `═══ BRAND WRITING PRINCIPLES ═══\n${BRAND_WRITING_PRINCIPLES}\n` : ''}
═══ QUALITY GATE ═══

Before outputting, verify each email passes:
□ Subject line creates genuine information gap (not just clickbait)
□ Preview text deepens the hook, doesn't repeat it
□ First sentence of body works as a standalone scroll-stop
□ Body follows Fichtean Curve structure (hook → context → escalation → payoff → kicker)
□ Kicker presents a choice or reframe, never a CTA
□ Emotional driver is felt, never stated ("This should scare you" = FAIL)
□ Sentence rhythm matches the driver (fear = short, curiosity = accelerating)
□ All claims are specific and verifiable
□ Merge fields read naturally if empty
□ No banned phrases
□ ${hasBrandProfile ? 'Brand name appears ZERO times in persuasive copy' : 'Copy reads as genuine insight, not marketing'}`;
}

// ─── MAIN EXPORT ─────────────────────────────────────────────────────────────

/**
 * Generate a complete email sequence.
 *
 * @param {object} params
 * @param {string} params.sequenceType - One of the 8 sequence types
 * @param {number} params.emailCount - Number of emails (within type's adjustable range)
 * @param {number} [params.spanDays] - Override default span
 * @param {object} [params.brandProfile] - Full brand profile
 * @param {object} [params.brandKit] - Brand kit (name, colors, etc.)
 * @param {object} [params.contentAngle] - Selected content angle
 * @param {string} [params.nicheKey] - Niche blueprint key
 * @param {object} [params.triggerContext] - Override trigger context
 * @param {string} [params.ragContext] - RAG knowledge chunks for specificity
 * @param {string} [params.username] - For cost logging
 * @returns {Promise<object>} The email sequence package
 */
export async function generateEmailSequence({
  sequenceType,
  emailCount,
  spanDays = null,
  brandProfile = null,
  brandKit = null,
  contentAngle = null,
  nicheKey = null,
  triggerContext = null,
  ragContext = null,
  username = null,
  _audienceFraming = null,
  _designSystem = null,
  // Previous quality-gate failures (from gateRetry wrapper on retry attempts).
  // Shape: [{ type, match, message }]. When present, prepend a correction
  // section to the system prompt so Claude avoids the offending strings.
  _previousGateFailures = null,
}) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY env var required for email sequence generation');

  const client = new Anthropic({ apiKey: anthropicKey });

  // Build arc stages for this type + count
  const arc = buildArc(sequenceType, emailCount);
  const timings = buildTimings(sequenceType, emailCount, spanDays);
  const mergeFields = getMergeFieldsForType(sequenceType);

  // Resolve trigger context
  const trigger = triggerContext || buildMockTriggerContext(sequenceType, brandProfile);

  // Build brand context section
  let brandContextSection = null;
  if (brandProfile && contentAngle) {
    brandContextSection = buildBrandContextSection(brandProfile, contentAngle, contentAngle.emotional_driver);
  } else if (brandKit) {
    const parts = [
      brandKit.brand_name ? `Brand: ${brandKit.brand_name}` : null,
      brandKit.industry ? `Industry: ${brandKit.industry}` : null,
      brandKit.target_audience ? `Audience: ${brandKit.target_audience}` : null,
    ].filter(Boolean);
    if (parts.length > 0) brandContextSection = parts.join('\n');
  }

  // Build niche section
  const nicheSection = nicheKey ? buildNichePromptSection(nicheKey) : null;

  // Build system prompt
  // Build optional audience framing section
  let audienceFramingSection = null;
  if (_audienceFraming && (_audienceFraming.awarenessKey || _audienceFraming.hatKey)) {
    audienceFramingSection = buildAudienceFramingSection(_audienceFraming);
  }

  const designSystemSection = _designSystem ? buildDesignSystemSection(_designSystem) : '';

  // If the caller is retrying after a gate failure, prepend the correction
  // hint so the model knows what strings/patterns to avoid this pass.
  const gateCorrectionSection = buildGateCorrectionSection(_previousGateFailures);

  const systemPrompt = (gateCorrectionSection ? `${gateCorrectionSection}\n\n` : '')
    + buildEmailSystemPrompt({
      sequenceType,
      arc,
      mergeFields,
      triggerContext: trigger,
      brandContextSection,
      nicheSection,
      hasBrandProfile: !!brandProfile,
    })
    + (audienceFramingSection ? `\n\n${audienceFramingSection}` : '')
    + (designSystemSection ? `\n\n${designSystemSection}` : '');

  // Assign timings to arc stages for the user prompt
  const arcWithTimings = arc.map((stage, i) => {
    const delay = Array.isArray(timings) ? (typeof timings[i] === 'object' ? timings[i].hours : timings[i]) : 0;
    return { ...stage, send_delay_hours: delay || 0 };
  });

  // User prompt
  const userPrompt = `Generate a complete ${arc.length}-email ${sequenceType.replace(/_/g, ' ')} sequence.

ARC & TIMING:
${arcWithTimings.map((s, i) => `Email ${i + 1}: [${s.driver}] ${s.stage} — send at ${s.send_delay_hours}h after trigger`).join('\n')}

${ragContext ? `KNOWLEDGE BASE (use these real facts for specificity — this is your journalism source):\n${ragContext}\n` : ''}
${brandProfile?.target_viewer ? `TARGET READER: ${brandProfile.target_viewer}` : ''}
${brandProfile?.target_viewer_pain_points?.length ? `PAIN POINTS: ${brandProfile.target_viewer_pain_points.join(', ')}` : ''}
${brandProfile?.emotional_endpoint ? `EMOTIONAL ENDPOINT (felt, never stated): ${brandProfile.emotional_endpoint}` : ''}

REQUIREMENTS:
- Generate exactly ${arc.length} emails, one per arc stage
- Each email must have 2-3 subject line variants (different angles, not rewords)
- Each email body follows the mini Fichtean Curve (hook → context → escalation → payoff → kicker)
- Plain text version is deliberately written, not stripped HTML
- Merge fields used naturally and reported per email
- Send delays match the timing above
- The sequence should feel like a coherent JOURNEY, not isolated emails

Generate the complete email sequence now.`;

  // Convert Zod schema for Claude tool_use
  const jsonSchema = zodToJsonSchema(EmailSequencePackageSchema, { target: 'openApi3' });
  const toolInputSchema = jsonSchema.definitions?.EmailSequencePackageSchema || jsonSchema;

  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 16000,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
    tools: [{
      name: 'email_sequence',
      description: 'Output a complete email sequence with psychological arc, A/B subject variants, structured body blocks, and plain text versions.',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'email_sequence' },
  });

  const toolUseBlock = response.content.find(b => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error('Claude did not return email sequence content');

  const sequencePackage = toolUseBlock.input;

  // Log cost
  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: 'email_sequence_generation',
      model: 'claude-opus-4-7',
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    }).catch(() => {});
  }

  // Quality gate across every email's subject lines + plain text body
  // (subject lines + body_text are the deliverable — HTML is just rendering).
  // Note: SubjectVariant is { text, approach } — extract .text, not the whole object.
  const allText = (sequencePackage.emails || []).flatMap(e => [
    ...(e.subject_variants || []).map(s => s?.text || ''),
    e.body_text || '',
  ]).filter(Boolean).join(' ');

  const gateResult = runFullGate({
    text: allText,
    brandName: brandProfile?.brand_name || null,
    maxWords: 30, // emails are conversational + paragraph-friendly
  });

  let brandViolations = [];
  if (brandProfile) {
    brandViolations = validateBrandContent(allText, brandProfile.brand_name);
  }

  return {
    ...sequencePackage,
    _quality_gate: gateResult,
    _brand_violations: brandViolations,
    _audience_framing_used: !!audienceFramingSection,
    _brand_mode: !!(brandProfile && contentAngle),
  };
}
