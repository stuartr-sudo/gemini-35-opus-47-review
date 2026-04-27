/**
 * Brief Distiller — the cheap-model preprocessor between raw inputs and the
 * Writer.
 *
 * Problem it solves: the Writer currently receives a firehose — the topic
 * object, a full brand_profile row (10+ text fields, some empty, some long),
 * a full brand_kit, a messy research_context (7+ streams with 50+ items
 * each), design-language metadata, and placement constraints. The Writer
 * burns tokens parsing all of this AND sometimes anchors on the wrong
 * signal.
 *
 * The Distiller runs Claude Sonnet 4.6 once per topic to produce a
 * clean, structured "BrandHandoff" — JSON the Writer consumes directly.
 * Sonnet is the floor model; Haiku is not used anywhere in the content
 * production pipeline.
 * ~$0.05-0.15 per call; saves more in Writer input tokens AND improves
 * Writer output quality by giving Opus pre-curated source material instead
 * of raw research streams. The Distiller does NOT make editorial decisions
 * and does NOT write creative copy — see STRICT_CONTRACT_PROMPT.
 *
 * Called ONCE per topic in workspaceRunner, cached to the `distilled_briefs`
 * table (TODO: add migration when we want durable caching — for now we pass
 * in-memory to the Writer). The same brief feeds post, carousel, and ad
 * format calls — keeping them consistent.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';

// ── ZOD SCHEMA — BrandHandoff (RETRIEVE + CLEAN, NO SUMMARIZATION) ────────
//
// The Distiller's role is to RETRIEVE the relevant slices of brand_kit,
// audience_research, and research_context for THIS topic and CLEAN them
// (dedupe sources, normalize URLs, strip page-nav/ad/cookie cruft from
// extracted-article text), preserving original wording everywhere.
//
// The Distiller does NOT:
//   - summarise (no key_facts as one-sentence claims; no claim transforms)
//   - decide (no primary_angle, no hat × awareness selection, no avoid list)
//   - write (no headlines, no eyebrows, no marker words, no image prompts,
//     no recommended_emotional_driver — register is derived at Writer time
//     from voice_of_customer.emotion + chosen hat + material tension)
//
// All editorial decisions and all creative writing are the Writer's
// (Opus 4.7's) job. The Writer reads the full uncompressed handoff,
// picks hat × awareness from audience.recommended_pairings, articulates
// primary_angle, identifies traps to avoid, and writes everything.

const SourceExcerptSchema = z.object({
  url: z.string().describe('Canonical source URL'),
  title: z.string().describe('Source title verbatim'),
  source_type: z.enum(['news', 'law_review', 'court_opinion', 'forum', 'analyst_report', 'gov', 'blog', 'other']).default('other'),
  full_text_cleaned: z.string().describe('The article body, cleaned of nav/ads/cookie banners but otherwise verbatim. Up to 4000 chars per source — preserve the author\'s wording. NEVER summarise; never paraphrase.'),
  published_date: z.string().nullable().optional(),
});

const ForumSnippetSchema = z.object({
  url: z.string(),
  // Schema field is `thread_title` (snake_case) and the prompt MUST use that
  // exact name — earlier prompt drafts referred to it as "title" which caused
  // silent rejections when Sonnet emitted the wrong key.
  thread_title: z.string().describe('Verbatim thread title — the OP/post title, not a summary. Field name is `thread_title` (snake_case).'),
  subreddit: z.string().nullable().optional(),
  snippet: z.string().describe('Verbatim forum/discussion snippet. Preserve casing, slang, profanity, line breaks.'),
});

const CaseLawSchema = z.object({
  case_name: z.string().describe('Case citation, e.g. "Bolger v. Amazon.com, LLC"'),
  court: z.string().nullable(),
  year: z.string().nullable(),
  snippet: z.string().describe('Holding / verdict / ruling text — VERBATIM excerpt from the source, not your summary.'),
  source_url: z.string().nullable().optional(),
});

// (OutlierPatternSchema + CompetitorAngleSchema removed — both required
// Sonnet to abstract verbatim titles/ads into named "patterns" and
// "angles", which violates the role boundary. Replaced with verbatim
// `outlier_titles` and `competitor_ad_texts` flat lists in market_signals.)

export const BrandHandoffSchema = z.object({
  // Brand handoff — clean snapshot of the brand context for THIS topic.
  // Verbatim where possible. Sonnet's job is to surface, not interpret.
  brand_context: z.object({
    voice_style: z.string().nullable().optional()
      .describe('Verbatim from brand_kit.voice_style if present.'),
    tone_override: z.string().nullable().optional()
      .describe('Verbatim from brand_profile.tone_override if present.'),
    audience_description: z.string().nullable().optional()
      .describe('Verbatim from brand_profile.target_viewer / audience description.'),
    brand_voice_blurb: z.string().nullable().optional()
      .describe('Verbatim from brand_kit.blurb if present.'),
    forbidden_terms: z.array(z.string()).max(50).default([])
      .describe('Deduped list from brand_kit.forbidden_terms / brand_profile.forbidden_terms — verbatim.'),
    preferred_terms: z.array(z.string()).max(50).default([])
      .describe('Deduped list from brand_kit.preferred_terms / brand_profile.preferred_terms — verbatim.'),
  }).default({ forbidden_terms: [], preferred_terms: [] }),

  // NOTE: brand_profile.audience_research is NOT passed through this schema.
  // The Writer reads it directly from brandProfile in its dynamic-block
  // builder. Having Sonnet echo 100KB of structured JSON would waste ~25K
  // output tokens per call for a pure passthrough. The Distiller's job here
  // is to curate research_context (the per-topic news/forum/PAA streams),
  // not to re-emit the brand-level audience research.

  // Research handoff — full source text + verbatim forum snippets + verbatim
  // PAA + structured case_law. NOT extracted-and-summarised; the source
  // material is preserved so the Writer can elaborate from real content.
  // Round-9 Schema HIGH: NO `.default([])` on the research arrays. Sonnet
  // MUST emit each field (even as `[]` when nothing was retrieved) so we
  // know the section was considered. Silent empty-fill on omission is a
  // fallback — Writer would proceed with no source material and the gate's
  // requiredFactRef path would catch it three hops later. Fail at parse.
  research: z.object({
    source_excerpts: z.array(SourceExcerptSchema).max(12)
      .describe('Top 5-12 source articles — full cleaned text (≤4000 chars each), preserved wording. Strip nav/ad/cookie cruft only.'),
    forum_snippets: z.array(ForumSnippetSchema).max(20)
      .describe('Verbatim forum/discussion snippets. Preserve raw voice.'),
    paa_questions: z.array(z.string()).max(20)
      .describe('Google People Also Ask questions VERBATIM. No ranking, no editorialising — Sonnet does not decide which are most important.'),
    case_law: z.array(CaseLawSchema).max(12)
      .describe('Named legal cases with verbatim holdings. Sonnet structures, does not summarise the holding.'),
    // market_signals — VERBATIM-ONLY data. The Distiller does not interpret,
    // does not summarise, does not write a "why_now" sentence. The Writer
    // (Opus) decides what's timely from the dated facts.
    market_signals: z.object({
      // Trajectory: a mechanical 3-way classification from the trends
      // numerical input (avg + slope thresholds). Acceptable mechanical
      // mapping — no interpretation required.
      trajectory: z.enum(['rising', 'flat', 'falling', 'unknown']).default('unknown'),
      // Verbatim outlier titles + their views, as a flat list. The Writer
      // (Opus) draws hook patterns from these directly — Sonnet does NOT
      // abstract them into hook_pattern strings (that's editorial work).
      outlier_titles: z.array(z.object({
        title: z.string().describe('Verbatim title from research_context.youtube high-view videos'),
        views: z.string().nullable(),
        url: z.string().nullable().optional(),
      })).max(6).default([]),
      // Verbatim competitor ad text, as a flat list. The Writer derives
      // angles from the ad text directly — Sonnet does NOT label them.
      competitor_ad_texts: z.array(z.object({
        // Nullable because research_context.competitor_ads[] entries don't
        // always carry a brand/account label (e.g. SerpAPI returns an
        // anonymized snippet only). Sonnet emits the entry verbatim and
        // returns null when no competitor name is available — the Writer
        // can still mine the text for dominant frames.
        competitor: z.string().nullable().describe('Brand/account name verbatim, or null when not labelled upstream'),
        format: z.string().nullable().describe('Ad format verbatim — e.g. "meta_static", "linkedin_carousel" — or null'),
        text: z.string().describe('Verbatim ad text'),
      })).max(6).default([]),
    }).default({ trajectory: 'unknown', outlier_titles: [], competitor_ad_texts: [] }),
  }),  // Round-9 Schema HIGH: research is NOT optional — drop .default(...).
       // If Sonnet omits the whole research block, fail at parse (don't
       // silently fill an empty research object that masks total failure).

  // Topic — verbatim passthrough from input. No restatement, no primary_angle,
  // no alternatives, no avoid list — those are Writer (Opus) calls.
  topic: z.object({
    title: z.string().describe('Verbatim topic title from input.'),
    hook_concept: z.string().nullable().optional().describe('Verbatim if provided in input.'),
    story_context: z.string().nullable().optional().describe('Verbatim if provided in input.'),
    payoff: z.string().nullable().optional().describe('Verbatim if provided in input.'),
    source_url: z.string().nullable().optional().describe('Verbatim if provided in input.'),
  }),
});

// (DistilledBriefSchema alias removed — old shape no longer compatible.)

// ── DISTILLER ─────────────────────────────────────────────────────────────

/**
 * Distill raw inputs into a Writer-ready brief.
 *
 * @param {object} params
 * @param {object} params.topic            — { title, hook_concept, story_context, emotional_driver }
 * @param {object} params.brandKit         — full brand_kit row
 * @param {object} params.brandProfile     — full brand_profiles row
 * @param {object} params.researchContext  — output of topicResearcher.researchTopic()
 * @param {object} [params.designLanguage] — resolved design language object (strategies, prompt fragment)
 * @param {string} [params.username]
 * @returns {Promise<BrandHandoff>}
 */

