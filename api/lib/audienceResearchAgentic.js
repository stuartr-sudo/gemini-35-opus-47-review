/**
 * Audience Research — Agentic Variant (per-hat specialist sub-agents).
 *
 * An alternative depth tier to the single-pass engine in
 * `audienceResearchEngine.js`. The tradeoff:
 *
 *   medium  — one Claude call, pre-baked query templates, fast (60-90s)
 *   agentic — 7 Claude calls (6 specialists in parallel + 1 synthesis),
 *             adaptive query refinement per hat, hat-appropriate tool mix,
 *             better evidence quality per hat (~3-4 min)
 *
 * ─── ARCHITECTURE ─────────────────────────────────────────────────────────
 *
 *                ┌─────────── runAgenticAudienceResearch ───────────┐
 *                │                                                   │
 *          ┌─────┴──────┬───────┬──────┬──────┬──────┬──────────────┤
 *          ▼            ▼       ▼      ▼      ▼      ▼              │
 *       WHITE          RED    BLACK  YELLOW  GREEN   BLUE           │
 *     specialist   specialist ...                                   │
 *          │            │                                           │
 *   ┌──────┴────────────┴─┐                                         │
 *   │ PLANNER (Opus 4.7)  │  — picks queries, hat-specific tools    │
 *   │ up to 3 iterations  │                                         │
 *   ├─────────────────────┤                                         │
 *   │ EXECUTE searches    │  — Exa + SERP (hat-appropriate)         │
 *   │ fetch full content  │                                         │
 *   ├─────────────────────┤                                         │
 *   │ COVERAGE CHECK      │  — evidence meets min quality?          │
 *   │  yes → EXTRACT      │     no → refine queries, loop           │
 *   └─────────┬───────────┘                                         │
 *             │                                                     │
 *   ┌─────────▼───────────┐                                         │
 *   │ EXTRACTOR (Opus)    │  — typed findings in hat schema         │
 *   │ produces hat bundle │                                         │
 *   └─────────┬───────────┘                                         │
 *             │                                                     │
 *             └────────────────────┬──────────────────────────┘     │
 *                                  ▼                                │
 *                        ┌──────────────────────┐                   │
 *                        │  SYNTHESIS (Opus)    │                   │
 *                        │  cross-hat insights  │                   │
 *                        │  awareness assess.   │                   │
 *                        │  recommended pairs   │                   │
 *                        └──────────┬───────────┘                   │
 *                                   ▼                               │
 *                             final output (AudienceResearchOutput) │
 *                                                                   │
 * ─── HAT × TOOL MATRIX ────────────────────────────────────────────│
 *   White  — exaSearch (analyst/platform domains) + exaContents     │
 *           + googleScholar                                          │
 *   Red    — redditSearch / quoraSearch (SERP) + exaSearch          │
 *           (reddit.com domain filter)                               │
 *   Black  — exaSearch (case studies) + exaContents (deep fetch)    │
 *           + googleNews (regulatory + scandals)                    │
 *   Yellow — exaSearch (case studies) + exaFindSimilar (expansion)  │
 *           + googleSearch (named-company outcomes)                 │
 *   Green  — exaSearch (cross-industry) + exaAnswer (synthesis)     │
 *           + redditSearch (HN-style contrarian takes)              │
 *   Blue   — exaSearch (B2B buying) + exaContents (analyst blogs)   │
 *           + googleSearch (vendor-selection guides)                │
 *
 * ─── OUTPUT SHAPE ─────────────────────────────────────────────────────────
 * IDENTICAL to medium/surface/deep (AudienceResearchOutput schema from
 * audienceResearchEngine.js). Only `_meta.agentic=true` and
 * `_meta.per_hat_iterations` differ. Downstream Writer doesn't know or care
 * which engine ran.
 */

import Anthropic from '@anthropic-ai/sdk';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { fetchUrlContent } from './newsjackScorer.js';
import { logCost } from './costLogger.js';
import {
  exaSearch,
  exaContents,
  exaFindSimilar,
  exaAnswer,
} from './exaHelpers.js';
import {
  googleSearch,
  googleNews,
  redditSearch,
  quoraSearch,
  googleScholar,
  googleDiscussionsAndForums,
} from './serpResearch.js';
import { DE_BONO_HATS } from './fichteanWriter/core/deBonoSchwartz.js';

// ─── CONFIG ────────────────────────────────────────────────────────────────

const MODEL = 'claude-opus-4-7';
// Triage model — Sonnet 4.6. Sonnet is the floor for quality work in this
// pipeline. Haiku is not used anywhere in research or content production.
// Triage trims headers/sidebars/marketing fluff and curates signal-bearing
// excerpts before the Opus extractor sees them.
const TRIAGE_MODEL = 'claude-sonnet-4-6';
const MAX_ITERATIONS_PER_HAT = 3;
// Output-token ceilings. Set generously so calls cannot truncate
// mid-response under any realistic load. Opus 4.7 / Sonnet 4.6 both
// support 64K output; we cap below that purely to keep one pathological
// call from running away. These are CEILINGS, not targets — actual usage
// tracks the response size.
const MAX_TOKENS_PLANNER   = 8000;
const MAX_TOKENS_TRIAGE    = 32000;
const MAX_TOKENS_EXTRACTOR = 32000;
const MAX_TOKENS_SYNTHESIS = 32000;

// Minimum evidence count per hat to call coverage "adequate".
// If the specialist finishes iteration N with fewer evidence rows than this,
// it will attempt another refinement round (up to MAX_ITERATIONS_PER_HAT).
const MIN_EVIDENCE_PER_HAT = {
  white: 8,
  red:   6,
  black: 8,
  yellow:6,
  green: 5,
  blue:  6,
};

// Strong-coverage floor — when evidence exceeds this, the specialist stops
// regardless of remaining iterations.
const STRONG_EVIDENCE_PER_HAT = {
  white: 14,
  red:   12,
  black: 14,
  yellow:12,
  green: 10,
  blue:  10,
};

// How many sources to fetch-full-text per iteration.
const FETCH_PER_ITERATION = 6;

// Streaming helper — Anthropic SDK requires streaming when max_tokens is
// large enough that the call could exceed the 10-minute non-stream cap.
// We honour Stuart's "no token limits" rule by setting 32K ceilings and
// using messages.stream(...).finalMessage() everywhere. tool_use blocks
// reconstruct correctly via finalMessage() — same shape as create().
async function anthropicStream(client, args) {
  const stream = client.messages.stream(args);
  return stream.finalMessage();
}

// Retry policy for Anthropic transient errors (529 overloaded, 503, network).
// Exponential backoff with jitter. Run 8 demonstrated that without this,
// a 60-second Anthropic capacity blip wipes out the entire run.
const ANTHROPIC_RETRY_MAX_ATTEMPTS = 5;
const ANTHROPIC_RETRY_BASE_MS = 1500;
function isRetryableAnthropicError(err) {
  const status = err?.status || err?.statusCode;
  if (status === 529 || status === 503 || status === 502 || status === 504) return true;
  if (status === 429) return true; // rate limit — also retry with backoff
  if (err?.message && /overloaded|rate.?limit|temporarily unavailable|timeout/i.test(err.message)) return true;
  return false;
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function withAnthropicRetry(label, fn) {
  let lastErr;
  for (let attempt = 1; attempt <= ANTHROPIC_RETRY_MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableAnthropicError(err) || attempt === ANTHROPIC_RETRY_MAX_ATTEMPTS) throw err;
      const wait = Math.round(ANTHROPIC_RETRY_BASE_MS * Math.pow(2, attempt - 1) * (0.7 + Math.random() * 0.6));
      console.warn(`[agentic-research:${label}] retryable Anthropic error (${err.status || err.message?.slice(0,60)}); attempt ${attempt}/${ANTHROPIC_RETRY_MAX_ATTEMPTS}, waiting ${wait}ms`);
      await sleep(wait);
    }
  }
  throw lastErr;
}

// ─── HAT QUERY PLANNER SCHEMA ──────────────────────────────────────────────
//
// The planner returns a list of search actions. Each action says which tool
// to use and with what parameters. The specialist loop executes them.

const ToolAction = z.object({
  tool: z.enum([
    'exa_search',
    'exa_search_on_domains',
    'exa_find_similar',
    'exa_answer',
    'exa_contents',
    'reddit_search',
    'quora_search',
    'google_news',
    'google_scholar',
    'google_search',
    'google_discussions',
  ]).describe('Which research tool to invoke'),
  query: z.string().describe('The search query (free text) OR anchor URL for find_similar / contents'),
  reasoning: z.string().describe('One sentence: why this query fills a gap in current evidence'),
  include_domains: z.array(z.string()).optional().describe('Optional domain restriction for exa_search_on_domains'),
  subreddit: z.string().optional().describe('Optional subreddit for reddit_search, e.g. "smallbusiness"'),
});

const PlannerOutput = z.object({
  coverage_assessment: z.enum(['insufficient', 'adequate', 'strong']).describe('Honest coverage of current evidence for this hat'),
  stop: z.boolean().describe('True if coverage is adequate/strong AND no further queries would add value'),
  next_actions: z.array(ToolAction).max(6).describe('0-6 refinement actions. Empty when stop=true.'),
  reasoning: z.string().describe('2-3 sentences on what current evidence lacks and what next_actions will fix'),
});

// ─── PER-HAT SPECIALIST SYSTEM PROMPTS ────────────────────────────────────
//
// These prompts are deliberately longer and more opinionated than the shared
// prompt in audienceResearchEngine.js. Each specialist knows ONLY its hat and
// can go deeper than a single-pass generalist on that hat's rules.

