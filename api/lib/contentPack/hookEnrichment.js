// api/lib/contentPack/hookEnrichment.js
//
// Fallback for legacy multiPassWriter scripts missing hook_variations[].
// One Sonnet 4.6 call (cheap), produces exactly 5 hooks, one per
// material_lead. Per contentPack-spec/03_HOOK_ENRICHMENT_INPUT_CONTRACT.md.

import Anthropic from '@anthropic-ai/sdk';
import { logCost } from '../costLogger.js';

const MODEL = 'claude-sonnet-4-6';

const HOOK_ENRICHMENT_SYSTEM_PROMPT = `You generate hook_variations for a multi-pass script that didn't carry them natively.

You are given a topic, the script's beats, the per-topic research_snapshot, the brand-level audience_summary, and a vocab_filters block. You produce EXACTLY 5 hooks, each with a different material_lead.

═══ MATERIAL LEAD ENUM (5 distinct leads required) ═══

  extreme_numeric_contrast    — two numbers that should not coexist (a small input → a catastrophic outcome)
  single_concrete_number      — one specific number in the audience's currency / unit
  named_entity_with_stakes    — a real, named person / company / case + a specific stake
  verbatim_audience_language  — a quote (≤25 words) pulled verbatim from forum_snippets / hat findings
  concrete_scenario           — a specific moment / scene the audience can picture in 2-3 seconds

Each variation MUST use a different lead. All 5 must appear.

═══ OPEN LOOP DISCIPLINE ═══

Every hook creates an information gap the reader is compelled to close. Pattern: contrast + specificity + withheld answer. Reject hooks that merely state the consequence.

Bad hook (gap closed):  "Insurance gaps cost sellers $40,000."
Good hook (gap open):   "A $400 policy. A $40,000 surprise."

═══ TRUTH DISCIPLINE ═══

No fabrication. Every concrete number, name, or quote must be sourced from beats[] or research_snapshot or audience_summary. Tag sources via source_refs[] (s:i / f:i / c:i / p:i / h:<hat>:i). When a hook draws from audience_summary without a specific finding ref, leave source_refs empty and explain the source in rationale.

═══ STYLE ═══

Hooks are register-NEUTRAL. The downstream rewriter applies the style register. Aim for 80-150 chars. No em-dashes (—). Use periods.

═══ VOCAB ═══

No forbidden_terms. No prohibited_phrases. Prefer preferred_terms when an alternative exists.

═══ EMIT ═══

Call the emit_hook_variations tool exactly once with EXACTLY 5 entries.`;

const HOOK_ENRICHMENT_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['hook_variations'],
  properties: {
    hook_variations: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['variation_index', 'material_lead', 'text', 'visual_prompts', 'source_beat', 'source_refs', 'rationale'],
        properties: {
          variation_index: { type: 'integer', minimum: 0, maximum: 4 },
          material_lead: { type: 'string',
            enum: ['extreme_numeric_contrast', 'single_concrete_number', 'named_entity_with_stakes',
                   'verbatim_audience_language', 'concrete_scenario'] },
          text: { type: 'string', minLength: 20, maxLength: 200 },
          visual_prompts: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
          source_beat: { type: 'string' },
          source_refs: {
            type: 'array',
            items: { type: 'string', pattern: '^(?:s|f|p|c):\\d+$|^h:(?:white|red|black|yellow|green|blue):\\d+$' }
          },
          rationale: { type: 'string', minLength: 10, maxLength: 200 }
        }
      }
    }
  }
};

/**
 * @param {object} args
 * @param {object} args.topic
 * @param {Array}  args.beats              - contentPack-shape beats (post-transform)
 * @param {object} [args.research_snapshot]
 * @param {object} [args.audience_summary]  - brand_profile.audience_research
 * @param {object} [args.vocab_filters]
 * @param {string|null} [args.anthropicKey]
 * @returns {Promise<Array>} hook_variations[]
 */