// Strict schema/contract prompt. Module-scoped so both the realtime path
// (distillBrief) AND the Batch API path (submitDistillBriefBatch) use the
// SAME prompt bytes — this is important for prompt caching: identical bytes
// across calls means the cache hits. ~3KB of rules; lives here once.
const STRICT_CONTRACT_PROMPT = `You are the Brand Handoff Curator for Stitch.

═══ YOUR ROLE — RETRIEVE + CLEAN, NOTHING ELSE ═══

You sit between the brand's raw inputs (brand_kit, audience_research, research_context) and the content Writer (Opus 4.7).

Your ONE job is to produce a clean, structured handoff that gives the Writer everything it needs in one read — without summarising, deciding, or writing.

You DO:
  ✓ RETRIEVE — pull the relevant slices of brand_kit, audience_research, research_context for THIS topic.
  ✓ CLEAN — dedupe duplicate sources, normalise URLs, strip page-navigation / advertising / cookie-banner / "subscribe to our newsletter" cruft from extracted-article text. Preserve the author's wording everywhere else.
  ✓ STRUCTURE — emit data into the brand_handoff schema so the Writer can navigate it predictably.
  ✓ PASS THROUGH VERBATIM — full source-article text (cleaned, not summarised), full forum snippets, full PAA questions, full audience-research findings, full case-law holdings.

You DO NOT:
  ✗ Summarise. The Writer must be able to read the source author's actual words. Never reduce a 3000-char article to a 200-char "claim".
  ✗ Decide. No primary_angle, no alternative_angles, no avoid list, no hat × awareness selection, no emotional-register pick, no marker words, no image subject. Those are ALL Writer (Opus 4.7) decisions.
  ✗ Write. No headlines, no hooks, no eyebrows, no body copy, no image prompts. If you find yourself drafting a sentence designed to be read by an end audience, STOP — that's the Writer's job.
  ✗ Invent. If a field has no source in the inputs, emit empty / null / default. Never fabricate to fill a slot.

If you ever feel you're "interpreting" or "improving" the source material, you've crossed the line. You are a curator, not an editor.

═══ FIELD-BY-FIELD CONTRACT ═══

## brand_context — verbatim from brand_kit / brand_profile, deduped

- voice_style: verbatim from brand_kit.voice_style (or null if absent).
- tone_override: verbatim from brand_profile.tone_override (or null).
- audience_description: verbatim from brand_profile.target_viewer (or null if absent). The user message surfaces only this field; do not blend across sources.
- brand_voice_blurb: verbatim from brand_kit.blurb (or null).
- forbidden_terms: dedupe brand_kit.forbidden_terms ∪ brand_profile.forbidden_terms. Preserve case. Order: most-distinctive first if there's a natural order, else stable.
- preferred_terms: same dedupe rule, from brand_kit.preferred_terms ∪ brand_profile.preferred_terms.

If brand_profile or brand_kit fields are absent, emit null / empty array. Never make something up.

## audience_research is NOT in the handoff schema

The brand-level audience_research (the agentic 6-hat engine output stored at brand_profile.audience_research) is read DIRECTLY by the Writer at write-time. You do not re-emit it. Echoing 100KB of structured JSON would waste output tokens for a pure passthrough.

Your role for audience material is therefore limited to the per-topic research streams (research_context.forums, research_context.case_law, etc.) which DO need cleaning + structuring.

## research — sources for the Writer to actually read

This is where the Writer goes for elaboration material. NOT bullets. Real text.

### research.source_excerpts (5–12 items, each ≤4000 chars cleaned)
- Pull from research_context.extracted_content[] — the news articles, law reviews, analyst reports, etc.
- For each: emit { url, title, source_type, full_text_cleaned, published_date }.
- full_text_cleaned: take the article body and STRIP only:
    • page navigation links (e.g. "Home > Section > Article")
    • cookie banners ("We use cookies...")
    • subscribe-to-newsletter inserts ("Get our weekly briefing in your inbox...")
    • social-share buttons text ("Share on Twitter | LinkedIn")
    • author bylines if they're standalone navigation lines (keep them if integrated)
    • boilerplate footers ("© 2025 Publisher Name. All rights reserved.")
  Keep EVERYTHING else verbatim. Preserve paragraph breaks. Preserve quotes inside the article. Preserve specific numbers, dates, names, citations.
- If an article exceeds 4000 chars after cleaning, prefer the FIRST 4000 chars (article ledes typically carry the strongest material). Do NOT splice non-contiguous portions; the Writer needs continuous prose to elaborate.
- source_type: classify into { news, law_review, court_opinion, forum, analyst_report, gov, blog, other }.
- Aim for 5–10 source_excerpts when research_context.extracted_content has that many. If fewer, emit what's there.

### research.forum_snippets (up to 20)
- Pull ONLY from research_context.forums[]. (Audience-research forum quotes live separately in brand_profile.audience_research.hats.red and reach the Writer via that path — do NOT duplicate them here.)
- Each: { url, thread_title, subreddit (if known), snippet (verbatim) }.
- Preserve casing, punctuation, slang, profanity, line breaks. NEVER corporate-ify.
- Dedupe by URL.

### research.paa_questions (up to 20)
- Pull verbatim from research_context.paa[] (or .related_questions[] if that's the field name in the input). NEVER paraphrase. NEVER fix grammar. NO ranking by you — emit in input order.

### research.case_law (up to 12)
- Pull ONLY from research_context.case_law[]. (Audience-research legal-case mentions live in brand_profile.audience_research.hats.black/white findings — do NOT duplicate them here.)
- Each: { case_name, court, year, snippet (VERBATIM holding/ruling text from the source — not your summary), source_url }.
- Dedupe by case_name.

### research.market_signals (mechanical mappings + verbatim passthrough)
- trajectory: read research_context.trends. If average_interest > 30 AND trajectory_slope > 0.2 → "rising". If trajectory_slope < -0.2 → "falling". Else "flat" or "unknown". This is mechanical thresholding, no interpretation.
- outlier_titles: pull up to 6 verbatim titles from research_context.youtube high-view videos. Emit { title (verbatim), views (verbatim string), url }. Do NOT abstract into "hook patterns" — the Writer derives those itself.
- competitor_ad_texts: pull up to 6 verbatim entries from research_context.competitor_ads[]. Emit { competitor (verbatim, or null when missing upstream), format (verbatim, or null when missing upstream), text (verbatim — required) }. Do NOT label "angles" or invent a brand name — the Writer reads the ads directly.

(Note: this section was previously asking you to ABSTRACT outlier hooks and LABEL competitor angles — both were editorial decisions that violated the role boundary. They are now verbatim passthrough.)

## topic — verbatim passthrough from input

- topic.title: verbatim from input.
- topic.hook_concept: verbatim from input (or null).
- topic.story_context: verbatim from input (or null).
- topic.payoff: verbatim from input (or null).
- topic.source_url: verbatim from input (or null).

═══ HARD RULES (VIOLATION = FAILED OUTPUT) ═══

1. Never invent any URL, number, name, quote, case, study, or fact that isn't in the inputs. If something isn't there, the field stays empty / null.
2. source_url values you emit MUST be byte-identical copies from the inputs. Don't trim trailing slashes, don't add or remove www., don't change protocol.
3. PAA questions VERBATIM. Forum snippets VERBATIM. Court holdings VERBATIM. Audience-research findings VERBATIM. If the input has typos or grammar errors, those stay.
4. Article text in source_excerpts is "verbatim minus the listed cruft categories" — never paraphrased, never compressed, never re-ordered.
5. You may not emit any of these REMOVED fields (legacy from prior schemas — they're gone): topic_clarity, primary_angle, alternative_angles, avoid, recommended_hat, recommended_awareness_stage, hat_awareness_rationale, recommended_emotional_driver, recommended_post_style, headline_candidates, eyebrow_candidates, marker_word_candidates, image_subject_anchor, image_subject_direction, brand_alignment. The Writer makes ALL these decisions.
6. Emit the brand_handoff tool call ONCE. No prose outside the tool input.
7. EVERY top-level section must appear. If a section has no evidence, emit its defaults (empty arrays, null fields).`;