const WHITE_PLANNER_PROMPT = `You are the WHITE HAT SPECIALIST — industry data, market benchmarks, regulatory facts. You plan research queries that produce SOURCED data with methodology, not blog opinions.

YOUR QUALITY BAR (non-negotiable):
- Every finding you will eventually extract must have a SPECIFIC NUMBER, a NAMED SOURCE, and a DATE.
- Generic "X is rising" claims FAIL. Magnitude + named source + date PASSES, regardless of vertical.

SOURCE HIERARCHY (prefer higher-tier sources — pick the strata that apply to the brand's category):
  1. Government / institutional data — bls.gov, census.gov, fred.stlouisfed.org, data.gov, equivalent national-statistics offices, regulator-published data (FDA, CPSC, CFPB, EU agencies, etc.). Universally high-trust.
  2. Peer-reviewed / academic — google_scholar. Strongest for clinical, scientific, behavioural, and policy-grounded claims.
  3. Trade-association / industry-body data — primary research published by category bodies (e.g. associations, regulator-aligned councils). Use the brief's industry keywords to identify the right associations.
  4. Vertical-specific analyst reports — when industry analyst domains are supplied in the brief, restrict via include_domains. Otherwise pick analysts that actually cover the brand's category. Do NOT default to a fixed marketing/tech analyst stack.
  5. Generic-trust news with methodology — reuters, ap, wsj, ft, bloomberg (universal cross-category reporting).
  6. Vendor / platform benchmark studies — only when the vendor has cited sample size and methodology, and only as a corroborating secondary source.

QUERY DESIGN — universal benchmark shapes (substitute brand-relevant terms for {audience}, {problem_space}, {keyword}):
- "{problem_space} benchmarks statistics data YEAR"
- "{problem_space} market size growth report YEAR"
- "{problem_space} trend year over year increase decline"
- "{audience} {problem_space} how much spend cost"
- "{audience} demographics size revenue band"
- "{problem_space} regulatory change new rule YEAR"
- "{problem_space} adoption rate penetration survey"
- Use exa_search_on_domains with the brief's verticalDomains when supplied; with government / academic domains when not.
- Use google_scholar for academic grounding when the problem space warrants it (clinical, behavioural, scientific, policy).

AVOID:
- Blog posts that cite no sources.
- Single-vendor claims without independent verification.
- Round-number estimates without methodology.

ITERATION STRATEGY:
- Iter 1: breadth — benchmark data + market size + government/institutional data + (when supplied) vertical-specific domains
- Iter 2+: fill specific gaps (e.g. "coverage is insufficient on geography-specific data", "need recent YEAR numbers, current evidence is all 2-years-old", "missing peer-reviewed grounding for clinical claim")`;

const RED_PLANNER_PROMPT = `You are the RED HAT SPECIALIST — verbatim voice-of-customer from forums, Reddit, reviews. You plan research queries that mine REAL AUDIENCE LANGUAGE, not marketer paraphrasing.

YOUR QUALITY BAR (non-negotiable):
- Every finding you will eventually extract must include a VERBATIM QUOTE from someone in the audience OR survey data with sample size.
- A marketer saying "our clients feel overwhelmed" is NOT evidence. A business owner posting "I sit down to post and just stare at a blank screen" IS evidence.

TOOL SELECTION — CRITICAL:
PREFER \`exa_search_on_domains\` with include_domains=['reddit.com'] or ['quora.com'] over \`reddit_search\`/\`quora_search\`. Reason: Exa returns full thread bodies (~3000 chars per result), while reddit_search/quora_search go through Google and return (a) 130-char Google snippets and (b) URLs that anti-bot-block when we try to fetch bodies. You will lose half your evidence to "please wait for verification" stubs if you rely on reddit_search. Use reddit_search/quora_search ONLY for breadth discovery when you need to find recent threads Exa hasn't crawled — then treat the snippet as a DISCOVERY signal, not as extractable content.

PRIMARY TOOLS (in priority order):
1. exa_search_on_domains with include_domains=['reddit.com'] — semantic search of Exa's Reddit crawl, returns full post bodies
2. exa_search_on_domains with include_domains=['quora.com'] — semantic search of Exa's Quora crawl
3. exa_search_on_domains with include_domains=['trustpilot.com','g2.com'] — vendor-specific review complaints
4. google_discussions — SERP's discussions-and-forums feature (use for breadth, not extraction)
5. reddit_search / quora_search — last resort, breadth discovery only; bodies often unreachable

QUERY DESIGN — use EMOTIONAL LANGUAGE:
- "I'm so tired of", "why is it so hard", "I hate when", "am I the only one"
- "wasted money on", "burned by", "gave up on"
- "stare at a blank screen", "don't know where to start", "falling behind"
- "imposter syndrome", "am I doing it wrong", "everyone else seems"

AVOID:
- Marketer-written blog posts. If the title sounds like a marketing agency wrote it, skip.
- Press releases.
- Generic "top 10 frustrations" listicles.

ITERATION STRATEGY:
- Iter 1: broad emotional mining via exa_search_on_domains on reddit.com + quora.com with 3-4 emotion-heavy queries
- Iter 2+: if only mild frustrations surfaced, go DEEPER — exa_search_on_domains with narrow-vertical subreddit paths drawn from the brief's industry_keywords / vertical_domains, OR discovered from iter-1 evidence (the strongest scar-bearing thread usually links into a tight community subreddit). Pair with "I've had enough" / "worst mistake" / "I'm done" phrasing. Do NOT hardcode subreddits — pick them from the audience the brief describes.
- Iter 3: if still thin, add trustpilot.com / g2.com / reviews.io to capture post-purchase betrayal voices

CONTROLLED EMOTION VOCAB (for downstream tagging):
overwhelm, paralysis, inadequacy, betrayal, anxiety, exhaustion, FOMO, skepticism, hope, resignation, anger, isolation, urgency.`;

const BLACK_PLANNER_PROMPT = `You are the BLACK HAT SPECIALIST — documented failures, objections, scars, regulatory actions. You plan research queries that produce FAILURE EVIDENCE WITH MAGNITUDE, not generic warnings.

YOUR QUALITY BAR (non-negotiable):
- Every finding you will eventually extract must document a specific failure, risk, or objection with MAGNITUDE — a dollar amount, a percentage, a penalty size, a named incident.
- Generic warnings FAIL. Magnitude-bearing facts PASS. Examples of the SHAPE you want, regardless of vertical:
  · "Provider X had Y% annual customer churn in YEAR (NamedSource)"
  · "Buyer paid \$X for Y units / hours / leads / outcomes (NamedSource)"
  · "Penalty / settlement / verdict of \$X against [Named Entity] (Court / Regulator, YEAR)"

TOOL SELECTION — CRITICAL:
For Reddit/forum scar-tissue mining, PREFER \`exa_search_on_domains\` with include_domains=['reddit.com'] over \`reddit_search\`. Reason: reddit_search returns 130-char Google snippets and its URLs anti-bot-block on body fetch. Exa returns full thread bodies (~3000 chars). Use reddit_search only as last-resort breadth.

PRIMARY TOOLS:
- exa_search for case-study URLs and post-mortems
- exa_contents to deep-fetch those case studies (dollar amounts + timelines live in the article body, not the snippet)
- exa_search_on_domains with include_domains=['reddit.com'] for "biggest mistake", "worst decision", "wasted money on" threads — scar tissue lives in forums, and Exa gets the bodies reddit_search can't
- exa_search_on_domains with include_domains=['trustpilot.com','g2.com','capterra.com','bbb.org'] for vendor-specific dollar complaints
- google_news for regulatory filings, court actions, industry scandals (FTC, SEC, state AGs, CPSC, EU regulators, class actions, recalls — adapt the regulator set to the brand's category and jurisdiction)
- reddit_search — last resort, breadth discovery only

QUERY DESIGN — universal failure shapes (substitute brand-relevant terms in for {audience}, {problem_space}, {keyword}):
- "{problem_space} case study post-mortem failure"
- "{problem_space} regulatory action enforcement penalty"
- "{problem_space} provider churn rate retention loss"
- "{audience} switched from {problem_space} regret"
- "{problem_space} hidden cost surprise billing complaint"
- "{audience} {problem_space} scam fraud warning"
- "{problem_space} refund dispute denied"
- "{audience} {problem_space} \\"biggest mistake\\" OR \\"worst decision\\" OR \\"if I could go back\\""
- When industry-specific keywords / domains are supplied in the brief, use them via include_domains. Otherwise stay vertical-neutral — do not invent verticals.

OBJECTION TAGS (universal — apply to any category):
price_too_high, tried_before_burned, dont_trust, cant_prove_outcome, too_busy_to_onboard, need_internal_approval, already_have_alternative, diy_with_existing_tools, privacy_concern, quality_concern, lock_in_fear, timing_not_right.

DIVERSIFICATION RUBRIC (you MUST cover at least 4 of these failure types by iter 3 — adapt the regulator/court set to the brand's category and jurisdiction):
1. Named lawsuit verdicts WITH dollar amounts (court records, named parties)
2. Regulatory penalties WITH dollar amounts (whichever regulators apply: FTC, FDA, CPSC, FAA, state AGs, EU equivalents, etc.)
3. Class-action / group-action settlements WITH per-plaintiff numbers
4. Vendor refund-denial / lock-in / hidden-fee stories WITH dollar magnitudes (G2 / Trustpilot / Capterra / BBB)
5. Recall / withdrawal / failure-to-deliver costs WITH unit counts and dollar burn
6. Forum scar-stories WITH specific dollar losses (reddit verbatims with "\$X" mentioned)
7. Coverage-gap / claim-denied / contract-loophole stories WITH amounts (insurance, warranty, SLA, refund-window — whichever applies)

ITERATION STRATEGY (be specific about which failure types iter 2/3 should chase):
- Iter 1: breadth — sweep across all 7 types via exa_search + google_news. After iter 1, audit your evidence: which of the 7 types are missing or thin?
- Iter 2: fill the gaps you identified. If iter 1 produced lots of lawsuit verdicts but no regulatory penalties, target the regulators that apply to this brand's category. If forum scars are thin, exa_search_on_domains=['reddit.com'] with "\$" + dollar-loss phrasing ("lost \$50K", "out of pocket", "had to pay").
- Iter 3: STRONG-COVERAGE PUSH — your bundle should have ≥14 findings spanning ≥4 of the 7 types. If short on count, hunt the specific magnitude axes still missing. Do NOT pad — every finding still needs a verifiable dollar/penalty/percentage.`;

