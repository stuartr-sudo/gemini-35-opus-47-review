/**
 * Ad Brief format adapter for the Fichtean Writer.
 *
 * Produces hook candidates for a paid ad campaign brief. Unlike ad_copy.js
 * (which produces full per-platform copy), this produces a pool of distinct
 * hook options tagged by technique and emotional driver. The user picks one
 * as the approved hook; downstream ad_copy generation uses that hook as
 * the creative anchor for every platform variation.
 *
 * Signature matches the Fichtean Writer convention:
 *   _audienceFraming: { awarenessKey, hatKey, hatEvidence, brandDomain }
 *   emotionalDriver:  fear | identity | curiosity | injustice | wonder
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';
import { buildAudienceFramingSection } from '../core/deBonoSchwartz.js';
import { buildDriverSection } from '../core/emotionalDrivers.js';

const HookCandidate = z.object({
  text: z.string().describe('The hook line. 1-2 sentences, under 25 words. No CTA language. No brand name. Must contain a paradox, information gap, contradiction, or specificity signal.'),
  emotional_driver: z.enum(['fear', 'identity', 'curiosity', 'injustice', 'wonder']).describe('Primary driver this hook leans on'),
  hook_technique: z.string().describe('One of: paradox, information_gap, contradiction, named_enemy, forbidden_knowledge, before_after, quiet_confession, stat_shock, myth_bust, reframe'),
  platform_notes: z.record(z.string()).optional().describe('Optional per-platform adaptation notes, keyed by linkedin/google/meta'),
});

const AdBriefSchema = z.object({
  hook_candidates: z.array(HookCandidate).min(6).max(12),
  rationale: z.string().optional().describe('Brief note on how the set of hooks covers the strategic space'),
});

export async function generateAdBrief({
  campaign,
  brandContext = null,
  _audienceFraming = null,
  emotionalDriver = null,
  narrativeArc = null,
  contentAngle = null,
  creativeDirection = null,
  hookCandidateCount = 8,
  username = null,
}) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY env var required for ad brief generation');

  const client = new Anthropic({ apiKey: anthropicKey });

  const audienceFramingSection = _audienceFraming?.awarenessKey || _audienceFraming?.hatKey
    ? buildAudienceFramingSection(_audienceFraming)
    : '';

  const driverSection = emotionalDriver ? buildDriverSection(emotionalDriver) : '';

  const systemPrompt = `You are an ad copywriting director. Produce ${hookCandidateCount} distinct hook candidates for a paid ad campaign brief.

═══ THE FICHTEAN MICRO-HOOK ═══

Every hook you write must contain narrative tension — a paradox, a contradiction, an information gap, or a specificity signal that stops the scroll. "Your raise costs you money." "73% of teams skip this step." "The safest investment destroyed $2.1T." Stock phrases and hedging never stop the scroll.

═══ CONSTRAINTS ═══

- 1-2 sentences, under 25 words each
- No CTA language ("sign up now", "click here", "learn more") — hooks are narrative, not imperative
- No brand name in the hook text — brand identity is conveyed by context, not product placement
- Each hook MUST use a different hook_technique. Techniques include: paradox, information_gap, contradiction, named_enemy, forbidden_knowledge, before_after, quiet_confession, stat_shock, myth_bust, reframe
- Avoid AI clichés: "unlock", "elevate", "empower", "game-changer", "revolutionary", "seamlessly", "cutting-edge"
- No hedging: "some", "perhaps", "might", "could be", "often"
${driverSection}
${audienceFramingSection}
${narrativeArc ? `\n═══ NARRATIVE ARC: ${narrativeArc.toUpperCase()} ═══\nShape the set of hooks to echo this arc's rhythm.\n` : ''}

Produce exactly ${hookCandidateCount} hook candidates, each with a distinct technique.`;

  const userParts = [
    `Campaign: ${campaign.name}`,
    `Objective: ${campaign.objective}`,
    `Product/Service: ${campaign.product_description}`,
    campaign.landing_url ? `Landing page: ${campaign.landing_url}` : null,
    `Platforms: ${(campaign.platforms || []).join(', ')}`,
    brandContext || null,
    contentAngle ? `\nCONTENT ANGLE: ${contentAngle.name}\n${contentAngle.description || ''}` : null,
    creativeDirection ? `\nUSER CREATIVE DIRECTION:\n${creativeDirection}` : null,
  ].filter(Boolean);

  const userMessage = userParts.join('\n') + `\n\nGenerate ${hookCandidateCount} hook candidates now. Each must use a different technique. Each must contain real tension.`;

  const jsonSchema = zodToJsonSchema(AdBriefSchema, { target: 'openApi3' });
  const toolInputSchema = jsonSchema.definitions?.[Object.keys(jsonSchema.definitions || {})[0]] || jsonSchema;

  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 4096,
    system: systemPrompt,
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'ad_brief',
      description: 'Output hook candidates for an ad brief with distinct techniques and emotional drivers.',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'ad_brief' },
  });

  const toolUseBlock = response.content.find(b => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error('Claude did not return ad brief');

  const result = toolUseBlock.input;

  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: 'ads_generate_brief',
      model: 'claude-opus-4-7',
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
    }).catch(() => {});
  }

  return {
    ...result,
    _format: 'ad_brief',
    _model: 'claude-opus-4-7',
  };
}

export default { generateAdBrief };