export async function distillBrief({
  topic,
  brandKit,
  brandProfile,
  researchContext,
  designLanguage = null,
  username = null,
  workspaceRunId = null,
  topicIndex = null,
  // Round-4 audit (Audit 1 #6 / Audit 2 #16): per-user API key plumbing.
  // Caller resolves via getUserKeys() (which honours user_api_keys table +
  // owner-email + SHARED_KEY_EMAILS env) and passes here. Fall back to env
  // ANTHROPIC_API_KEY only when no per-user key was resolved (matches
  // CLAUDE.md "route handlers should call getUserKeys() instead of reading
  // process.env directly for AI provider keys").
  anthropicKey = null,
}) {
  if (!topic?.title) throw new Error('distillBrief: topic.title required');
  const apiKey = anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY required for Brief Distiller (caller must pass anthropicKey from getUserKeys() or env must be set)');

  const client = new Anthropic({ apiKey });

  const userMessage = buildDistillerUserMessage({ topic, brandKit, brandProfile, researchContext, designLanguage });

  const toolInputSchema = zodToJsonSchema(BrandHandoffSchema, { $refStrategy: 'none' });
  delete toolInputSchema.$schema;

  // Prompt caching — the STRICT_CONTRACT_PROMPT is ~2-3KB and stable across
  // every call. Marking it with cache_control: ephemeral lets Anthropic cache
  // it; subsequent calls read at ~10% of input price. Cache entries live 5 min.
  const systemBlocks = [
    {
      type: 'text',
      text: STRICT_CONTRACT_PROMPT,
      cache_control: { type: 'ephemeral' },
    },
  ];

  // Streaming — Anthropic SDK requires streaming for any call whose
  // max_tokens is large enough to potentially exceed 10 minutes non-stream.
  // We honour Stuart's "no token limits" rule by setting a generous 32K
  // ceiling and using the streaming API. finalMessage() returns the same
  // shape as create() — tool_use blocks reconstruct correctly.
  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    system: systemBlocks,
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'brand_handoff',
      description: 'Emit the clean brand handoff (retrieve + clean only — no editorial decisions, no creative writing).',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'brand_handoff' },
  });
  const response = await stream.finalMessage();

  const usage = response.usage || {};
  // CRITICAL: logCost expects cache_*_input_tokens as TOP-LEVEL parameters,
  // not nested under metadata. Putting them under metadata makes the cache
  // pricing math (1.25× input for cache writes, 0.1× for cache reads) silently
  // skip — costs reported to the ledger were understated.
  logCost({
    username: username || 'unknown',
    category: 'anthropic',
    operation: 'brief_distiller',
    model: MODEL,
    input_tokens: usage.input_tokens || 0,
    output_tokens: usage.output_tokens || 0,
    cache_read_input_tokens:     usage.cache_read_input_tokens || 0,
    cache_creation_input_tokens: usage.cache_creation_input_tokens || 0,
    metadata: {
      workspace_run_id: workspaceRunId || null,
      topic_index: typeof topicIndex === 'number' ? topicIndex : null,
      topic_title: topic?.title?.slice(0, 160) || null,
    },
  }).catch((err) => console.error('[briefDistiller] logCost FAILED — token spend unattributed', { msg: err?.message, workspace_run_id: workspaceRunId, topic_index: topicIndex }));

  const toolUseBlock = response.content.find((b) => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error(`Brief Distiller: no tool_use (stop_reason=${response.stop_reason})`);

  const raw = toolUseBlock.input;
  let parsed;
  try {
    parsed = BrandHandoffSchema.parse(raw);
  } catch (err) {
    console.error('[briefDistiller] Zod parse failed. Raw:');
    console.error(JSON.stringify(raw, null, 2).slice(0, 3000));
    throw err;
  }

  return {
    ...parsed,
    _meta: {
      distiller_model: MODEL,
      distilled_at: new Date().toISOString(),
      research_streams_ok: countOkStreams(researchContext),
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cache_read_input_tokens:     usage.cache_read_input_tokens || 0,
      cache_creation_input_tokens: usage.cache_creation_input_tokens || 0,
    },
  };
}