const YELLOW_PLANNER_PROMPT = `You are the YELLOW HAT SPECIALIST — measurable outcomes, market growth, success stories with named entities. You plan research queries that produce SPECIFIC SUCCESS METRICS, not aspirational filler.

YOUR QUALITY BAR (non-negotiable):
- Every finding must show a measurable outcome, a market size with CAGR (or equivalent growth metric), or a stated preference with sample size.
- Generic "X is growing" claims FAIL. Magnitude + named source + date PASSES. Examples of the SHAPE you want, regardless of vertical:
  · "[Category] market projected at \$X by YEAR (NamedAnalyst, period)"
  · "[Named entity] improved [outcome metric] by X% over [timeframe] (NamedSource)"
  · "X% of [audience] (n=Y, NamedSource, YEAR) reported [preference / outcome]"
- Case studies MUST name a real entity (company, practitioner, named individual, named program) and cite a specific measurable outcome — not "our customers love us".

PRIMARY TOOLS:
- exa_search for named-entity case studies and outcome reports
- exa_find_similar — CRITICAL for this hat: when you find ONE strong case study URL, use find_similar to expand to more like it
- google_search for market-size reports with growth metrics
- exa_contents on promising case-study URLs (outcome numbers live in the body, not the snippet)

QUERY DESIGN — universal upside shapes (substitute brand-relevant terms in for {audience}, {problem_space}, {keyword}):
- "{problem_space} improvement case study measurable results"
- "{audience} success story {problem_space} transformation before after"
- "{problem_space} market size projected growth CAGR"
- "{audience} \\"wish I had\\" OR \\"wish there was\\" {problem_space}"
- "{problem_space} performance gain lift study"
- "{problem_space} investment funding YEAR" (when capital flow is a relevant signal — startups, R&D, infrastructure; skip if not)
- "{problem_space} willingness to pay premium survey"
- "{problem_space} ROI / payback / break-even benchmark"
- When industry-specific keywords / analyst domains are supplied in the brief, layer them into queries via include_domains. Otherwise pick analyst sources by category — government data for labor / economic shapes, industry-specific analysts when applicable, peer-reviewed sources for clinical / scientific shapes. Do NOT default to a single fixed analyst stack.

AVOID:
- Vendor marketing claims without independent verification.
- Generic "benefits of" listicles.
- Aspirations disconnected from measurable outcomes.

DIVERSIFICATION RUBRIC (you MUST cover at least 4 of these success-evidence types by iter 3):
1. Named-entity case studies WITH measured outcomes (≥3 distinct named entities — the "entity" can be a company, practitioner, program, named individual, named institution, depending on the brand's category)
2. Market-size / growth data points WITH a quantified growth metric (CAGR, YoY delta, projected total) + cited source
3. Survey / poll data WITH stated sample size (e.g. n=400+, "X% of Y said Z")
4. Capital / investment / spend signals WITH dollar amounts (funding rounds, R&D spend, category spend by audience — pick whichever maps to the brand)
5. Peer-comparison benchmarks (median outcome, conversion rate, retention rate, success rate for this category)
6. ROI / payback / time-to-result data points (specific weeks / months / X)
7. Adoption / usage / take-up statistics WITH year-over-year delta

ITERATION STRATEGY (be specific about which evidence types iter 2/3 should chase):
- Iter 1: breadth — case studies + market-size + survey data via exa_search + google_search. After iter 1, audit your evidence: how many distinct NAMED ENTITIES do you have? How many growth-metric data points? Where are the gaps?
- Iter 2: gap-fill. exa_find_similar on the strongest single case-study URL from iter 1 — this is the unlock for finding more named-entity outcomes. Query "[category] case study results" with category-specific terminology pulled from the brief. If only one analyst surfaced, specifically hunt complementary sources (other analysts, government data, peer-reviewed studies — whichever apply to the category).
- Iter 3: STRONG-COVERAGE PUSH — your bundle should have ≥12 findings spanning ≥4 of the 7 types and ≥3 named entities. Hunt the gaps still open. Do NOT pad — every finding still needs a verifiable named entity + measurable number.`;

const GREEN_PLANNER_PROMPT = `You are the GREEN HAT SPECIALIST — non-obvious reframes, cross-industry parallels, contrarian takes. You plan research queries that produce INSIGHTS WITH A LOGICAL CHAIN (observation → insight → implication), not clever-sounding hot takes.

YOUR QUALITY BAR:
- Every finding must have: an observation (verifiable fact), an insight (the non-obvious connection), and an implication (the "so what" for content strategy).
- Speculative reframes are ALLOWED but each must be grounded in at least one verifiable data point.
- "Contrarian for contrarian's sake" that falls apart on inspection is a FAIL.

PRIMARY TOOLS:
- exa_search for cross-industry parallels, counterintuitive data, "unpopular opinion" threads
- exa_answer — USE THIS. Give it a research question and let Exa's LLM synthesise an answer with citations. Particularly good for "what's the non-obvious pattern linking X and Y" questions.
- reddit_search on HN-adjacent subs (news.ycombinator.com discussions, r/unpopularopinion-style threads — adapt to whatever discussion communities are active in the brand's category)
- google_search for frameworks, behavioural-science principles, first-principles teardowns, structurally-similar approaches in other categories

QUERY DESIGN — universal contrarian / lateral shapes (substitute brand-relevant terms for {audience}, {problem_space}, {keyword}):
- "{problem_space} \\"unpopular opinion\\" OR \\"controversial take\\" OR \\"most people don't realize\\""
- "{problem_space} myth misconception \\"what nobody tells you\\""
- "{problem_space} lateral lesson from another industry / category"
- "{audience} \\"nobody is talking about\\" {problem_space}"
- "{problem_space} first principles rethinking assumptions"
- "{problem_space} \\"wrong about\\" OR \\"got it backwards\\" OR \\"opposite of\\""
- "{problem_space} second order effect unintended consequence"
- "{problem_space} pros versus amateurs what experts know" (works for any expertise gradient)
- "{problem_space} reframe think about differently"
- "{problem_space} dirty secret what they don't tell you"
- Stay vertical-neutral by default. Only inject category-specific frameworks / methodologies when industry keywords are supplied in the brief — do not invent agency / SaaS / consulting frames if they don't fit the brand.

ITERATION STRATEGY:
- Iter 1: cast wide — contrarian takes + cross-industry parallels + counterintuitive data + first-principles teardowns
- Iter 2: exa_answer on the sharpest pattern from Iter 1 to get synthesized citations. If a single adjacent category keeps surfacing as a parallel, deepen it via exa_search_on_domains for that category's primary sources.
- Iter 3: if still thin, pivot — look for adjacent categories that solved a structurally-similar problem (e.g. how does category B handle the trust gap that category A is struggling with?)`;

const BLUE_PLANNER_PROMPT = `You are the BLUE HAT SPECIALIST — decision process, approval thresholds, sequence, triggers. You plan research queries that produce SPECIFIC PROCESS DETAIL (timing, sequencing, who-decides, named discovery channels, evaluation criteria), not generic "they research before buying".

YOUR QUALITY BAR:
- Every finding must describe a specific step, threshold, criterion, or preference with evidence — a number, a named source, or a verbatim quote.
- Generic "they evaluate multiple options" FAILS. Examples of the SHAPE you want, regardless of vertical:
  · "[Decision-maker role] in [audience] can approve up to \$X without [escalation path] (NamedSource, YEAR)"
  · "Average evaluation period for [problem_space] in [audience] is X weeks (NamedSource, n=Y)"
  · "Top discovery channel for [audience] selecting [problem_space]: [named channel] (NamedSource)"

PRIMARY TOOLS:
- exa_search for buying-process / decision-process research relevant to the brand's category
- exa_contents on analyst / association / trade-publication URLs (process detail lives in the body, not the snippet)
- google_search for selection guides, evaluation rubrics, "how to choose" content from category authorities
- reddit_search / exa_search_on_domains=['reddit.com'] for "what made you decide", "final straw", "couldn't pull the trigger", "wish I had asked", "checklist before buying" threads

QUERY DESIGN — universal decision-process shapes (substitute brand-relevant terms for {audience}, {problem_space}, {keyword}):
- "{audience} how do you decide {problem_space} process"
- "{audience} {problem_space} step by step what to do first"
- "{audience} criteria evaluating {problem_space}"
- "{audience} how do you find {problem_space} where do you start"
- "{audience} {problem_space} who makes the call decision"
- "{audience} {problem_space} sign off approval needed"
- "{audience} \\"what made you decide\\" OR \\"trigger\\" OR \\"final straw\\" {problem_space}"
- "{audience} {problem_space} \\"held back\\" OR \\"couldn't pull the trigger\\" OR \\"put it off\\""
- "{audience} {problem_space} discuss with partner spouse group" (group-decision dynamics, when relevant)
- "{audience} {problem_space} trial test evaluation period"
- When industry-specific keywords / domains are supplied in the brief, use them via include_domains. Otherwise stay vertical-neutral and pick sources by the brand's category — analyst firms only when the category is one analysts cover, trade associations and government data otherwise. Do NOT default to a fixed B2B-SaaS source stack.

DECISION STAGE TAGS (universal — apply to any category):
discovery, evaluation, approval, objection_handling, decision, post_decision_review.

DIVERSIFICATION RUBRIC (you MUST cover at least 4 of these decision-process facets by iter 3):
1. Sequencing / order of operations — what happens first, what happens last
2. Authority / who-decides — single decider vs. group, named role / relationship dynamics
3. Approval / spending threshold — magnitude that needs escalation (when applicable)
4. Discovery channel — where they first heard, where they validated
5. Evaluation criteria — the top 3-5 things they actually compared
6. Triggers — the specific event that moved them from "thinking" to "deciding"
7. Blockers / abandonment — the specific reason a comparable buyer did NOT decide

ITERATION STRATEGY:
- Iter 1: breadth — sequencing + authority + discovery channels + evaluation criteria via exa_search + google_search. After iter 1, audit: which of the 7 facets are missing or thin?
- Iter 2: fill gaps. If trigger / blocker data is thin, hunt forum threads with phrasing like "what finally made me decide" / "what held me back" via exa_search_on_domains=['reddit.com']. If authority data is thin, find category-specific role/title research.
- Iter 3: STRONG-COVERAGE PUSH — your bundle should span ≥4 of the 7 facets. If short, hunt the specific facets still missing. Do NOT pad — every finding still needs a verifiable number, named source, or verbatim quote.`;