export async function runHookEnrichment({
  topic,
  beats,
  research_snapshot = null,
  audience_summary = null,
  vocab_filters = {},
  anthropicKey = null,
  username = null,
  workspaceRunId = null,
  topicIndex = null,
}) {
  const apiKey = anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('hookEnrichment: ANTHROPIC_API_KEY required');
  if (!topic?.title) throw new Error('hookEnrichment: topic.title required');
  if (!Array.isArray(beats) || beats.length === 0) throw new Error('hookEnrichment: beats required');

  const client = new Anthropic({ apiKey });

  // Trim research_snapshot per the brief.
  const trimmedResearch = research_snapshot
    ? {
        source_excerpts: (research_snapshot.source_excerpts || []).slice(0, 6).map((e) => ({
          ...e,
          full_text_cleaned: typeof e.full_text_cleaned === 'string' ? e.full_text_cleaned.slice(0, 900) : null,
        })),
        case_law:        (research_snapshot.case_law || []).slice(0, 8),
        forum_snippets:  (research_snapshot.forum_snippets || []).slice(0, 8),
        paa_questions:   (research_snapshot.paa_questions || []).slice(0, 8),
        market_signals:  research_snapshot.market_signals || null,
      }
    : null;

  const trimmedAudience = audience_summary
    ? {
        summary: audience_summary.summary || null,
        recommended_pairings: audience_summary.recommended_pairings || [],
        hats: Object.fromEntries(
          ['white','red','black','yellow','green','blue'].map((h) => [h, {
            coverage: audience_summary.hats?.[h]?.coverage || null,
            summary:  audience_summary.hats?.[h]?.summary || null,
            findings: (audience_summary.hats?.[h]?.findings || []).slice(0, 5),
          }])
        ),
      }
    : null;

  const userMessage = `# Topic
${JSON.stringify(topic, null, 2)}

# Beats (contentPack shape)
${JSON.stringify(beats, null, 2)}

# Research snapshot (trimmed)
${JSON.stringify(trimmedResearch, null, 2)}

# Audience summary (trimmed)
${JSON.stringify(trimmedAudience, null, 2)}

# Vocab filters
${JSON.stringify(vocab_filters, null, 2)}

═══ EMIT ═══
Call emit_hook_variations with exactly 5 entries, one per material_lead.`;

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 4000,
    system: [{ type: 'text', text: HOOK_ENRICHMENT_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'emit_hook_variations',
      description: 'Emit exactly 5 hook variations, one per material_lead, register-neutral.',
      input_schema: HOOK_ENRICHMENT_INPUT_SCHEMA,
    }],
    tool_choice: { type: 'tool', name: 'emit_hook_variations' },
  });
  const response = await stream.finalMessage();

  const usage = response.usage || {};
  if (username) {
    logCost({
      username,
      category: 'anthropic',
      operation: 'hook_enrichment',
      model: MODEL,
      input_tokens: usage.input_tokens || 0,
      output_tokens: usage.output_tokens || 0,
      cache_read_input_tokens: usage.cache_read_input_tokens || 0,
      cache_creation_input_tokens: usage.cache_creation_input_tokens || 0,
      metadata: { workspace_run_id: workspaceRunId, topic_index: topicIndex, topic_title: topic?.title?.slice(0, 160) },
    }).catch((err) => console.error('[hookEnrichment] logCost failed:', err?.message));
  }

  const toolUse = response.content.find((b) => b.type === 'tool_use');
  if (!toolUse) throw new Error(`hookEnrichment: no tool_use returned (stop_reason=${response.stop_reason})`);

  const out = toolUse.input?.hook_variations;
  if (!Array.isArray(out) || out.length !== 5) {
    throw new Error(`hookEnrichment: expected 5 hook_variations, got ${out?.length}`);
  }
  // Verify all 5 leads are distinct
  const leads = new Set(out.map((h) => h.material_lead));
  if (leads.size !== 5) {
    throw new Error(`hookEnrichment: 5 distinct material_leads required; got ${[...leads].join(',')}`);
  }
  return out;
}

export default { runHookEnrichment };