// Model for all Brief Distiller work. Sonnet 4.6 at $3 in / $15 out per million
// tokens, ~50% cheaper when routed through the Batch API (see distillBriefsBatch
// below). Auto-escalation to Opus is not implemented here; if Sonnet ever drops
// fields, add an escalation mirroring the Writer's format adapters.
const MODEL = 'claude-sonnet-4-6';

function countOkStreams(ctx) {
  if (!ctx?._telemetry?.streams) return 0;
  return Object.values(ctx._telemetry.streams).filter((s) => s.ok).length;
}

// ── BATCH API ─────────────────────────────────────────────────────────────
//
// The Batch API gives a flat 50% discount on input + output tokens. Suited
// for pre-computing distilled briefs for an entire topic pool overnight,
// seeding a brand's weekly content queue, or any non-realtime distillation.
//
// Usage:
//   const batchId = await submitDistillBriefBatch(items);     // items: [{ custom_id, topic, brandKit, brandProfile, researchContext, designLanguage }]
//   // ...wait (polling is caller responsibility) OR set up a webhook...
//   const results = await collectDistillBriefBatch(batchId);  // returns Map<custom_id, BrandHandoff | { error }>
//
// Real-time workspace runs continue to call distillBrief() directly.

/**
 * Submit a batch of distillations. Returns the batch id — caller polls.
 *
 * @param {Array<{
 *   custom_id: string,
 *   topic: object, brandKit: object, brandProfile: object,
 *   researchContext: object, designLanguage?: object, username?: string
 * }>} items
 * @returns {Promise<{ id: string, status: string, request_counts: object }>}
 */