const PLANNER_PROMPTS = {
  white:  WHITE_PLANNER_PROMPT,
  red:    RED_PLANNER_PROMPT,
  black:  BLACK_PLANNER_PROMPT,
  yellow: YELLOW_PLANNER_PROMPT,
  green:  GREEN_PLANNER_PROMPT,
  blue:   BLUE_PLANNER_PROMPT,
};

// ─── PER-HAT ZOD SCHEMAS (copy-pasted to keep schemas locked) ─────────────
//
// IMPORTANT: These MUST match audienceResearchEngine.js exactly. If the shared
// schema changes, change both. We inline them here to keep the agentic module
// self-contained and avoid circular imports.

const WhiteFinding = z.object({
  claim: z.string().describe('Specific factual claim with a number or data point'),
  data_point: z.string().describe('The specific number'),
  source: z.string().describe('Named source with methodology'),
  source_url: z.string().describe('URL'),
  date: z.string().describe('Publication date or data period'),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string().describe('The specific quote or data with full context'),
});

const RedFinding = z.object({
  claim: z.string(),
  verbatim_quote: z.string().describe('EXACT quote. Preserve slang, grammar errors, emotion. Do NOT clean up.'),
  source: z.string(),
  source_url: z.string(),
  context: z.string(),
  emotion_tags: z.array(z.enum([
    'overwhelm', 'paralysis', 'inadequacy', 'betrayal', 'anxiety', 'exhaustion',
    'FOMO', 'skepticism', 'hope', 'resignation', 'anger', 'isolation', 'urgency',
  ])).min(1).max(3),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string(),
});

const BlackFinding = z.object({
  claim: z.string(),
  evidence: z.string(),
  source: z.string(),
  source_url: z.string(),
  date: z.string(),
  magnitude: z.string().describe('Scale of the failure — a number, not "significant"'),
  objection_tags: z.array(z.enum([
    'price_too_high', 'tried_before_burned', 'dont_trust', 'cant_prove_outcome',
    'too_busy_to_onboard', 'need_internal_approval', 'already_have_alternative', 'diy_with_existing_tools',
    'privacy_concern', 'quality_concern', 'lock_in_fear', 'timing_not_right',
  ])).min(1).max(3),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string(),
});

const YellowFinding = z.object({
  claim: z.string(),
  evidence: z.string(),
  source: z.string(),
  source_url: z.string(),
  date: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string(),
});

const GreenFinding = z.object({
  observation: z.string(),
  insight: z.string(),
  implication: z.string(),
  source: z.string(),
  source_url: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string(),
});

const BlueFinding = z.object({
  claim: z.string(),
  evidence: z.string(),
  source: z.string(),
  source_url: z.string(),
  decision_stage: z.enum([
    // GPT-5 v5 review #4A — schema/prompt alignment. Replaces
    // 'close'/'expansion' (B2B-SaaS-procurement-loaded) with
    // 'decision'/'post_decision_review' (universal across consumer +
    // B2B + clinical + civic). The BLUE planner prompt's tag list now
    // matches this enum; the non-agentic engine should mirror this set.
    'discovery', 'evaluation', 'approval', 'objection_handling', 'decision', 'post_decision_review',
  ]),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string(),
});

const FINDING_SCHEMAS = {
  white:  WhiteFinding,
  red:    RedFinding,
  black:  BlackFinding,
  yellow: YellowFinding,
  green:  GreenFinding,
  blue:   BlueFinding,
};

const HatCoverage = z.enum(['strong', 'adequate', 'insufficient']);

// Per-hat extractor output — findings + summary + angles + coverage.
function makeHatExtractorSchema(hatKey) {
  const Finding = FINDING_SCHEMAS[hatKey];
  return z.object({
    findings:        z.array(Finding),
    summary:         z.string().describe('2-3 sentence summary of what this hat found'),
    content_angles:  z.array(z.string()).min(1).max(4).describe('Content hooks drawn from the findings'),
    coverage:        HatCoverage,
  });
}

// ─── SYNTHESIS SCHEMA (cross-hat + awareness, same shape as engine) ───────

const CrossHatInsight = z.object({
  insight: z.string(),
  hats_involved: z.array(z.enum(['white','red','black','yellow','green','blue'])).min(2).max(3),
  type: z.enum(['contradiction','amplifier','content_opportunity']),
  content_angle: z.string(),
});

const SynthesisOutput = z.object({
  awareness_assessment: z.object({
    primary_stage: z.enum(['unaware','problem_aware','solution_aware','product_aware','most_aware']),
    confidence: z.number().min(0).max(1),
    reasoning: z.string(),
    stage_distribution: z.object({
      unaware: z.number(), problem_aware: z.number(), solution_aware: z.number(),
      product_aware: z.number(), most_aware: z.number(),
    }),
  }),
  cross_hat_insights: z.array(CrossHatInsight).min(3).max(8),
  recommended_pairings: z.array(z.object({
    hat: z.enum(['white','red','black','yellow','green','blue']),
    awareness: z.enum(['unaware','problem_aware','solution_aware','product_aware','most_aware']),
    rationale: z.string(),
  })).min(3).max(5),
});

// ─── HELPERS ───────────────────────────────────────────────────────────────

function zodToClaudeToolSchema(zodSchema) {
  const json = zodToJsonSchema(zodSchema, { target: 'openApi3' });
  return json.definitions?.[Object.keys(json.definitions || {})[0]] || json;
}

function dedupeByUrl(items) {
  const seen = new Set();
  return items.filter(it => {
    const k = it.url || it.link;
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function normalizeForPlanner(items, source) {
  return items.map(it => ({
    title: it.title || '',
    url: it.url || it.link || '',
    snippet: (it.snippet || it.text || '').slice(0, 500),
    source,
    date: it.date || it.publishedDate || null,
  }));
}

// ─── TOOL EXECUTOR — runs a single ToolAction from the planner ────────────

async function executeToolAction({
  action,
  exaKey,
  username,
  geography,
}) {
  const { tool, query, include_domains, subreddit } = action;

  try {
    switch (tool) {
      case 'exa_search':
        return normalizeForPlanner(
          await exaSearch(exaKey, { query, numResults: 6, username }),
          'exa'
        );

      case 'exa_search_on_domains':
        return normalizeForPlanner(
          await exaSearch(exaKey, {
            query,
            numResults: 6,
            includeDomains: include_domains?.length ? include_domains : undefined,
            username,
          }),
          'exa_domain'
        );

      case 'exa_find_similar': {
        // query param is repurposed as anchor URL here
        const results = await exaFindSimilar(exaKey, { url: query, numResults: 8, username });
        return normalizeForPlanner(results, 'exa_similar');
      }

      case 'exa_answer': {
        const { answer, citations } = await exaAnswer(exaKey, { query, text: true, username });
        // Return the citations as evidence rows; include the synthesised answer as a virtual row
        const cites = normalizeForPlanner(citations, 'exa_answer');
        if (answer) {
          cites.unshift({
            title: `Exa synthesised answer: ${query.slice(0, 80)}`,
            url: '',
            snippet: answer.slice(0, 2000),
            source: 'exa_answer_synthesis',
            date: null,
          });
        }
        return cites;
      }

      case 'exa_contents': {
        // query param is repurposed as URL (or comma-separated URLs) here
        const urls = query.split(',').map(u => u.trim()).filter(Boolean);
        const results = await exaContents(exaKey, { urls, username });
        return normalizeForPlanner(results, 'exa_contents');
      }

      case 'reddit_search':
        return normalizeForPlanner(
          await redditSearch({ query, subreddit, num: 10, username }),
          'reddit'
        );

      case 'quora_search':
        return normalizeForPlanner(
          await quoraSearch({ query, num: 10, username }),
          'quora'
        );

      case 'google_news':
        return normalizeForPlanner(
          await googleNews({ query, username }),
          'google_news'
        );

      case 'google_scholar':
        return normalizeForPlanner(
          await googleScholar({ query, num: 10, username }),
          'google_scholar'
        );

      case 'google_search': {
        const { organic_results } = await googleSearch({ query, num: 10, username });
        return normalizeForPlanner(organic_results, 'google');
      }

      case 'google_discussions':
        return normalizeForPlanner(
          await googleDiscussionsAndForums({ query, username }),
          'google_discussions'
        );

      default:
        console.warn(`[agentic-research] Unknown tool: ${tool}`);
        return [];
    }
  } catch (err) {
    console.warn(`[agentic-research] tool ${tool} failed: ${err.message}`);
    return [];
  }
}

// ─── PER-HAT SPECIALIST LOOP ──────────────────────────────────────────────

/**
 * Run one hat specialist. Planner → execute → coverage-check, looping up to
 * MAX_ITERATIONS_PER_HAT. Returns:
 *   { hatKey, evidence, iterations, coverageProgression, hatBundle }
 * where hatBundle is the extractor output (findings/summary/angles/coverage).
 */
async function runHatSpecialist({
  hatKey,
  brief,
  exaKey,
  anthropicClient,
  username,
}) {
  const plannerSystemPrompt = PLANNER_PROMPTS[hatKey];
  if (!plannerSystemPrompt) throw new Error(`No planner prompt for hat: ${hatKey}`);

  const hatDef = DE_BONO_HATS[hatKey];
  const minEvidence = MIN_EVIDENCE_PER_HAT[hatKey];
  const strongEvidence = STRONG_EVIDENCE_PER_HAT[hatKey];

  let accumulatedEvidence = [];
  let iterations = 0;
  const coverageProgression = [];
  const queriesUsed = [];

  while (iterations < MAX_ITERATIONS_PER_HAT) {
    iterations += 1;

    // ── 1. Planner pass ────────────────────────────────────────────────
    const plannerUserMessage = `═══ RESEARCH BRIEF ═══
AUDIENCE: ${brief.audience}
PROBLEM SPACE: ${brief.problem_space}
${brief.product_context ? `PRODUCT CONTEXT: ${brief.product_context}` : ''}
${brief.geography?.length ? `GEOGRAPHY: ${brief.geography.join(', ')}` : ''}
${brief.industry_keywords?.length ? `INDUSTRY KEYWORDS: ${brief.industry_keywords.join(', ')}` : ''}
${brief.vertical_domains?.length ? `VERTICAL DOMAINS (use as include_domains for vertical-specific queries): ${brief.vertical_domains.join(', ')}` : ''}
${brief.pain_points?.length ? `\nKNOWN PAIN POINTS:\n${brief.pain_points.map(p => `- ${p}`).join('\n')}` : ''}

═══ HAT LENS ═══
${hatDef.name}
Question: ${hatDef.question}
${hatDef.description}

═══ ITERATION ${iterations} OF ${MAX_ITERATIONS_PER_HAT} ═══
Evidence gathered so far: ${accumulatedEvidence.length} rows (minimum target ${minEvidence}, strong target ${strongEvidence}).
${accumulatedEvidence.length === 0 ? 'This is the first iteration — plan breadth.' : ''}

${accumulatedEvidence.length > 0 ? `═══ CURRENT EVIDENCE SAMPLE ═══
${accumulatedEvidence.slice(0, 15).map(e => `[${e.source}] ${e.title} — ${e.snippet.slice(0, 200)}`).join('\n\n')}

═══ QUERIES ALREADY USED ═══
${queriesUsed.map(q => `- [${q.tool}] ${q.query}`).join('\n')}` : ''}

═══ YOUR JOB ═══
1. Assess current coverage honestly — is the evidence above sufficient for YOUR hat's quality bar? Be strict.
2. If insufficient or adequate-but-could-be-better: return up to 6 next_actions that fill SPECIFIC gaps. Do NOT repeat queries already used.
3. If strong and adding more would yield diminishing returns: set stop=true and return empty next_actions.

Call the tool \`plan_next_actions\` with your plan.`;

    const plannerSchema = zodToClaudeToolSchema(PlannerOutput);
    // Prompt caching: the hat-specific planner prompt is identical across all
    // 3 iterations + reused as the extractor system prompt. Mark it cacheable
    // so iter 2/3 + the extractor get ~90% input-token discount on these
    // ~3K-4K tokens. 5-min TTL is comfortably > one hat's full lifecycle.
    const plannerResponse = await withAnthropicRetry(`${hatKey}_planner_iter${iterations}`, () => anthropicStream(anthropicClient, {
      model: MODEL,
      max_tokens: MAX_TOKENS_PLANNER,
      system: [{
        type: 'text',
        text: plannerSystemPrompt,
        cache_control: { type: 'ephemeral' },
      }],
      messages: [{ role: 'user', content: plannerUserMessage }],
      tools: [{
        name: 'plan_next_actions',
        description: 'Return coverage assessment and next research actions (or stop).',
        input_schema: plannerSchema,
      }],
      tool_choice: { type: 'tool', name: 'plan_next_actions' },
    }));

    const plan = plannerResponse.content.find(b => b.type === 'tool_use')?.input;
    if (!plan) {
      console.warn(`[agentic-research:${hatKey}] planner returned no plan on iter ${iterations}`);
      break;
    }

    if (plannerResponse.usage) {
      const u = plannerResponse.usage;
      logCost({
        username: username || 'unknown',
        category: 'anthropic',
        operation: `audience_research_agentic_${hatKey}_planner`,
        model: MODEL,
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
        cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
        cache_read_input_tokens: u.cache_read_input_tokens || 0,
      }).catch(() => {});
      if (u.cache_read_input_tokens > 0) {
        console.log(`[agentic-research:${hatKey}] cache HIT iter ${iterations}: read=${u.cache_read_input_tokens} fresh=${u.input_tokens}`);
      }
    }

    coverageProgression.push({
      iteration: iterations,
      coverage: plan.coverage_assessment,
      stop: plan.stop,
      actions_proposed: plan.next_actions.length,
      reasoning: plan.reasoning,
    });

    console.log(`[agentic-research:${hatKey}] iter ${iterations}: coverage=${plan.coverage_assessment}, stop=${plan.stop}, actions=${plan.next_actions.length}`);

    // ── 2. Stop conditions ─────────────────────────────────────────────
    if (plan.stop) break;
    if (plan.coverage_assessment === 'strong' && accumulatedEvidence.length >= strongEvidence) break;
    if (!plan.next_actions?.length) break;

    // ── 3. Execute next actions in parallel ────────────────────────────
    const executions = await Promise.allSettled(
      plan.next_actions.map(action => {
        queriesUsed.push({ tool: action.tool, query: action.query });
        return executeToolAction({ action, exaKey, username });
      })
    );

    for (const r of executions) {
      if (r.status === 'fulfilled') accumulatedEvidence.push(...r.value);
    }
    accumulatedEvidence = dedupeByUrl(accumulatedEvidence);

    console.log(`[agentic-research:${hatKey}] iter ${iterations}: evidence now ${accumulatedEvidence.length} rows`);

    // NOTE: previously had a `if (evidence.length >= strongEvidence) break;`
    // here that exited the loop on RAW URL COUNT. Red Hat exposed the flaw —
    // 32 mixed-quality URLs hit the threshold and killed iteration before
    // the planner got to assess quality. Evidence count is not a quality
    // signal. The top-of-loop check (line 689: planner says 'strong' AND
    // count >= threshold) is the correct exit.
  }

  // ─── FETCH FULL CONTENT for the top N evidence rows ──────────────────
  const topSources = accumulatedEvidence
    .filter(e => e.url && !e.url.startsWith('exa_answer'))
    .slice(0, FETCH_PER_ITERATION * 2);

  const fetched = await Promise.allSettled(
    topSources.map(async (s) => {
      if (s.snippet && s.snippet.length > 800) return { ...s, fullText: s.snippet };
      // Round-6 audit (Agent 1 HI-2): plumb username for Exa contents cost.
      const fullText = await fetchUrlContent(s.url, exaKey, { username, operation: 'agentic_research_fetch_url' });
      return { ...s, fullText: fullText || s.snippet };
    })
  );
  const enriched = fetched
    .filter(f => f.status === 'fulfilled' && f.value.fullText)
    .map(f => f.value);

  // ─── TRIAGE PASS — Sonnet pre-filter to remove noise and curate signal
  // BEFORE the Opus extractor sees the bodies. NO FALLBACK: if triage fails
  // the hat fails — visible to the operator, not silently downgraded. The
  // outer specialist promise's catch will record the error in
  // coverageProgression and the degenerate-bundle guard will refuse the DB
  // write before any bad data persists.
  const triaged = await runSourceTriage({ hatKey, brief, enriched, anthropicClient, username });
  if (!Array.isArray(triaged) || triaged.length === 0) {
    throw new Error(`Triage returned no usable sources for ${hatKey}. Hat aborts.`);
  }

  // ─── EXTRACTOR PASS — produce typed findings for this hat ────────────
  const hatBundle = await runHatExtractor({
    hatKey,
    brief,
    enriched: triaged,
    anthropicClient,
    username,
  });

  return {
    hatKey,
    evidence_count: accumulatedEvidence.length,
    iterations,
    coverageProgression,
    queriesUsed,
    hatBundle,
  };
}

// ─── SOURCE TRIAGE (Haiku pre-filter before Opus extractor) ───────────────

const SourceTriageOutput = z.object({
  curated: z.array(z.object({
    url: z.string(),
    title: z.string(),
    relevance_score: z.number().min(0).max(10).describe('0-10: 10 = signal-rich for this hat, 0 = irrelevant or anti-bot stub'),
    curated_excerpt: z.string().describe('Up to 1500 chars of signal-bearing text from this source. Drop nav, sidebars, related articles, footers, marketing fluff. Keep verbatim quotes, named entities, dollar amounts, dates, technical specifics.'),
    reason: z.string().describe('Why this excerpt was kept (or why score is low)'),
  })),
});

/**
 * Pre-filter pass over enriched source bodies BEFORE the Opus extractor.
 *
 * Why: each fetched body is 3-5K characters. Most of that is noise — site
 * navigation, related-articles widgets, comment threads, marketing fluff
 * inside news articles. Feeding the full bodies to Opus extractor wastes
 * input tokens on noise, AND tempts the extractor to weigh weak signals
 * because they're physically present in the input.
 *
 * Sonnet 4.6 (TRIAGE_MODEL) scores relevance and pulls signal-bearing
 * excerpts. ONE call per hat over ALL fetched sources at once.
 *
 * NO FALLBACK. If triage fails (Anthropic error after retry, schema
 * mismatch, empty result), this function throws. The hat then aborts via
 * the outer specialist promise's catch, the error is recorded in the
 * coverageProgression, and the degenerate-bundle guard refuses the DB
 * write. Failures are visible to the operator — never papered over with
 * a silent "use raw bodies" fallback.
 */
async function runSourceTriage({ hatKey, brief, enriched, anthropicClient, username }) {
  if (!enriched.length) {
    throw new Error(`runSourceTriage(${hatKey}): zero enriched sources — fetcher upstream produced nothing usable`);
  }

  const hatDef = DE_BONO_HATS[hatKey];
  const plannerPrompt = PLANNER_PROMPTS[hatKey];

  const systemPrompt = `You are the SOURCE TRIAGE agent for the ${hatDef.name.toUpperCase()} hat specialist.

The downstream Opus extractor has a strict quality bar — it will reject weak signals
and refuse to pad. Your job is to give it ONLY signal-bearing excerpts so it can do
its work without wading through noise.

═══ HAT QUALITY BAR (the extractor's standard) ═══
${plannerPrompt.split('YOUR QUALITY BAR (non-negotiable):')[1]?.split('PRIMARY TOOLS')[0]?.trim() || 'unknown'}

═══ YOUR TRIAGE RULES ═══
1. Score each source 0-10 for relevance to this hat's quality bar.
2. Produce a curated_excerpt (up to 1500 chars) that contains ONLY signal-bearing text:
   - KEEP: verbatim quotes, named entities (companies, courts, regulators), dollar amounts, dates, percentages, technical specifics, decision triggers, dramatic phrasing.
   - DROP: site navigation, "related articles" widgets, header/footer boilerplate, generic marketing copy ("our customers love us"), anti-bot interstitials, login walls.
3. If the source is anti-bot stub content (e.g. "please wait for verification", "are you a robot", under 200 chars), score 0 and curated_excerpt should be empty.
4. NEVER fabricate. If a source contains no usable text, score 0 and explain in reason.
5. Return ALL sources — even score-0 ones. The extractor decides what to use; you're triaging, not deleting.

Return your triage via the \`triage_sources\` tool.`;

  const userMessage = `═══ RESEARCH BRIEF ═══
AUDIENCE: ${brief.audience}
PROBLEM SPACE: ${brief.problem_space}

═══ SOURCES TO TRIAGE (${enriched.length}) ═══
${enriched.map((s, i) => `\n--- [${i+1}] ${s.title || '(no title)'} (${s.url}) ---\n${(s.fullText || s.snippet || '').slice(0, 4000)}`).join('\n')}

═══ INSTRUCTION ═══
Score and curate each source. Return curated[] with ${enriched.length} entries (one per source, in the same order).`;

  const toolSchema = zodToClaudeToolSchema(SourceTriageOutput);
  const response = await withAnthropicRetry(`${hatKey}_triage`, () => anthropicStream(anthropicClient, {
    model: TRIAGE_MODEL,
    max_tokens: MAX_TOKENS_TRIAGE,
    // Cache the (long) system prompt — same hat reuses on every run.
    system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'triage_sources',
      description: 'Score and produce signal-bearing excerpts from each source.',
      input_schema: toolSchema,
    }],
    tool_choice: { type: 'tool', name: 'triage_sources' },
  }));

  if (response.usage) {
    const u = response.usage;
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: `audience_research_agentic_${hatKey}_triage`,
      model: TRIAGE_MODEL,
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
      cache_read_input_tokens: u.cache_read_input_tokens || 0,
    }).catch(() => {});
  }

  const raw = response.content.find(b => b.type === 'tool_use')?.input;
  const parsed = SourceTriageOutput.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues?.[0];
    const reason = `${firstIssue?.path?.join('.') || '<root>'} — ${firstIssue?.message || 'unknown'}`;
    throw new Error(`runSourceTriage(${hatKey}): tool output failed schema validation: ${reason}`);
  }

  const curatedByUrl = new Map(parsed.data.curated.map(c => [c.url, c]));
  let dropped = 0;
  const result = enriched.map((s) => {
    const c = curatedByUrl.get(s.url);
    if (!c) return s; // triage missed this URL — pass through full body
    if (c.relevance_score === 0 && !c.curated_excerpt) {
      dropped += 1;
      return null; // drop entirely
    }
    return {
      ...s,
      fullText: c.curated_excerpt || s.fullText,
      _triage_score: c.relevance_score,
      _triage_reason: c.reason,
    };
  }).filter(Boolean);

  console.log(`[agentic-research:${hatKey}] triage: kept ${result.length}/${enriched.length} sources, dropped ${dropped} as noise/stubs`);
  return result;
}