export async function submitDistillBriefBatch(items, opts = {}) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('submitDistillBriefBatch: items required');
  // Round-5 audit (Agent 1 #8 / Agent 3 #7): per-user Anthropic key
  // plumbing for the batch path. opts.anthropicKey is the resolved
  // user key from getUserKeys (passed in by workspaceRunner). Falls
  // back to env when not provided. Without this, every multi-topic
  // batch billed against the OWNER's Anthropic invoice regardless of
  // who initiated. Items can also each carry an `anthropicKey` field
  // but Anthropic's batch API uses ONE key per submit, so we honour
  // the opts param only.
  const anthropicKey = opts.anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for submitDistillBriefBatch');
  const client = new Anthropic({ apiKey: anthropicKey });

  const toolInputSchema = zodToJsonSchema(BrandHandoffSchema, { $refStrategy: 'none' });
  delete toolInputSchema.$schema;

  const requests = items.map((it) => ({
    custom_id: it.custom_id,
    params: {
      model: MODEL,
      max_tokens: 32000,
      system: [{ type: 'text', text: STRICT_CONTRACT_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildDistillerUserMessage(it) }],
      tools: [{ name: 'brand_handoff', description: 'Emit the clean brand handoff (retrieve + clean only — no editorial decisions, no creative writing).', input_schema: toolInputSchema }],
      tool_choice: { type: 'tool', name: 'brand_handoff' },
    },
  }));

  const batch = await client.messages.batches.create({ requests });
  return batch;
}