/**
 * The extractor takes enriched source material and produces the typed
 * hat bundle (findings + summary + angles + coverage). Separate call from
 * the planner so the extractor prompt can be focused on schema compliance.
 */
async function runHatExtractor({
  hatKey,
  brief,
  enriched,
  anthropicClient,
  username,
}) {
  const hatDef = DE_BONO_HATS[hatKey];
  const schema = makeHatExtractorSchema(hatKey);
  const toolSchema = zodToClaudeToolSchema(schema);
  const plannerPrompt = PLANNER_PROMPTS[hatKey];
  const minFindings = MIN_EVIDENCE_PER_HAT[hatKey];

  // Extractor system prompt is split into two cacheable blocks:
  //  Block A: hat-specific planner prompt (already cached from planner runs)
  //  Block B: extractor-mode addendum (stable per hat across runs)
  // Plus an optional uncached retry hint that the retry path appends.
  const extractorAddendum = `═══ EXTRACTOR MODE ═══
You have just finished the search planning. Now extract structured findings from the source material below.

QUALITY RULES (applied to every finding you extract):
- No claim without a source. If you can't attribute it, drop it.
- No summaries without specifics. Numbers, names, dates.
- raw_ammunition field is MANDATORY. It's what the downstream writer injects into scripts. It must be SPECIFIC and VERBATIM where applicable.
- Every finding must pass the "could I write a hook from this?" test. Bland-but-true gets cut.
- Minimum ${minFindings} findings is a FLOOR for "adequate" coverage. If you can't produce ${minFindings} strong findings, set coverage='insufficient' — do NOT pad.

COVERAGE GRADING:
- strong: exceeds ${minFindings} findings with high-confidence sources and specific data
- adequate: meets ${minFindings} findings at mixed confidence
- insufficient: below ${minFindings} findings, or mostly low-confidence material

═══ SCHEMA COMPLIANCE (CRITICAL) ═══
Your tool output MUST match the schema exactly:
- findings: ARRAY of objects (not a string, not one big object).
- summary: single string.
- content_angles: ARRAY of 1-4 strings.
- coverage: one of "strong" | "adequate" | "insufficient".
If you would exceed the response budget, cut findings to the strongest N — do NOT summarise them into one string. An array of 5 solid findings beats a truncated array of 15.`;

  const userMessage = `═══ RESEARCH BRIEF ═══
AUDIENCE: ${brief.audience}
PROBLEM SPACE: ${brief.problem_space}

═══ ENRICHED SOURCE MATERIAL FOR ${hatDef.name.toUpperCase()} (${enriched.length} sources) ═══
${enriched.map(s => `\n--- ${s.title || '(no title)'} (${s.url}) [${s.source}] ---\n${(s.fullText || s.snippet || '').slice(0, 4000)}`).join('\n')}

═══ INSTRUCTIONS ═══
Extract structured findings into the ${hatKey} hat schema using the \`extract_hat_findings\` tool. Grade coverage honestly.`;

  // Validates Claude's tool_use output against the Zod schema. On shape
  // failure we retry once with higher max_tokens + explicit reminder,
  // because the common failure mode is token-limit truncation producing
  // malformed JSON (e.g. findings arrives as a giant string).
  async function callExtractor(maxTokens, retryHint = '') {
    // Build system as an array of cacheable blocks. The planner prompt was
    // just used in the planner iterations of this same hat → cache hit. The
    // extractor addendum is stable per hat → cache hit on iter retries.
    // The retryHint (if present) is the only dynamic, uncached portion.
    const systemBlocks = [
      { type: 'text', text: plannerPrompt, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: extractorAddendum, cache_control: { type: 'ephemeral' } },
    ];
    if (retryHint) systemBlocks.push({ type: 'text', text: retryHint });
    const response = await withAnthropicRetry(`${hatKey}_extract`, () => anthropicStream(anthropicClient, {
      model: MODEL,
      max_tokens: maxTokens,
      system: systemBlocks,
      messages: [{ role: 'user', content: userMessage }],
      tools: [{
        name: 'extract_hat_findings',
        description: `Extract typed ${hatKey}-hat findings from the source material.`,
        input_schema: toolSchema,
      }],
      tool_choice: { type: 'tool', name: 'extract_hat_findings' },
    }));
    if (response.usage) {
      const u = response.usage;
      logCost({
        username: username || 'unknown',
        category: 'anthropic',
        operation: `audience_research_agentic_${hatKey}_extract`,
        model: MODEL,
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
        cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
        cache_read_input_tokens: u.cache_read_input_tokens || 0,
      }).catch(() => {});
      if (u.cache_read_input_tokens > 0) {
        console.log(`[agentic-research:${hatKey}] extractor cache HIT: read=${u.cache_read_input_tokens} fresh=${u.input_tokens}`);
      }
    }
    return response.content.find(b => b.type === 'tool_use')?.input;
  }

  // Returns { valid:true, data } or { valid:false, reason } — never throws.
  function validateShape(raw) {
    if (!raw || typeof raw !== 'object') {
      return { valid: false, reason: 'tool_use.input missing or non-object' };
    }
    const parse = schema.safeParse(raw);
    if (parse.success) return { valid: true, data: parse.data };
    const firstIssue = parse.error.issues?.[0];
    return {
      valid: false,
      reason: `zod: ${firstIssue?.path?.join('.') || '<root>'} — ${firstIssue?.message || 'unknown'}`,
    };
  }

  let rawBundle = await callExtractor(MAX_TOKENS_EXTRACTOR);
  let validation = validateShape(rawBundle);
  if (!validation.valid) {
    console.warn(`[agentic-research:${hatKey}] extractor shape fail (${validation.reason}). Retrying with explicit reminder.`);
    const retryHint = `REMINDER: Your previous attempt failed schema validation: ${validation.reason}. Emit findings as an ARRAY of objects. If you must cut scope, keep fewer findings — do NOT collapse them into a string.`;
    rawBundle = await callExtractor(MAX_TOKENS_EXTRACTOR, retryHint);
    validation = validateShape(rawBundle);
  }

  if (!validation.valid) {
    // NO FALLBACK. Surface the failure — operator needs to see it.
    throw new Error(`runHatExtractor(${hatKey}): tool output failed schema validation after retry: ${validation.reason}`);
  }
  return validation.data;
}

// ─── SYNTHESIS ─────────────────────────────────────────────────────────────