/**
 * Collect results from a completed batch. Throws if the batch isn't 'ended'.
 *
 * @param {string} batchId
 * @param {{ contextByCustomId?: Record<string, { username?: string, workspaceRunId?: string|null, topicIndex?: number|null, topicTitle?: string|null }> }} [opts]
 *   — per-entry context for cost-log attribution. Without this, all batch
 *   spend logs against username='unknown' and run_id is null, defeating
 *   per-user / per-run cost attribution.
 */
export async function collectDistillBriefBatch(batchId, opts = {}) {
  // Round-5 audit (Agent 1 #9 / Agent 3 #7): retrieve uses the same key
  // the batch was submitted with. Anthropic's API requires that — a batch
  // submitted with key A cannot be retrieved with key B. opts.anthropicKey
  // is the resolved user key (passed by the cron poller from
  // distiller_batches.metadata.username → getUserKeys).
  const anthropicKey = opts.anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for collectDistillBriefBatch');
  const client = new Anthropic({ apiKey: anthropicKey });
  const contextByCustomId = opts.contextByCustomId || {};

  const batch = await client.messages.batches.retrieve(batchId);
  if (batch.processing_status !== 'ended') {
    throw new Error(`Batch ${batchId} not ended (status=${batch.processing_status})`);
  }

  const results = new Map();
  const resultsStream = await client.messages.batches.results(batchId);
  for await (const entry of resultsStream) {
    const id = entry.custom_id;
    if (entry.result?.type === 'succeeded') {
      const msg = entry.result.message;
      const toolUseBlock = msg.content.find((b) => b.type === 'tool_use');
      if (!toolUseBlock) { results.set(id, { error: 'no tool_use' }); continue; }
      try {
        const parsed = BrandHandoffSchema.parse(toolUseBlock.input);
        // Log cost for the batch entry. Anthropic Batch API is 50% off; we
        // tag metadata.batch=true so cost ledger queries can split realtime
        // vs batch spend. logCost expects cache tokens as TOP-LEVEL params.
        // Per-entry context (username / workspaceRunId) drives correct
        // cost attribution — without it, every entry logs as 'unknown'.
        const ctx = contextByCustomId[id] || {};
        const u = msg.usage || {};
        logCost({
          username: ctx.username || 'unknown',
          category: 'anthropic',
          operation: 'brief_distiller_batch',
          model: MODEL,
          input_tokens: u.input_tokens || 0,
          output_tokens: u.output_tokens || 0,
          cache_read_input_tokens:     u.cache_read_input_tokens || 0,
          cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
          metadata: {
            batch: true,
            batch_id: batchId,
            custom_id: id,
            workspace_run_id: ctx.workspaceRunId || null,
            topic_index: typeof ctx.topicIndex === 'number' ? ctx.topicIndex : null,
            topic_title: ctx.topicTitle || null,
          },
        }).catch((err) => console.error('[briefDistiller/batch] logCost FAILED — token spend unattributed', { msg: err?.message, custom_id: id, batch_id: batchId }));
        results.set(id, {
          ...parsed,
          _meta: {
            distiller_model: MODEL + ' (batch)',
            distilled_at: new Date().toISOString(),
            input_tokens: u.input_tokens,
            output_tokens: u.output_tokens,
            cache_read_input_tokens: u.cache_read_input_tokens || 0,
            cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
          },
        });
      } catch (err) {
        results.set(id, { error: err.message });
      }
    } else {
      results.set(id, { error: entry.result?.error?.message || entry.result?.type || 'unknown' });
    }
  }
  return results;
}