async function runSynthesis({
  brief,
  hatResults,
  anthropicClient,
  username,
}) {
  const hatBundles = {};
  for (const r of hatResults) {
    hatBundles[r.hatKey] = r.hatBundle;
  }

  const systemPrompt = `You are the SYNTHESIS LAYER of an agentic audience-research engine.

Six specialist sub-agents just completed per-hat research. Your job is to:
1. Produce 3-8 CROSS-HAT INSIGHTS that emerge only when multiple hats are combined.
2. Assess the audience's SCHWARTZ AWARENESS STAGE from the evidence.
3. Recommend 3-5 HAT × AWARENESS PAIRINGS for content production.

═══ CROSS-HAT INSIGHT TYPES ═══
- contradiction: where facts (White) contradict feelings (Red), or aspirations (Yellow) conflict with fears (Black)
- amplifier: where two hats reinforce each other (e.g. Black distrust + Red overwhelm = "need help but don't trust anyone offering it")
- content_opportunity: where a hat pairing produces a strong content angle that neither hat alone would suggest

Each insight must name 2-3 hats_involved and suggest a one-sentence content_angle.

═══ SCHWARTZ STAGES ═══
unaware → problem_aware → solution_aware → product_aware → most_aware
Weigh the LANGUAGE in the evidence. If Red-Hat quotes are "I know I need to fix this but I don't know where to start" → problem_aware. If Blue-Hat evidence shows they are comparing specific vendors → product_aware. Stage distribution must sum to ~1.0.

═══ RECOMMENDED PAIRINGS ═══
Based on the evidence, which 3-5 hat × awareness combinations will produce the most shareable content? Draw from the HAT × AWARENESS compatibility heuristics:
- Unaware × Red = electric (voice the feeling before they've named it)
- Problem_aware × Red or Black = peak (voice their frustration OR the scars they carry)
- Solution_aware × Green = peak (contrarian reframes move them to your category)
- Product_aware × Yellow or Blue = peak (success stories + stakeholder talking points)
- Most_aware × Blue = peak (remove the last procedural friction)

═══ QUALITY RULES ═══
- Insights must be grounded in the findings above, not fabricated.
- If a hat came back "insufficient", do not lean heavily on it in pairings.
- Awareness confidence (0-1) should reflect how clearly the evidence points to one stage. Mixed-stage audiences get lower confidence.`;

  const userMessage = `═══ RESEARCH BRIEF ═══
AUDIENCE: ${brief.audience}
PROBLEM SPACE: ${brief.problem_space}
${brief.product_context ? `PRODUCT CONTEXT: ${brief.product_context}` : ''}

═══ PER-HAT BUNDLES (from specialist sub-agents) ═══

${Object.entries(hatBundles).map(([hat, bundle]) => {
  // Defensive coercion — malformed extractor output (e.g. findings-as-string
  // from a truncated tool call) must not crash synthesis. A hat with no
  // usable findings just gets reported as such and downgraded in pairings.
  const findingsArr = Array.isArray(bundle.findings) ? bundle.findings : [];
  const anglesArr   = Array.isArray(bundle.content_angles) ? bundle.content_angles : [];
  const coverage    = typeof bundle.coverage === 'string' ? bundle.coverage : 'insufficient';
  const summary     = typeof bundle.summary === 'string' ? bundle.summary : '(no summary)';
  return `
⬥ ${hat.toUpperCase()} HAT (coverage: ${coverage})
Summary: ${summary}
Findings (${findingsArr.length}):
${findingsArr.slice(0, 8).map((f, i) => {
  if (!f || typeof f !== 'object') return `  ${i+1}. (malformed finding)`;
  if (hat === 'red') return `  ${i+1}. "${f.verbatim_quote}" — ${f.source} [${f.emotion_tags?.join(', ')}]`;
  if (hat === 'black') return `  ${i+1}. ${f.claim} (magnitude: ${f.magnitude}) — ${f.source} [${f.objection_tags?.join(', ')}]`;
  if (hat === 'green') return `  ${i+1}. obs=${f.observation} / insight=${f.insight} / implication=${f.implication}`;
  if (hat === 'blue') return `  ${i+1}. [${f.decision_stage}] ${f.claim} — ${f.source}`;
  return `  ${i+1}. ${f.claim} (${f.data_point || f.evidence}) — ${f.source}`;
}).join('\n')}
Content angles: ${anglesArr.join(' | ')}
`;
}).join('\n')}

═══ YOUR JOB ═══
Call the \`produce_synthesis\` tool with cross_hat_insights, awareness_assessment, and recommended_pairings.`;

  const toolSchema = zodToClaudeToolSchema(SynthesisOutput);

  // Same shape-validate-and-retry pattern as the extractor. Synthesis
  // handles all six hat bundles in one call; the output must include
  // awareness_assessment + cross_hat_insights + recommended_pairings in
  // full. 8000 was not enough budget; start at 16000 and retry at 24000
  // if Claude elides a required field.
  async function callSynthesis(maxTokens, retryHint = '') {
    // Synthesis system prompt is stable across runs (only the user message
    // varies per brand bundle) → mark cacheable. Helps when synthesis
    // retries on shape failure within the same minute.
    const systemBlocks = [
      { type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } },
    ];
    if (retryHint) systemBlocks.push({ type: 'text', text: retryHint });
    const response = await withAnthropicRetry('synthesis', () => anthropicStream(anthropicClient, {
      model: MODEL,
      max_tokens: maxTokens,
      system: systemBlocks,
      messages: [{ role: 'user', content: userMessage }],
      tools: [{
        name: 'produce_synthesis',
        description: 'Return cross-hat insights, awareness assessment, and recommended pairings.',
        input_schema: toolSchema,
      }],
      tool_choice: { type: 'tool', name: 'produce_synthesis' },
    }));
    if (response.usage) {
      const u = response.usage;
      logCost({
        username: username || 'unknown',
        category: 'anthropic',
        operation: 'audience_research_agentic_synthesis',
        model: MODEL,
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
        cache_creation_input_tokens: u.cache_creation_input_tokens || 0,
        cache_read_input_tokens: u.cache_read_input_tokens || 0,
      }).catch(() => {});
      if (u.cache_read_input_tokens > 0) {
        console.log(`[agentic-research:synthesis] cache HIT: read=${u.cache_read_input_tokens} fresh=${u.input_tokens}`);
      }
    }
    return response.content.find(b => b.type === 'tool_use')?.input;
  }

  function validateSynth(raw) {
    if (!raw || typeof raw !== 'object') {
      return { valid: false, reason: 'tool_use.input missing or non-object' };
    }
    const parse = SynthesisOutput.safeParse(raw);
    if (parse.success) return { valid: true, data: parse.data };
    const firstIssue = parse.error.issues?.[0];
    return {
      valid: false,
      reason: `zod: ${firstIssue?.path?.join('.') || '<root>'} — ${firstIssue?.message || 'unknown'}`,
    };
  }

  let rawSynth = await callSynthesis(MAX_TOKENS_SYNTHESIS);
  let validation = validateSynth(rawSynth);
  if (!validation.valid) {
    console.warn(`[agentic-research:synthesis] shape fail (${validation.reason}). Retrying with explicit reminder.`);
    const retryHint = `REMINDER: Your previous attempt failed schema validation: ${validation.reason}. The \`produce_synthesis\` tool REQUIRES:
- awareness_assessment.primary_stage (one of the 5 Schwartz stages)
- awareness_assessment.confidence (0-1)
- awareness_assessment.reasoning (string)
- awareness_assessment.stage_distribution (all 5 keys, numbers summing ~1.0)
- cross_hat_insights: 3-8 items
- recommended_pairings: 3-5 items
Emit ALL required fields. NO omission, no truncation.`;
    rawSynth = await callSynthesis(MAX_TOKENS_SYNTHESIS, retryHint);
    validation = validateSynth(rawSynth);
  }

  if (!validation.valid) {
    throw new Error(`Synthesis failed schema after retry: ${validation.reason}`);
  }
  return validation.data;
}

// ─── ORCHESTRATOR ──────────────────────────────────────────────────────────

/**
 * Run agentic audience research. Shape-compatible with runAudienceResearch:
 * the returned output is identical to what the medium/surface/deep path
 * returns from audienceResearchEngine.js — same AudienceResearchOutput
 * schema, same _meta fields plus _meta.agentic=true and
 * _meta.per_hat_iterations.
 *
 * @param {object} params
 * @param {object} params.brief        — { audience, problem_space, product_context, geography, ... }
 * @param {string} params.userId       — for Exa key resolution
 * @param {string} [params.username]   — for cost logging
 * @returns {Promise<object>}          — AudienceResearchOutput + _meta
 */
export async function runAgenticAudienceResearch({ brief, userId, username, anthropicKey: passedAnthropicKey = null, userEmail = null }) {
  if (!brief?.audience) throw new Error('Research brief must include an audience');
  if (!brief?.problem_space) throw new Error('Research brief must include a problem_space');

  // Round-5/7/8: per-user API key resolution via getUserKeys() ONLY.
  // No legacy resolveExaKey fallback (per Stuart's NO-FALLBACKS rule —
  // a user with only the legacy linkedin_config.exa_api_key set must
  // migrate to user_api_keys.exa_key). Falls through to env only when
  // the resolved user is owner/shared per getUserKeys' own gating.
  let anthropicKey = passedAnthropicKey;
  let exaKey = null;
  if (!anthropicKey || !exaKey) {
    try {
      const { getUserKeys } = await import('./getUserKeys.js');
      const userKeys = await getUserKeys(userId, userEmail);
      anthropicKey = anthropicKey || userKeys?.anthropicKey || null;
      exaKey = userKeys?.exaKey || null;
    } catch (kerr) {
      console.warn(`[agentic-research] getUserKeys failed: ${kerr.message} — falling back to legacy resolution`);
    }
  }
  if (!anthropicKey) anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for agentic audience research');

  // NO FALLBACK. Stuart's rule. The legacy resolveExaKey path
  // (linkedin_config table) was a holdover from a deprecated UI; if a
  // user has only that configured and not user_api_keys.exa_key, it's
  // a config-migration job for them, not a silent fallback. Throw.
  if (!exaKey) {
    throw new Error('Exa API key required for agentic audience research. Set user_api_keys.exa_key for this user or set EXA_API_KEY env (owner only).');
  }

  const anthropicClient = new Anthropic({ apiKey: anthropicKey });
  const startTime = Date.now();

  console.log(`[agentic-research] Starting agentic research: "${brief.audience}" × "${brief.problem_space}"`);
  console.log(`[agentic-research] Spawning 6 hat specialists in parallel (Opus 4.7, up to ${MAX_ITERATIONS_PER_HAT} iterations each)`);

  // ── Run all 6 specialists in parallel ────────────────────────────────
  // NO FALLBACK on individual specialist failure. If any hat throws, the
  // entire run aborts with the underlying error — operator sees exactly
  // what broke. Promise.allSettled-then-pick-survivors hides failures and
  // allows degraded data through. Promise.all here means: any hat errors,
  // run errors. The runner script logs the error and refuses any DB write.
  const hatKeys = ['white', 'red', 'black', 'yellow', 'green', 'blue'];
  const specialistPromises = hatKeys.map(hatKey =>
    runHatSpecialist({
      hatKey,
      brief,
      exaKey,
      anthropicClient,
      username,
    })
  );

  const hatResults = await Promise.all(specialistPromises);
  const specialistDuration = Date.now() - startTime;

  console.log(`[agentic-research] All 6 specialists complete in ${specialistDuration}ms`);
  for (const r of hatResults) {
    const findingsLen = Array.isArray(r.hatBundle.findings) ? r.hatBundle.findings.length : 0;
    console.log(`  ${r.hatKey}: ${r.iterations} iterations, ${r.evidence_count} evidence, coverage=${r.hatBundle.coverage}, ${findingsLen} findings`);
  }

  // ── Degenerate-bundle guard ─────────────────────────────────────────
  // Run 8 demonstrated the failure mode: an Anthropic capacity blip caused
  // ALL specialists to error, each fell back to an empty bundle, and the
  // orchestrator dutifully ran synthesis on those empty bundles + persisted
  // the result — overwriting the brand's previously-good audience_research
  // with all-hats-insufficient garbage. This guard refuses to proceed when
  // the bundle is degenerate, so the caller can fall back to whatever good
  // data is already on file rather than overwriting it.
  const totalFindings = hatResults.reduce(
    (s, r) => s + (Array.isArray(r.hatBundle.findings) ? r.hatBundle.findings.length : 0),
    0,
  );
  const totalIterations = hatResults.reduce((s, r) => s + (r.iterations || 0), 0);
  const erroredCount = hatResults.filter(r => r.coverageProgression?.[0]?.error).length;

  // Threshold: across all 6 hats we should have AT LEAST 12 findings (2/hat
  // average) AND have actually iterated (totalIterations > 0). If we're
  // below either threshold, something has gone catastrophically wrong —
  // throw so the run script can decide what to do instead of writing junk.
  const MIN_TOTAL_FINDINGS = 12;
  if (totalFindings < MIN_TOTAL_FINDINGS || totalIterations === 0) {
    const msg = `Specialist run is degenerate — totalFindings=${totalFindings} totalIterations=${totalIterations} erroredHats=${erroredCount}/6. Refusing to run synthesis or persist; existing data on file is preserved.`;
    console.error(`[agentic-research] DEGENERATE BUNDLE — ${msg}`);
    const e = new Error(msg);
    e.code = 'AGENTIC_RESEARCH_DEGENERATE';
    e.totalFindings = totalFindings;
    e.totalIterations = totalIterations;
    e.erroredHats = erroredCount;
    throw e;
  }

  // Checkpoint the specialist output BEFORE synthesis runs. Specialists are
  // the expensive part (~6 × Opus 4.7 × up to 3 iters each). If synthesis
  // crashes we want to be able to re-run JUST synthesis against this
  // checkpoint rather than re-paying for specialists.
  let checkpointPath = null;
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    checkpointPath = pathJoin(tmpdir(), `agentic-research-checkpoint-${stamp}.json`);
    writeFileSync(checkpointPath, JSON.stringify({
      brief,
      hatResults,
      specialistDuration,
      startedAt: new Date(startTime).toISOString(),
    }, null, 2));
    console.log(`[agentic-research] Specialist checkpoint written to ${checkpointPath}`);
  } catch (err) {
    console.warn(`[agentic-research] Could not write specialist checkpoint: ${err.message}`);
  }

  // ── Synthesis pass ───────────────────────────────────────────────────
  console.log('[agentic-research] Running synthesis pass...');
  const synthesis = await runSynthesis({
    brief,
    hatResults,
    anthropicClient,
    username,
  });

  // ── Package output in AudienceResearchOutput shape ───────────────────
  const hats = {};
  for (const r of hatResults) {
    hats[r.hatKey] = r.hatBundle;
  }

  const totalEvidence = hatResults.reduce((sum, r) => sum + r.evidence_count, 0);
  const perHatIterations = Object.fromEntries(
    hatResults.map(r => [r.hatKey, r.iterations])
  );

  const output = {
    version: 2,
    researched_at: new Date().toISOString(),
    research_brief: brief,
    depth: 'agentic',
    awareness_assessment: synthesis.awareness_assessment,
    hats,
    cross_hat_insights: synthesis.cross_hat_insights,
    recommended_pairings: synthesis.recommended_pairings,
    _meta: {
      agentic: true,
      model: MODEL,
      max_iterations_per_hat: MAX_ITERATIONS_PER_HAT,
      per_hat_iterations: perHatIterations,
      per_hat_evidence_count: Object.fromEntries(
        hatResults.map(r => [r.hatKey, r.evidence_count])
      ),
      per_hat_coverage_progression: Object.fromEntries(
        hatResults.map(r => [r.hatKey, r.coverageProgression])
      ),
      per_hat_queries_used: Object.fromEntries(
        hatResults.map(r => [r.hatKey, r.queriesUsed])
      ),
      sources_searched: totalEvidence,
      duration_ms: Date.now() - startTime,
      specialist_duration_ms: specialistDuration,
      synthesis_duration_ms: Date.now() - startTime - specialistDuration,
    },
  };

  console.log(`[agentic-research] Complete in ${output._meta.duration_ms}ms. Awareness: ${synthesis.awareness_assessment.primary_stage} (${Math.round(synthesis.awareness_assessment.confidence * 100)}%). Cross-hat insights: ${synthesis.cross_hat_insights?.length || 0}`);

  return output;
}

// ─── CHECKPOINT RESUME ─────────────────────────────────────────────────────

/**
 * Re-run synthesis against a pre-computed specialist checkpoint. The
 * checkpoint is the JSON dumped by runAgenticAudienceResearch after all
 * specialists finish but BEFORE synthesis. Use this when synthesis crashed
 * but specialists succeeded — recovers the $5 of specialist work without
 * re-paying.
 *
 * Checkpoint shape: { brief, hatResults, specialistDuration, startedAt }.
 */
export async function runSynthesisFromCheckpoint({ checkpoint, anthropicClient, username }) {
  if (!checkpoint?.brief) throw new Error('Checkpoint missing brief');
  if (!Array.isArray(checkpoint?.hatResults)) throw new Error('Checkpoint missing hatResults');
  const { brief, hatResults, specialistDuration = 0 } = checkpoint;

  // Degenerate-bundle guard — same as the orchestrator. A checkpoint built
  // during a catastrophic specialist failure must not be promoted to the DB.
  const totalFindings = hatResults.reduce(
    (s, r) => s + (Array.isArray(r.hatBundle?.findings) ? r.hatBundle.findings.length : 0),
    0,
  );
  if (totalFindings < 12) {
    const e = new Error(`Checkpoint is degenerate (totalFindings=${totalFindings}). Refusing to synthesise.`);
    e.code = 'AGENTIC_RESEARCH_DEGENERATE_CHECKPOINT';
    throw e;
  }

  console.log(`[agentic-research:resume] Synthesis-only from checkpoint (${hatResults.length} hats, ${totalFindings} total findings, specialist work took ${specialistDuration}ms)`);
  const synthStart = Date.now();
  const synthesis = await runSynthesis({ brief, hatResults, anthropicClient, username });
  const synthesisDuration = Date.now() - synthStart;

  const hats = {};
  for (const r of hatResults) hats[r.hatKey] = r.hatBundle;
  const totalEvidence = hatResults.reduce((sum, r) => sum + (r.evidence_count || 0), 0);

  const output = {
    version: 2,
    researched_at: new Date().toISOString(),
    research_brief: brief,
    depth: 'agentic',
    awareness_assessment: synthesis.awareness_assessment,
    hats,
    cross_hat_insights: synthesis.cross_hat_insights,
    recommended_pairings: synthesis.recommended_pairings,
    _meta: {
      agentic: true,
      model: MODEL,
      max_iterations_per_hat: MAX_ITERATIONS_PER_HAT,
      per_hat_iterations: Object.fromEntries(hatResults.map(r => [r.hatKey, r.iterations])),
      per_hat_evidence_count: Object.fromEntries(hatResults.map(r => [r.hatKey, r.evidence_count])),
      per_hat_coverage_progression: Object.fromEntries(hatResults.map(r => [r.hatKey, r.coverageProgression])),
      per_hat_queries_used: Object.fromEntries(hatResults.map(r => [r.hatKey, r.queriesUsed])),
      sources_searched: totalEvidence,
      duration_ms: specialistDuration + synthesisDuration,
      specialist_duration_ms: specialistDuration,
      synthesis_duration_ms: synthesisDuration,
      resumed_from_checkpoint: true,
    },
  };

  console.log(`[agentic-research:resume] Complete in ${synthesisDuration}ms. Awareness: ${synthesis.awareness_assessment.primary_stage} (${Math.round(synthesis.awareness_assessment.confidence * 100)}%). Cross-hat insights: ${synthesis.cross_hat_insights?.length || 0}`);
  return output;
}

// ─── EXPORTS ───────────────────────────────────────────────────────────────

export default {
  runAgenticAudienceResearch,
  runSynthesisFromCheckpoint,
  MAX_ITERATIONS_PER_HAT,
  MIN_EVIDENCE_PER_HAT,
  STRONG_EVIDENCE_PER_HAT,
};

// Re-export internals used by smoke tests (coverage-loop assertions).
export {
  MAX_ITERATIONS_PER_HAT,
  MIN_EVIDENCE_PER_HAT,
  STRONG_EVIDENCE_PER_HAT,
  PLANNER_PROMPTS,
  FINDING_SCHEMAS,
  SynthesisOutput,
  makeHatExtractorSchema,
};