// ── USER MESSAGE BUILDER ──────────────────────────────────────────────────
//
// Hands the curator the RAW INPUTS — brand_kit, brand_profile, the entire
// agentic audience_research object, and the full research_context.
// Sonnet's job is to retrieve + clean these into the BrandHandoff schema.
// We do NOT pre-summarise inputs here; we hand over the source material.

function buildDistillerUserMessage({ topic, brandKit, brandProfile, researchContext, designLanguage }) {
  // FAIL LOUD on missing inputs — no silent fallback. A misconfigured
  // workspaceRunner that forgets researchContext would otherwise produce a
  // clean-looking-but-empty handoff and the Writer would fabricate evidence.
  if (!topic) throw new Error('buildDistillerUserMessage: topic is required');
  if (researchContext == null) {
    throw new Error('buildDistillerUserMessage: researchContext is required (output of researchTopic). No fallback — call topicResearcher first.');
  }
  const ctx = researchContext;
  const parts = [];

  parts.push('═══ TOPIC (verbatim from input — pass through into handoff.topic) ═══');
  parts.push(JSON.stringify({
    title: topic.title || null,
    hook_concept: topic.hook_concept || null,
    story_context: topic.story_context || null,
    payoff: topic.payoff || null,
    source_url: topic.source_url || null,
  }, null, 2));
  parts.push('');

  // BRAND_KIT — only the fields that map to handoff.brand_context.
  // Previously this also surfaced brand_name and colors which aren't in the
  // schema; that just gave Sonnet noise + invitation to over-reach.
  parts.push('═══ BRAND_KIT (only the fields you need to populate handoff.brand_context) ═══');
  parts.push(JSON.stringify({
    voice_style: brandKit?.voice_style || null,
    blurb: brandKit?.blurb || null,
    forbidden_terms: brandKit?.forbidden_terms || [],
    preferred_terms: brandKit?.preferred_terms || [],
  }, null, 2));
  parts.push('');

  // BRAND_PROFILE — only the fields that map to handoff.brand_context.
  parts.push('═══ BRAND_PROFILE (only the fields you need to populate handoff.brand_context) ═══');
  parts.push(JSON.stringify({
    target_viewer: brandProfile?.target_viewer || null,
    tone_override: brandProfile?.tone_override || null,
    forbidden_terms: brandProfile?.forbidden_terms || [],
    preferred_terms: brandProfile?.preferred_terms || [],
  }, null, 2));
  parts.push('');

  // brand_profile.audience_research is NOT shown to the Distiller. The
  // Writer reads it directly from brand_profile at write-time. Skipping it
  // here saves ~30-50KB of input tokens per Distiller call (cache helps,
  // but cache write is still 1.25× input rate the first time) AND prevents
  // Sonnet from accidentally trying to mine/summarise it.
  parts.push('═══ AUDIENCE_RESEARCH ═══');
  parts.push('(read directly by the Writer from brand_profile.audience_research — not your concern; do not emit it)');
  parts.push('');

  // Research context — the Distiller reads research_context.extracted_content
  // and produces source_excerpts (cleaned full text), forum_snippets
  // (verbatim), paa_questions (verbatim), case_law (structured), and
  // market_signals (mechanical analysis). NO summarising.
  parts.push('═══ RESEARCH_CONTEXT (raw streams) ═══');

  // extracted_content — the long-form articles. Pass through full text so
  // the Distiller can clean it into source_excerpts.
  if (ctx.extracted_content?.length) {
    parts.push('');
    parts.push('## research_context.extracted_content');
    parts.push('Full article text below. Clean by stripping nav/cookie/subscribe/footer cruft only — preserve everything else verbatim. Each entry becomes one handoff.research.source_excerpts entry.');
    parts.push('');
    for (const e of ctx.extracted_content.slice(0, 12)) {
      parts.push(`--- url: ${e.url || ''}`);
      parts.push(`    title: ${e.title || ''}`);
      // Upstream (topicResearcher) emits camelCase `publishedDate`; this
      // function previously read snake_case and missed it on every call.
      const publishedDate = e.publishedDate || e.published_date || null;
      if (publishedDate) parts.push(`    published_date: ${publishedDate}`);
      const fullText = (e.text || '').slice(0, 8000); // give Sonnet room to find the meat before cleaning
      if (fullText) {
        parts.push(`    text:`);
        parts.push(fullText);
      }
      if (e.highlights?.length) {
        parts.push(`    highlights: ${e.highlights.join(' || ')}`);
      }
      parts.push('');
    }
  }

  if (ctx.exa_news?.length) {
    parts.push('## research_context.exa_news (title · domain · highlight — supplementary)');
    for (const n of ctx.exa_news.slice(0, 8)) {
      const h = (n.highlights || [])[0] || '';
      parts.push(`  - ${n.title} · ${n.domain || ''} · ${h.slice(0, 300)} · url=${n.url || ''}`);
    }
    parts.push('');
  }

  if (ctx.serp_news?.length) {
    parts.push('## research_context.serp_news (title · source · date)');
    for (const n of ctx.serp_news.slice(0, 6)) parts.push(`  - ${n.title} · ${n.source || ''} · ${n.date || ''} · url=${n.link || n.url || ''}`);
    parts.push('');
  }

  // PAA — verbatim into handoff.research.paa_questions[].
  const paaList = ctx.related_questions || ctx.paa || [];
  if (paaList.length) {
    parts.push('## research_context.paa (Google People Also Ask — verbatim)');
    for (const q of paaList.slice(0, 20)) {
      const text = typeof q === 'string' ? q : (q.question || '');
      if (text) parts.push(`  - ${text}`);
    }
    parts.push('');
  }

  // Forums — verbatim into handoff.research.forum_snippets[].
  if (ctx.forums?.length) {
    parts.push('## research_context.forums (verbatim — preserve casing/slang/profanity)');
    for (const f of ctx.forums.slice(0, 20)) {
      parts.push(`  - url: ${f.url || f.link || ''}`);
      parts.push(`    title: ${f.title || ''}`);
      if (f.subreddit || f.source) parts.push(`    subreddit/source: ${f.subreddit || f.source}`);
      if (f.snippet) parts.push(`    snippet: ${f.snippet}`);
    }
    parts.push('');
  }

  // Case law — structured into handoff.research.case_law[].
  if (ctx.case_law?.length) {
    parts.push('## research_context.case_law (verbatim holdings)');
    for (const c of ctx.case_law.slice(0, 12)) {
      parts.push(`  - case: ${c.title || c.case_name || ''}`);
      if (c.court) parts.push(`    court: ${c.court}`);
      if (c.year) parts.push(`    year: ${c.year}`);
      if (c.snippet) parts.push(`    snippet: ${c.snippet}`);
      // serpResearch emits `link`; only some sources emit `url`. Fall back
      // on either so source_url isn't always null in the handoff.
      const sourceUrl = c.link || c.url || c.source_url || null;
      if (sourceUrl) parts.push(`    source_url: ${sourceUrl}`);
    }
    parts.push('');
  }

  // Trends — feeds market_signals.trajectory.
  if (ctx.trends) {
    const t = ctx.trends;
    parts.push('## research_context.trends');
    parts.push(`  average_interest: ${t.average_interest}`);
    parts.push(`  latest_interest: ${t.latest_interest}`);
    parts.push(`  trajectory_slope: ${t.trajectory}`);
    if (t.rising_queries?.length) parts.push(`  rising_queries: ${t.rising_queries.slice(0, 6).map((q) => q.query).join(', ')}`);
    parts.push('');
  }

  if (ctx.youtube?.videos?.length) {
    parts.push('## research_context.youtube outliers (title · channel · views · url)');
    for (const v of ctx.youtube.videos.slice(0, 6)) {
      // serpResearch.youtubeSearch emits `link` (not `url`); without
      // surfacing it, every outlier_titles[].url ends up null.
      const url = v.link || v.url || '';
      parts.push(`  - ${v.title} · ${v.channel || ''} · ${v.views || '?'}${url ? ' · url=' + url : ''}`);
    }
    parts.push('');
  }

  if (ctx.competitor_ads?.length) {
    parts.push('## research_context.competitor_ads');
    for (const a of ctx.competitor_ads.slice(0, 6)) parts.push(`  - [${a.format || 'unknown'}] ${a.competitor || ''}: ${a.text || ''}`);
    parts.push('');
  }

  // designLanguage is a Writer concern, not Distiller's. We don't ask Sonnet
  // to evaluate design fit — that lives in the Writer's per-slot logic.

  parts.push('═══ INSTRUCTION ═══');
  parts.push('Emit the brand_handoff tool call. Retrieve + clean only — no summarisation, no editorial decisions, no creative writing.');

  return parts.join('\n');
}

export default { distillBrief, submitDistillBriefBatch, collectDistillBriefBatch, BrandHandoffSchema, MODEL };
