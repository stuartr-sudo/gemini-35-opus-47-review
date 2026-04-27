/**
 * Audience Research Engine — DeBono × Schwartz (v2)
 *
 * Phase 4 of the Fichtean Writer. Full rewrite from the v1 prototype.
 *
 * Takes a research brief (or brand profile → auto-extracted brief) and runs
 * deep audience research across six DeBono thinking hats:
 *
 *   1. Per-hat search queries — different strategies per hat, depth-controlled
 *   2. Full content fetch — search snippets are insufficient, real data is in
 *      article bodies. Every promising result is fetched.
 *   3. Per-hat Claude analysis — typed schemas per hat (emotion_tags on Red,
 *      objection_tags on Black, decision_stage on Blue)
 *   4. Cross-hat synthesis — contradictions, amplifiers, content opportunities
 *   5. Awareness classification — evidence-based Schwartz stage assessment
 *
 * CRITICAL DESIGN PRINCIPLE: RAW AMMUNITION OVER SUMMARIES.
 * Every quote stored must be verbatim from the source. The writer gets
 * "$22,400 over eight months and got three leads" — not "businesses worry
 * about wasted ad spend." If it can't find real data, it says so — it
 * doesn't fabricate depth.
 *
 * QUALITY BAR: Every claim has a source, every emotion has a real quote,
 * every risk has a documented failure. No generalisations.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { fetchUrlContent } from './newsjackScorer.js';
import { getUserKeys } from './getUserKeys.js';
import { logCost } from './costLogger.js';
import {
  DE_BONO_HATS,
  SCHWARTZ_AWARENESS_STAGES,
} from './fichteanWriter/core/deBonoSchwartz.js';

// ─── DEPTH TIERS ───────────────────────────────────────────────────────────

const DEPTH_CONFIG = {
  surface: { queriesPerHat: 4,  fetchPerHat: 3,  label: 'Fast draft — 3-5 searches per hat' },
  medium:  { queriesPerHat: 10, fetchPerHat: 6,  label: 'Production — 8-12 searches per hat' },
  deep:    { queriesPerHat: 20, fetchPerHat: 10, label: 'Full analysis — 15-25 searches per hat' },
  agentic: { queriesPerHat: 'adaptive', fetchPerHat: 'adaptive', label: 'Agentic — per-hat specialist sub-agents with adaptive query refinement' },
};

const MINIMUM_FINDINGS = {
  white: 8, red: 6, black: 8, yellow: 6, green: 5, blue: 6,
};

// Minimums scale with depth
function getMinFindings(hatKey, depth) {
  const base = MINIMUM_FINDINGS[hatKey];
  if (depth === 'surface') return Math.max(2, Math.floor(base * 0.4));
  if (depth === 'medium') return Math.max(3, Math.floor(base * 0.7));
  return base;
}

// ─── PER-HAT SEARCH STRATEGIES ────────────────────────────────────────────

/**
 * Each hat has a specific search strategy with query templates,
 * source priorities, and quality gates. The methodology here is
 * what produces deep research vs surface-level summaries.
 */
function buildHatQueries(briefIn, depth) {
  // Accept both camelCase (legacy) and snake_case (extractBriefFromProfile
  // emits snake_case to match the rest of the brief schema). The engine
  // stays tolerant either way.
  const audience = briefIn.audience;
  const problemSpace = briefIn.problemSpace || briefIn.problem_space;
  const productContext = briefIn.productContext || briefIn.product_context;
  const geography = briefIn.geography;
  const industryKeywords = briefIn.industryKeywords || briefIn.industry_keywords;
  const verticalDomains = briefIn.verticalDomains || briefIn.vertical_domains;
  return buildHatQueriesInner({ audience, problemSpace, productContext, geography, industryKeywords, verticalDomains }, depth);
}

function buildHatQueriesInner({ audience, problemSpace, productContext, geography, industryKeywords, verticalDomains }, depth) {
  // industryKeywords (optional): array of brand-specific terms to fold into
  //   queries when the vertical is known. Example for an insurance brand:
  //   ['product liability', 'subrogation', 'CPSC', 'additional insured'].
  //   Example for a contractor SaaS: ['change order', 'lien waiver', 'GC contract'].
  //   When null, queries stay vertical-neutral.
  // verticalDomains (optional): array of high-trust domains specific to the
  //   vertical. Example for insurance: ['lawreview.law.miami.edu',
  //   'insurancejournal.com', 'iii.org']. When null, generic-trust domains
  //   are used.
  const config = DEPTH_CONFIG[depth] || DEPTH_CONFIG.medium;
  const maxQ = config.queriesPerHat;
  const geoStr = (geography || []).join(' OR ');
  const kw = (industryKeywords || []).slice(0, 4).join(' OR ');
  const kwSnippet = kw ? ` (${kw})` : '';
  const allQueries = {};

  // ─── WHITE HAT: "What's actually happening to them?" — facts, data, proof ───
  // Vertical-neutral by default. Industry keywords (when present) inject
  // into broad-form queries so the search returns vertical-relevant data.
  // Domain whitelists are TIERED: government/institutional sources first,
  // then vertical-specific (when supplied), then generic high-trust news.
  const govDomains = ['bls.gov', 'census.gov', 'fred.stlouisfed.org', 'data.gov'];
  const genericTrustDomains = ['reuters.com', 'apnews.com', 'wsj.com', 'ft.com', 'bloomberg.com'];
  const analystDomains = ['statista.com', 'pewresearch.org']; // industry-neutral analysts
  const whiteQueries = [
    // Universal benchmark / data shapes
    { query: `${problemSpace} benchmarks statistics data 2025 2026${kwSnippet}`, includeDomains: null },
    { query: `${problemSpace} market size growth report 2025 2026`, includeDomains: null },
    { query: `${problemSpace} trend year over year increase decline`, includeDomains: null },
    { query: `${audience} ${problemSpace} how much spend cost`, includeDomains: null },  // generic — works for ad spend OR insurance premium OR legal fee
    { query: `${problemSpace} typical price range cost study`, includeDomains: null },
    { query: `${audience} demographics size revenue band`, includeDomains: null },
    // Macro pressures (vertical-neutral)
    { query: `${problemSpace} impact tariff inflation recession 2025 2026`, includeDomains: null },
    { query: `${problemSpace} regulatory change new rule 2025 2026`, includeDomains: null },
    // Government/institutional (universal — high-trust)
    { query: `${audience} economic data labor market spending`, includeDomains: govDomains },
    // Vertical-specific high-trust (when supplied)
    ...((verticalDomains || []).length
      ? [{ query: `${problemSpace} report data findings${kwSnippet}`, includeDomains: verticalDomains }]
      : []),
    // Generic analysts (vertical-neutral — work across categories)
    { query: `${problemSpace} forecast analysis`, includeDomains: analystDomains },
    // Generic-trust news for case-study coverage
    { query: `${problemSpace} report study new findings`, includeDomains: genericTrustDomains },
    // Effectiveness / outcome data (universal)
    { query: `${problemSpace} effectiveness outcome study`, includeDomains: null },
    { query: `${problemSpace} success rate failure rate data`, includeDomains: null },
    // Geography-specific
    ...(geoStr ? [{ query: `${problemSpace} ${geoStr} market data 2025 2026`, includeDomains: null }] : []),
    // Survey / poll data (universal)
    { query: `${audience} survey ${problemSpace} percentage of`, includeDomains: null },
    { query: `${problemSpace} adoption rate penetration survey`, includeDomains: null },
    { query: `${audience} challenges obstacles barriers ${problemSpace} survey`, includeDomains: null },
    { query: `${problemSpace} industry shift disruption change 2025 2026`, includeDomains: null },
  ];
  allQueries.white = whiteQueries.slice(0, maxQ);

  // ─── RED HAT: "What do they feel?" — emotion, frustration, identity ───
  // Mostly already vertical-neutral (forum frustration mining works for
  // any audience). Removed the 4 marketing-specific queries; kept the
  // emotional-language patterns that work for any vertical.
  const forumDomains = ['reddit.com', 'quora.com'];
  const reviewDomains = ['trustpilot.com', 'g2.com', 'capterra.com', 'bbb.org']; // generic review sources
  const redQueries = [
    // Direct forum posts (universal pattern)
    { query: `${audience} frustrated with ${problemSpace}`, includeDomains: forumDomains },
    { query: `"I'm so tired of" OR "I hate when" OR "why is it so hard" ${problemSpace}`, includeDomains: [...forumDomains, ...reviewDomains] },
    { query: `${audience} overwhelmed ${problemSpace} "can't keep up"`, includeDomains: ['reddit.com'] },
    // Sentiment surveys (universal)
    { query: `${audience} confidence declining survey sentiment 2025`, includeDomains: null },
    { query: `${audience} ${problemSpace} survey emotion concern`, includeDomains: null },
    // Interviews / first-person quotes
    { query: `${audience} interview quote frustration ${problemSpace}`, includeDomains: null },
    // Generic disappointment patterns (vertical-neutral)
    { query: `${audience} "regret" OR "wish I hadn't" ${problemSpace}`, includeDomains: forumDomains },
    { query: `${problemSpace} disappointed "switched from" OR "gave up on"`, includeDomains: [...forumDomains, ...reviewDomains] },
    // Emotional language mining (universal)
    { query: `${audience} "stare at a blank screen" OR "don't know where to start" OR "falling behind"`, includeDomains: forumDomains },
    { query: `${audience} burnout exhausted ${problemSpace}`, includeDomains: ['reddit.com'] },
    // Community discussions (universal)
    { query: `${audience} ${problemSpace} advice help thread`, includeDomains: ['reddit.com', 'indiehackers.com'] },
    { query: `${audience} rant vent ${problemSpace}`, includeDomains: ['reddit.com', 'twitter.com', 'x.com'] },
    // Identity / self-comparison (universal)
    { query: `${audience} imposter syndrome ${problemSpace} everyone else seems`, includeDomains: ['reddit.com'] },
    { query: `${audience} ${problemSpace} "give up" OR "want to quit" OR "losing hope"`, includeDomains: ['reddit.com'] },
    { query: `${audience} ${problemSpace} "what am I doing wrong" OR "is it just me"`, includeDomains: forumDomains },
    { query: `${audience} ${problemSpace} anxiety stress mental health`, includeDomains: ['reddit.com'] },
    { query: `${audience} ${problemSpace} "I've tried everything"`, includeDomains: ['reddit.com'] },
    { query: `${audience} ${problemSpace} comparison jealousy competitor`, includeDomains: ['reddit.com'] },
    { query: `${audience} feel inadequate ${problemSpace} OR "not good enough"`, includeDomains: ['reddit.com'] },
    // Vertical-keyword-anchored emotion (when supplied)
    ...(kw ? [{ query: `${audience} ${kw} fear concern worry`, includeDomains: forumDomains }] : []),
  ];
  allQueries.red = redQueries.slice(0, maxQ);

  // ─── BLACK HAT: "What's gone wrong, and what could go wrong?" — risks ───
  // Vertical-neutral failure / risk / regret patterns. Removed
  // marketing-specific (`agency churn`, `FTC AI enforcement`, `ad ROI`)
  // and AI-specific (`AI content trust gap`) queries — those don't
  // generalize. Kept generic regret / failure / hidden-cost / scandal
  // shapes that work across verticals.
  const blackQueries = [
    // Generic provider/vendor failures (works for agency, lawyer, contractor, supplier)
    { query: `${problemSpace} provider churn rate 2025 2026 retention`, includeDomains: null },
    { query: `why customers fire ${problemSpace} provider research`, includeDomains: null },
    // Disappointment / unmet expectations (universal)
    { query: `${problemSpace} disappointment underwhelming below expectations`, includeDomains: null },
    // Regulatory / compliance (broad — applies to any regulated category)
    { query: `${problemSpace} regulation compliance risk penalty 2025 2026`, includeDomains: null },
    { query: `${problemSpace} fine settlement enforcement action`, includeDomains: null },
    ...(kw ? [{ query: `${kw} regulation compliance enforcement`, includeDomains: null }] : []),
    // Documented failures / case studies (universal)
    { query: `${problemSpace} failure case study post-mortem`, includeDomains: null },
    { query: `${problemSpace} declining negative outcome survey`, includeDomains: null },
    // Objection patterns (universal)
    { query: `${productContext || problemSpace} objections barriers concerns`, includeDomains: null },
    { query: `"waste of money" OR "didn't work" ${problemSpace}`, includeDomains: ['reddit.com', ...reviewDomains] },
    // Trust gap (universal)
    { query: `${audience} ${problemSpace} trust concern skepticism study`, includeDomains: null },
    { query: `${audience} "tried before" OR "burned before" ${problemSpace}`, includeDomains: ['reddit.com'] },
    // Pricing objections (universal)
    { query: `${problemSpace} too expensive overpriced objection`, includeDomains: null },
    { query: `${audience} ${problemSpace} can't afford OR "not worth it"`, includeDomains: ['reddit.com'] },
    // Scandals / industry failures (universal)
    { query: `${problemSpace} scandal controversy problem 2025 2026`, includeDomains: null },
    { query: `${problemSpace} false claims misleading deceptive`, includeDomains: null },
    // Specific regret patterns (universal)
    { query: `${audience} ${problemSpace} "biggest mistake" OR "worst decision" OR "if I could go back"`, includeDomains: ['reddit.com'] },
    { query: `${problemSpace} regret switch comparison`, includeDomains: reviewDomains },
    { query: `${problemSpace} hidden cost unexpected fee surprise billing`, includeDomains: ['reddit.com', 'trustpilot.com'] },
    { query: `${audience} ${problemSpace} scam fraud warning`, includeDomains: ['reddit.com', 'bbb.org'] },
    // Vertical-keyword-anchored failure (when supplied)
    ...(kw ? [{ query: `${kw} lawsuit verdict default judgement`, includeDomains: null }] : []),
  ];
  allQueries.black = blackQueries.slice(0, maxQ);

  // ─── YELLOW HAT: "What do they hope for?" — upside, opportunity, ROI ───
  // Removed marketing-specific (`ROAS`, `video conversion lift`, `short
  // form video ad spend`, `AI human hybrid creative`). Kept universal
  // success / hope / opportunity / market-size patterns.
  const yellowQueries = [
    // Success stories with measurable results (universal)
    { query: `${problemSpace} improvement case study measurable results`, includeDomains: null },
    { query: `${audience} success story ${problemSpace} transformation before after`, includeDomains: null },
    // Market opportunity (universal)
    { query: `${problemSpace} market size projected growth 2026 2028 CAGR`, includeDomains: null },
    { query: `${problemSpace} adoption growth acceleration trend`, includeDomains: null },
    // What they wish they had (universal)
    { query: `${audience} "wish I had" OR "wish there was" ${problemSpace}`, includeDomains: forumDomains },
    { query: `${audience} ideal ${problemSpace} service product dream`, includeDomains: null },
    // Outcome / improvement data (universal — generic phrasing)
    { query: `${problemSpace} outcome improvement data study`, includeDomains: null },
    { query: `${problemSpace} performance gain lift study`, includeDomains: null },
    // Money flowing signals (universal)
    { query: `${problemSpace} investment funding 2025 2026`, includeDomains: null },
    { query: `${problemSpace} willingness to pay premium survey`, includeDomains: null },
    // Adjacent opportunity (universal)
    { query: `${problemSpace} expanding use cases new applications`, includeDomains: null },
    { query: `${audience} ${problemSpace} biggest win this year`, includeDomains: ['reddit.com'] },
    // Deep upside (universal)
    { query: `${problemSpace} case study named company results percentage`, includeDomains: null },
    { query: `${audience} "game changer" OR "changed everything" ${problemSpace}`, includeDomains: ['reddit.com'] },
    { query: `${problemSpace} best practices what works 2025 2026 data`, includeDomains: null },
    { query: `${audience} ${problemSpace} positive experience review`, includeDomains: reviewDomains },
    { query: `${problemSpace} ROI benchmark expected return`, includeDomains: null },
    { query: `${problemSpace} success metric improvement typical`, includeDomains: null },
    // Vertical-keyword-anchored upside (when supplied)
    ...(kw ? [{ query: `${kw} success outcome saved recovered`, includeDomains: null }] : []),
    ...(kw ? [{ query: `${kw} pros experts what they do differently`, includeDomains: null }] : []),
  ];
  allQueries.yellow = yellowQueries.slice(0, maxQ);

  // ─── GREEN HAT: "What's the non-obvious angle?" — contrarian, alternative ───
  // Removed agency-specific (`agency methodology`, `productized service`,
  // `creator economy`, `attention arbitrage`). Kept universal contrarian /
  // myth / lateral / first-principles patterns.
  const greenQueries = [
    // Unconventional positioning (universal)
    { query: `${problemSpace} unconventional approach case study`, includeDomains: null },
    { query: `${problemSpace} contrarian counterintuitive`, includeDomains: null },
    // Counterintuitive data (universal)
    { query: `${problemSpace} "unpopular opinion" OR "controversial take" OR "most people don't realize"`, includeDomains: ['reddit.com', 'twitter.com', 'x.com', 'news.ycombinator.com'] },
    { query: `${problemSpace} myth misconception "what nobody tells you"`, includeDomains: null },
    // Emerging trends (universal)
    { query: `${problemSpace} emerging trend 2026 2027 next wave`, includeDomains: null },
    { query: `${problemSpace} adjacent market opportunity untapped`, includeDomains: null },
    // Lateral connections (universal — psychology / behavioral)
    { query: `${problemSpace} psychology behavioral science principle applied`, includeDomains: null },
    { query: `${problemSpace} lateral lesson from another industry`, includeDomains: null },
    { query: `${audience} "nobody is talking about" ${problemSpace}`, includeDomains: ['reddit.com', 'twitter.com', 'x.com'] },
    // First principles (universal)
    { query: `${problemSpace} first principles rethinking assumptions`, includeDomains: null },
    { query: `${problemSpace} "wrong about" OR "got it backwards" OR "opposite of"`, includeDomains: null },
    { query: `${problemSpace} second order effect unintended consequence`, includeDomains: null },
    // Pros vs hobbyists framing (universal — works for any expertise gradient)
    { query: `${problemSpace} pros versus amateurs what experts know`, includeDomains: null },
    { query: `${problemSpace} insider knowledge what beginners miss`, includeDomains: null },
    // Default-rejection patterns (universal — "everyone does X but should do Y")
    { query: `${audience} ${problemSpace} "everyone does X" OR "default" OR "conventional wisdom"`, includeDomains: ['reddit.com'] },
    { query: `${problemSpace} new approach replaces old method`, includeDomains: null },
    // Vertical-keyword-anchored contrarian (when supplied)
    ...(kw ? [{ query: `${kw} unconventional uncommon overlooked approach`, includeDomains: null }] : []),
    ...(kw ? [{ query: `${kw} myth misunderstood reality`, includeDomains: null }] : []),
    // Reframes (universal)
    { query: `${problemSpace} reframe think about differently`, includeDomains: null },
    { query: `${problemSpace} dirty secret what they don't tell you`, includeDomains: ['reddit.com', 'news.ycombinator.com'] },
  ];
  allQueries.green = greenQueries.slice(0, maxQ);

  // ─── BLUE HAT: "How do they make decisions?" — process, sequence, control ───
  // ENTIRELY rewritten. Old version was 100% B2B-SaaS-procurement-loaded
  // (RFP, agency deal cycle, CFO/CMO budget, vendor selection committee).
  // For an Amazon-seller insurance brand or a contractor or a healthcare
  // practice, those queries produce noise. New shape: how does THIS
  // audience make THE decision THIS topic is about? Vertical-neutral
  // by default, augmented by industry keywords when supplied.
  const blueQueries = [
    // Generic decision process (universal — works for any decision type)
    { query: `${audience} how do you decide ${problemSpace} process`, includeDomains: null },
    { query: `${audience} ${problemSpace} step by step what to do first`, includeDomains: null },
    // Selection criteria (vertical-neutral)
    { query: `${audience} criteria evaluating ${problemSpace}`, includeDomains: null },
    { query: `${audience} ${problemSpace} comparison shopping what matters most`, includeDomains: null },
    // Discovery channels (universal)
    { query: `${audience} how do you find ${problemSpace}`, includeDomains: null },
    { query: `${audience} ${problemSpace} where do you start research`, includeDomains: ['reddit.com', 'quora.com'] },
    // Sequencing / order of operations (universal — "what do you do FIRST?")
    { query: `${audience} ${problemSpace} order sequence what before what`, includeDomains: null },
    { query: `${audience} ${problemSpace} timing when to act`, includeDomains: null },
    // Authority / who decides (universal — works across consumer + B2B)
    { query: `${audience} ${problemSpace} who makes the call decision`, includeDomains: null },
    { query: `${audience} ${problemSpace} sign off approval needed`, includeDomains: null },
    // Triggers and blockers (universal)
    { query: `${audience} "what made you decide" OR "trigger" OR "final straw" ${problemSpace}`, includeDomains: ['reddit.com'] },
    { query: `${audience} ${problemSpace} "held back" OR "couldn't pull the trigger" OR "put it off"`, includeDomains: ['reddit.com'] },
    // Social proof checking (universal)
    { query: `${audience} check before buying ${problemSpace} reviews references`, includeDomains: null },
    { query: `${audience} ${problemSpace} due diligence research before`, includeDomains: null },
    // Group-decision dynamics (universal — works for couples, partners, committees)
    { query: `${audience} ${problemSpace} discuss with partner spouse group`, includeDomains: null },
    // Trial / evaluation patterns (universal)
    { query: `${audience} ${problemSpace} trial test evaluation period`, includeDomains: null },
    // Dropoff / abandonment patterns (universal)
    { query: `${audience} ${problemSpace} abandon delay procrastinate`, includeDomains: ['reddit.com'] },
    // Vertical-keyword-anchored process (when supplied)
    ...(kw ? [{ query: `${kw} step by step process workflow`, includeDomains: null }] : []),
    ...(kw ? [{ query: `${kw} when should you decision timing`, includeDomains: null }] : []),
    ...(kw ? [{ query: `${kw} checklist what to know before`, includeDomains: null }] : []),
  ];
  allQueries.blue = blueQueries.slice(0, maxQ);

  return allQueries;
}

// ─── EXA SEARCH + CONTENT FETCH ────────────────────────────────────────────

/**
 * Run a single Exa search. Returns array of { title, url, text, publishedDate }.
 *
 * Round-5 audit (Agent 1 #1): this raw fetch was bypassing logCost entirely.
 * Every standard-tier audience-research run was performing 60+ Exa searches
 * invisible to the cost ledger. Now logs each successful search at the
 * standard Exa pricing row ('exa-search' → per_search 0.005).
 */
async function runExaSearch(exaKey, { query, includeDomains, numResults = 6, username = null }) {
  const body = {
    query,
    numResults,
    useAutoprompt: true,
    type: 'neural',
    contents: { text: { maxCharacters: 2000 } },
  };
  if (includeDomains?.length) body.includeDomains = includeDomains;

  try {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'x-api-key': exaKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[audience-research] Exa ${res.status} for: ${query.slice(0, 60)}`);
      return [];
    }
    const data = await res.json();
    // Cost log AFTER success only — failed calls don't bill but operator
    // still sees the warning above. Tagged as audience_research operation
    // so cost-ledger queries can split this from generic exa-search.
    if (username) {
      logCost({
        username,
        category: 'exa',
        operation: 'audience_research_search',
        model: 'exa-search',
        metadata: { search_count: 1, query: query.slice(0, 100) },
      }).catch((err) => console.error('[audience-research] logCost FAILED — exa-search spend unattributed', { msg: err?.message, query: query.slice(0, 60) }));
    }
    return (data.results || []).map(r => ({
      title: r.title || '', url: r.url || '',
      text: r.text || '', publishedDate: r.publishedDate || null,
    }));
  } catch (err) {
    console.warn(`[audience-research] Exa search failed: ${err.message}`);
    return [];
  }
}

/**
 * Run all search queries per hat in batches. Returns hatKey → [results].
 */
async function runAllSearches(exaKey, hatQueries, { username = null } = {}) {
  const hatResults = {};
  const BATCH_SIZE = 4;

  for (const [hatKey, queries] of Object.entries(hatQueries)) {
    hatResults[hatKey] = [];
    for (let i = 0; i < queries.length; i += BATCH_SIZE) {
      const batch = queries.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(q => runExaSearch(exaKey, { ...q, username }))
      );
      for (const r of results) {
        if (r.status === 'fulfilled') hatResults[hatKey].push(...r.value);
      }
    }
    // Deduplicate by URL
    const seen = new Set();
    hatResults[hatKey] = hatResults[hatKey].filter(r => {
      if (seen.has(r.url)) return false;
      seen.add(r.url);
      return true;
    });
    console.log(`[audience-research] ${hatKey}: ${hatResults[hatKey].length} unique results`);
  }
  return hatResults;
}

/**
 * Fetch full content for top results per hat.
 * web_fetch is NOT optional — search snippets are insufficient.
 */
async function enrichTopResults(exaKey, hatResults, maxPerHat, { username = null } = {}) {
  const enriched = {};
  const BATCH_SIZE = 4;

  for (const [hatKey, results] of Object.entries(hatResults)) {
    const sources = results.slice(0, maxPerHat);
    enriched[hatKey] = [];

    for (let i = 0; i < sources.length; i += BATCH_SIZE) {
      const batch = sources.slice(i, i + BATCH_SIZE);
      const fetched = await Promise.allSettled(
        batch.map(async (s) => {
          if (s.text && s.text.length > 800) return { ...s, fullText: s.text };
          // Round-6 audit (Agent 1 HI-2): plumb username so the Exa contents
          // call logs cost. Previously these 36+ calls/run were invisible.
          const fullText = await fetchUrlContent(s.url, exaKey, { username, operation: 'audience_research_fetch_url' });
          return { ...s, fullText: fullText || s.text };
        })
      );
      for (const r of fetched) {
        if (r.status === 'fulfilled' && r.value.fullText) {
          enriched[hatKey].push(r.value);
        }
      }
    }
    console.log(`[audience-research] ${hatKey}: ${enriched[hatKey].length} sources enriched`);
  }
  return enriched;
}

// ─── PER-HAT ZOD SCHEMAS ──────────────────────────────────────────────────

const WhiteFinding = z.object({
  claim: z.string().describe('Specific factual claim with a number or data point'),
  data_point: z.string().describe('The specific number: "20% YoY increase", "$23.74 CPA"'),
  source: z.string().describe('Named source with methodology: "Triple Whale, 35,000+ ad accounts"'),
  source_url: z.string().describe('URL'),
  date: z.string().describe('Publication date or data period: "2025", "Q3 2025"'),
  confidence: z.enum(['high', 'medium', 'low']).describe('high=named methodology, medium=credible source no methodology, low=single unnamed source'),
  raw_ammunition: z.string().describe('The specific quote or data with full context — this is what the writer injects into scripts'),
});

const RedFinding = z.object({
  claim: z.string().describe('What this evidence demonstrates about the audience emotion'),
  verbatim_quote: z.string().describe('EXACT quote from the source — preserve slang, grammar errors, emotion. Do NOT clean up.'),
  source: z.string().describe('Source name: "Reddit r/smallbusiness", "G2 review"'),
  source_url: z.string().describe('URL'),
  context: z.string().describe('Who said this, in what thread/situation, and how others responded'),
  emotion_tags: z.array(z.enum([
    'overwhelm', 'paralysis', 'inadequacy', 'betrayal', 'anxiety', 'exhaustion',
    'FOMO', 'skepticism', 'hope', 'resignation', 'anger', 'isolation', 'urgency',
  ])).min(1).max(3).describe('1-3 emotion tags from controlled vocabulary'),
  confidence: z.enum(['high', 'medium', 'low']).describe('high=direct quote with engagement, medium=interview quote, low=survey data'),
  raw_ammunition: z.string().describe('Full quote plus context. The subtext matters as much as the text.'),
});

const BlackFinding = z.object({
  claim: z.string().describe('Specific failure, risk, or objection with evidence'),
  evidence: z.string().describe('The specific case, data point, or regulatory action'),
  source: z.string().describe('Named source'),
  source_url: z.string().describe('URL'),
  date: z.string().describe('When this happened or was published'),
  magnitude: z.string().describe('Scale of the failure: dollar amount, churn percentage, penalty size. NOT "significant" — a number.'),
  objection_tags: z.array(z.enum([
    'price_too_high', 'tried_before_burned', 'dont_trust_ai', 'cant_prove_roi',
    'too_busy_to_onboard', 'need_internal_approval', 'already_have_agency', 'diy_with_tools',
    'privacy_concern', 'quality_concern', 'lock_in_fear', 'timing_not_right',
  ])).min(1).max(3).describe('Sales objection tags'),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string().describe('The failure story with names, numbers, timelines — what makes it concrete'),
});

const YellowFinding = z.object({
  claim: z.string().describe('Measurable outcome, market size, or stated preference'),
  evidence: z.string().describe('The specific metric, CAGR, conversion lift, or quoted desire'),
  source: z.string().describe('Named source — case studies need named companies'),
  source_url: z.string().describe('URL'),
  date: z.string().describe('Date or period'),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string().describe('The outcome with full texture — not "improved results" but "2.3x higher CTR with AI-human hybrid vs pure AI"'),
});

const GreenFinding = z.object({
  observation: z.string().describe('What was observed — the fact or pattern'),
  insight: z.string().describe('The non-obvious connection or reframe'),
  implication: z.string().describe('What this means for content/strategy — the "so what"'),
  source: z.string().describe('Source or reasoning chain'),
  source_url: z.string().describe('URL (may be indirect — the source that sparked the insight)'),
  confidence: z.enum(['high', 'medium', 'low']).describe('high=verified data point, medium=logical chain, low=speculative but grounded'),
  raw_ammunition: z.string().describe('The specific example, case study, or data that grounds this insight'),
});

const BlueFinding = z.object({
  claim: z.string().describe('Specific step, threshold, or preference in the decision process'),
  evidence: z.string().describe('The data: approval thresholds, cycle lengths, discovery channels'),
  source: z.string().describe('Named source'),
  source_url: z.string().describe('URL'),
  decision_stage: z.enum([
    // Aligned with audienceResearchAgentic.BlueFinding — GPT-5 v5 #4A.
    // Replaced 'close'/'expansion' (B2B-SaaS-loaded) with universal
    // 'decision'/'post_decision_review'.
    'discovery', 'evaluation', 'approval', 'objection_handling', 'decision', 'post_decision_review',
  ]).describe('Where in the buyer journey this applies'),
  confidence: z.enum(['high', 'medium', 'low']),
  raw_ammunition: z.string().describe('The specific process detail: "VP Marketing can approve $5K-$15K without CEO sign-off"'),
});

const CrossHatInsight = z.object({
  insight: z.string().describe('The cross-hat connection — what emerges when two hats are combined'),
  hats_involved: z.array(z.enum(['white', 'red', 'black', 'yellow', 'green', 'blue'])).min(2).max(3),
  type: z.enum(['contradiction', 'amplifier', 'content_opportunity']).describe('What kind of cross-hat pattern this is'),
  content_angle: z.string().describe('A one-sentence content angle that exploits this insight'),
});

const HatCoverage = z.enum(['strong', 'adequate', 'insufficient']);

const AudienceResearchOutput = z.object({
  awareness_assessment: z.object({
    primary_stage: z.enum(['unaware', 'problem_aware', 'solution_aware', 'product_aware', 'most_aware']),
    confidence: z.number().min(0).max(1),
    reasoning: z.string().describe('2-3 sentences explaining the evidence for this assessment'),
    stage_distribution: z.object({
      unaware: z.number(), problem_aware: z.number(), solution_aware: z.number(),
      product_aware: z.number(), most_aware: z.number(),
    }).describe('Estimated distribution. Should sum to ~1.0.'),
  }),
  hats: z.object({
    white: z.object({ findings: z.array(WhiteFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
    red: z.object({ findings: z.array(RedFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
    black: z.object({ findings: z.array(BlackFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
    yellow: z.object({ findings: z.array(YellowFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
    green: z.object({ findings: z.array(GreenFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
    blue: z.object({ findings: z.array(BlueFinding), summary: z.string(), content_angles: z.array(z.string()).min(1).max(4), coverage: HatCoverage }),
  }),
  cross_hat_insights: z.array(CrossHatInsight).min(3).max(8).describe('Cross-hat synthesis: contradictions, amplifiers, and content opportunities'),
  recommended_pairings: z.array(z.object({
    hat: z.enum(['white', 'red', 'black', 'yellow', 'green', 'blue']),
    awareness: z.enum(['unaware', 'problem_aware', 'solution_aware', 'product_aware', 'most_aware']),
    rationale: z.string(),
  })).min(3).max(5),
});

// ─── CLAUDE ANALYSIS SYSTEM PROMPT ─────────────────────────────────────────

function buildAnalysisSystemPrompt(depth) {
  const minFindings = Object.fromEntries(
    Object.entries(MINIMUM_FINDINGS).map(([k, v]) => [k, getMinFindings(k, depth)])
  );

  return `You are an audience research analyst producing deep, data-backed intelligence for content production.

═══ YOUR JOB ═══

Analyse raw source material and extract STRUCTURED findings into six DeBono Thinking Hat categories. Every hat has a different schema because different hats need different evidence types.

The quality bar is: every claim has a source, every emotion has a real quote, every risk has a documented failure. No generalisations. No "businesses often struggle with..." filler. If you can't find real data in the sources provided, mark the hat coverage as "insufficient" — do NOT fabricate depth.

═══ THE SIX HATS ═══

⚪ WHITE HAT — "What's actually happening to them?"
Industry data, market statistics, benchmarks with named sources and dates.
QUALITY GATE: Every finding MUST have a specific number, a named source, and a date. "Ad costs are rising" FAILS. "Meta CPMs rose 20% YoY across all industries (Triple Whale, 35,000+ ad accounts, 2025)" PASSES.
Source priority: Platform data > benchmark studies > analyst reports > government data > trade publications.
NEVER use blog posts that cite no sources.
Minimum ${minFindings.white} findings.

🔴 RED HAT — "What do they feel?"
Verbatim quotes from actual audience members. Forum posts, Reddit threads, reviews.
QUALITY GATE: Every finding MUST include a verbatim quote OR survey data with sample size. "Business owners feel overwhelmed" FAILS. A Reddit post with 200 upvotes and a thread full of "same" PASSES — it's unfiltered evidence.
NEVER use marketer-written blog posts as evidence of how customers feel. A marketer saying "our clients feel overwhelmed" is NOT evidence. A business owner saying "I sit down to post and just stare at a blank screen" IS evidence.
Emotion tags from controlled vocabulary: overwhelm, paralysis, inadequacy, betrayal, anxiety, exhaustion, FOMO, skepticism, hope, resignation, anger, isolation, urgency.
Minimum ${minFindings.red} findings with at least ${Math.ceil(minFindings.red * 0.5)} direct quotes.

⚫ BLACK HAT — "What's gone wrong, and what could go wrong?"
Failures with dollar amounts, churn data, regulatory actions, documented objections.
QUALITY GATE: Every finding MUST document a specific failure, risk, or objection with evidence. Include MAGNITUDE — not just "agencies have churn" but the percentage with source.
Objection tags: price_too_high, tried_before_burned, dont_trust_ai, cant_prove_roi, too_busy_to_onboard, need_internal_approval, already_have_agency, diy_with_tools, privacy_concern, quality_concern, lock_in_fear, timing_not_right.
Minimum ${minFindings.black} findings.

🟡 YELLOW HAT — "What do they hope for?"
Measurable outcomes, market sizes with CAGR, case studies with named companies.
QUALITY GATE: Every finding MUST show a measurable outcome, a market size with growth rate, or a stated preference with sample size. "Video marketing is growing" FAILS. Specific metrics PASS.
NEVER use vendor marketing claims without independent verification.
Minimum ${minFindings.yellow} findings.

🟢 GREEN HAT — "What's the non-obvious angle?"
Cross-industry parallels, counterintuitive data, unconventional positioning.
QUALITY GATE: Different from other hats. Requires a logical chain: observation → insight → implication. Speculative connections are ALLOWED but each must be grounded in at least one verifiable data point.
Minimum ${minFindings.green} findings, each with a clear implication.

🔵 BLUE HAT — "How do they make decisions?"
Buying process, approval thresholds, deal cycle length, discovery channels.
QUALITY GATE: Every finding MUST describe a specific step, threshold, or preference with evidence. "They evaluate multiple options" FAILS. Specific dollar thresholds, timeline data, and named discovery channels PASS.
Decision stage tags: discovery, evaluation, approval, objection_handling, close, expansion.
Minimum ${minFindings.blue} findings.

═══ CROSS-HAT ANALYSIS ═══

After analysing all six hats, identify 3-8 cross-hat insights:
- CONTRADICTIONS: Where facts (White) contradict feelings (Red), or where aspirations (Yellow) conflict with fears (Black)
- AMPLIFIERS: Where two hats reinforce each other (e.g. Black Hat distrust + Red Hat overwhelm = need help but don't trust anyone offering it)
- CONTENT OPPORTUNITIES: Where a hat pairing produces a strong content angle

═══ ENFORCEMENT RULES ═══

1. No claim without a source. If you can't attribute it, drop it.
2. No summaries without specifics. Numbers, names, dates.
3. No quotes from marketers about customers (Red Hat specifically requires first-person testimony).
4. Raw ammunition field is MANDATORY on every finding. It stores the specific detail the writer will inject into scripts.
5. Every finding must pass the "could I write a hook from this?" test. If a finding is true but bland, cut it.
6. Minimum finding counts are FLOORS. If a hat produces fewer than its minimum, mark coverage as "insufficient" — do NOT pad with weak findings.
7. coverage field: "strong" = exceeds minimum with high-confidence findings. "adequate" = meets minimum. "insufficient" = below minimum or mostly low-confidence.`;
}

function buildAnalysisUserMessage({ brief, enrichedResults }) {
  let msg = `Analyse this audience for the DeBono × Schwartz framework.

═══ RESEARCH BRIEF ═══
AUDIENCE: ${brief.audience}
PROBLEM SPACE: ${brief.problem_space}
${brief.product_context ? `PRODUCT CONTEXT: ${brief.product_context}` : ''}
${brief.geography?.length ? `GEOGRAPHY: ${brief.geography.join(', ')}` : ''}
${brief.excluded_verticals?.length ? `EXCLUDED VERTICALS: ${brief.excluded_verticals.join(', ')}` : ''}
`;

  if (brief.pain_points?.length) {
    msg += `\nKNOWN PAIN POINTS:\n${brief.pain_points.map(p => `- ${p}`).join('\n')}\n`;
  }
  if (brief.content_angles?.length) {
    msg += `\nCONTENT ANGLES:\n${brief.content_angles.map(a => `- ${a.name || a}`).join('\n')}\n`;
  }

  for (const [hatKey, sources] of Object.entries(enrichedResults)) {
    if (!sources.length) continue;
    const hat = DE_BONO_HATS[hatKey];
    msg += `\n═══ SOURCE MATERIAL FOR ${hat.name.toUpperCase()} (${sources.length} sources) ═══\n`;
    for (const s of sources) {
      msg += `\n--- ${s.title} (${s.url}) ---\n`;
      const text = (s.fullText || s.text || '').slice(0, 4000);
      msg += text + '\n';
    }
  }

  msg += `\n═══ INSTRUCTIONS ═══\nAnalyse ALL source material. Extract findings into the correct hat schemas. Run cross-hat synthesis. Assess awareness stage from the language used. Mark coverage honestly — "insufficient" is better than fabricated depth.`;
  return msg;
}

/**
 * Run Claude analysis.
 */
async function analyseWithClaude({ brief, enrichedResults, depth, username, anthropicKey: passedKey = null }) {
  // Round-4 audit (Audit 1 #6): per-user key plumbing. Falls back to env.
  const anthropicKey = passedKey || process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY required for audience research (caller must pass anthropicKey from getUserKeys() or env must be set)');

  const client = new Anthropic({ apiKey: anthropicKey });
  const systemPrompt = buildAnalysisSystemPrompt(depth);
  const userMessage = buildAnalysisUserMessage({ brief, enrichedResults });

  const jsonSchema = zodToJsonSchema(AudienceResearchOutput, { target: 'openApi3' });
  const toolInputSchema = jsonSchema.definitions?.[Object.keys(jsonSchema.definitions || {})[0]] || jsonSchema;

  // Prompt caching — the system prompt is ~3-4KB and stable across audience-
  // research calls within a 5-minute window for the same depth. Marking it
  // ephemeral lets Anthropic cache it; subsequent calls read at ~10% of
  // input price. Plus we now pass cache_*_input_tokens at the top level on
  // logCost so the cost-ledger pricing math is correct (1.25× input for
  // create, 0.1× for read). Same fix that was applied to briefDistiller +
  // contentProducer.
  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 16384,
    system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'audience_research_output',
      description: 'Output the structured DeBono × Schwartz audience research with per-hat typed findings, cross-hat insights, and awareness assessment.',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'audience_research_output' },
  });

  const toolUseBlock = response.content.find(b => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error('Claude did not return structured research output');

  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: `audience_research_${depth}`,
      model: 'claude-opus-4-7',
      input_tokens:                response.usage.input_tokens || 0,
      output_tokens:               response.usage.output_tokens || 0,
      cache_read_input_tokens:     response.usage.cache_read_input_tokens || 0,
      cache_creation_input_tokens: response.usage.cache_creation_input_tokens || 0,
    }).catch((err) => console.error('[audience-research] logCost FAILED — token spend unattributed', { msg: err?.message }));
  }

  // Round-9 Schema #1: validate Opus output against AudienceResearchOutput
  // before handing it back. Anthropic's input_schema enforcement is
  // advisory — Opus can omit nested optional fields silently. The agentic
  // engine path (audienceResearchAgentic.js) already safeParse's; this
  // realtime path was returning raw tool_use input → downstream NPE on
  // `aud.recommended_pairings.forEach` and `aud.hats[hatKey]` if the
  // shape is incomplete. Fail loud here, not 3 hops downstream.
  return AudienceResearchOutput.parse(toolUseBlock.input);
}

// ─── RESEARCH BRIEF EXTRACTION ─────────────────────────────────────────────

/**
 * Extract a research brief from a brand profile.
 * The brief is the primitive; brand profile extraction is a convenience layer.
 */
export function extractBriefFromProfile(brand) {
  // Round-8 audit Agent 1 F4: NO FALLBACK from target_viewer to brand_domain.
  // The previous "audience: brand.target_viewer || brand.brand_domain"
  // silently produced garbage queries ("${problem_space} frustrated with
  // ${problem_space}") for brands missing target_viewer. Throw loud so
  // the operator fixes the config before research burns Exa credit.
  if (!brand?.target_viewer || !String(brand.target_viewer).trim()) {
    throw new Error('extractBriefFromProfile: brand.target_viewer is required (audience description). Set it on the Brand Profile before running audience research.');
  }
  if (!brand?.brand_domain || !String(brand.brand_domain).trim()) {
    throw new Error('extractBriefFromProfile: brand.brand_domain is required (problem space). Set it on the Brand Profile before running audience research.');
  }
  // brand_profiles.geography is stored as comma-separated string. Split
  // into the array shape the audience-research engine expects. Round-7
  // F13: empty geography returns [] (was null) for invariant consistency.
  const geoCsv = Array.isArray(brand.geography)
    ? brand.geography.join(',')
    : (typeof brand.geography === 'string' ? brand.geography : '');
  const geography = geoCsv.trim() ? geoCsv.split(',').map((s) => s.trim()).filter(Boolean) : [];
  // Industry keywords + vertical-trusted domains — optional brand-level
  // signals that let the audience research engine produce vertical-relevant
  // queries WITHOUT hardcoding marketing/SaaS/legal assumptions in the
  // engine itself. When these are unset, the engine emits vertical-neutral
  // queries; when set, the engine augments key queries with brand-domain
  // terminology and routes higher-priority searches to the brand's
  // trusted sources.
  //
  // Conventions:
  //   industry_keywords[]: 3-8 brand-domain terms ("subrogation",
  //     "additional insured", "CPSC", "CPC", "FBA"). Pulled from
  //     brand_kit.preferred_terms or brand_profile.industry_keywords.
  //   vertical_domains[]: 3-6 high-trust source domains for THIS vertical
  //     ("lawreview.law.miami.edu", "insurancejournal.com" for insurance;
  //     "constructiondive.com", "enr.com" for construction; etc.).
  //     Pulled from brand_profile.vertical_domains.
  //
  // Both default to [] (engine stays vertical-neutral).
  const industryKeywords = Array.isArray(brand.industry_keywords) ? brand.industry_keywords
    : Array.isArray(brand.preferred_terms) ? brand.preferred_terms
    : [];
  const verticalDomains = Array.isArray(brand.vertical_domains) ? brand.vertical_domains : [];

  return {
    audience: brand.target_viewer,
    problem_space: brand.brand_domain,
    product_context: brand.brand_expertise || null,
    geography,
    excluded_verticals: [],
    pain_points: brand.target_viewer_pain_points || [],
    content_angles: brand.content_angles || [],
    industry_keywords: industryKeywords,
    vertical_domains: verticalDomains,
  };
}

// ─── ORCHESTRATOR ──────────────────────────────────────────────────────────

/**
 * Run full audience research.
 *
 * @param {object} params
 * @param {object} params.brief - Research brief: { audience, problem_space, product_context, geography, excluded_verticals, pain_points, content_angles }
 * @param {string} params.userId - For Exa key resolution
 * @param {string} [params.username] - For cost logging
 * @param {string} [params.depth='medium'] - 'surface' | 'medium' | 'deep' | 'agentic'
 * @returns {Promise<object>} Complete research output
 */
export async function runAudienceResearch({ brief, userId, username, depth = 'medium', anthropicKey = null }) {
  if (!brief?.audience) throw new Error('Research brief must include an audience');
  if (!brief?.problem_space) throw new Error('Research brief must include a problem_space');
  if (!DEPTH_CONFIG[depth]) throw new Error(`Invalid depth: ${depth}. Use surface, medium, deep, or agentic.`);

  // Agentic depth delegates to per-hat specialist sub-agents.
  // Output shape is identical (same AudienceResearchOutput schema) — callers
  // don't need to branch on depth.
  if (depth === 'agentic') {
    const { runAgenticAudienceResearch } = await import('./audienceResearchAgentic.js');
    // Round-7 audit Agent 1 #7: pass userEmail (= username here) so the
    // agentic engine's getUserKeys + resolveExaKey owner-fallback work.
    return runAgenticAudienceResearch({ brief, userId, username, userEmail: username, anthropicKey });
  }

  const config = DEPTH_CONFIG[depth];
  console.log(`[audience-research] Starting ${depth} research: "${brief.audience}" × "${brief.problem_space}"`);
  console.log(`[audience-research] Config: ${config.queriesPerHat} queries/hat, ${config.fetchPerHat} fetches/hat`);
  const startTime = Date.now();

  // 1. Resolve Exa key via getUserKeys — Round-8 Agent 4 #25: the previous
  // shape called resolveExaKey() which reads from the legacy
  // linkedin_config.exa_api_key column ONLY (with owner-env fallback). Any
  // user who configured their key on the new user_api_keys table got
  // EXA_API_KEY required errors despite having a valid per-user key. Now
  // unified through getUserKeys (same path as every other provider).
  const userKeys = await getUserKeys(userId, username);
  const exaKey = userKeys?.exaKey || null;
  if (!exaKey) throw new Error('Exa API key required. Configure your Exa key in Settings → API Keys.');

  // 2. Build per-hat search queries
  const hatQueries = buildHatQueries(brief, depth);
  const totalQueries = Object.values(hatQueries).reduce((sum, arr) => sum + arr.length, 0);
  console.log(`[audience-research] Built ${totalQueries} queries across 6 hats`);

  // 3. Run all searches
  const hatResults = await runAllSearches(exaKey, hatQueries, { username });
  const totalResults = Object.values(hatResults).reduce((sum, arr) => sum + arr.length, 0);
  console.log(`[audience-research] Found ${totalResults} unique results`);

  // Round-8 audit Agent 1 F21: the previous threshold of 6 across 6 hats
  // was meaningless (1 result/hat is far below MIN_FINDINGS=2-8/hat).
  // Real floor: at least one hat must have enough material to produce
  // its minimum findings count (per DEPTH_CONFIG). Pre-Claude gate that
  // fails loud if the search phase didn't surface enough material —
  // saves the Opus analysis call on guaranteed-empty input.
  const minTotalResults = Object.keys(hatResults).reduce(
    (sum, hat) => sum + getMinFindings(hat, depth) * 2, // ~2 sources per finding
    0,
  );
  if (totalResults < minTotalResults) {
    throw new Error(`Insufficient research data (${totalResults} sources, need ≥${minTotalResults} for ${depth} depth). Broaden the audience/problem_space, lower depth, or check Exa connectivity.`);
  }

  // 4. Fetch full content (web_fetch is NOT optional)
  const enrichedResults = await enrichTopResults(exaKey, hatResults, config.fetchPerHat, { username });
  const totalEnriched = Object.values(enrichedResults).reduce((sum, arr) => sum + arr.length, 0);
  console.log(`[audience-research] Enriched ${totalEnriched} sources with full text`);

  // 5. Claude analysis with per-hat schemas
  console.log(`[audience-research] Sending to Claude Opus 4.7 for ${depth} analysis...`);
  const analysis = await analyseWithClaude({ brief, enrichedResults, depth, username, anthropicKey });

  // 6. Package output with metadata — store the brief that was actually used
  const output = {
    version: 2,
    researched_at: new Date().toISOString(),
    research_brief: brief,
    depth,
    ...analysis,
    _meta: {
      sources_searched: totalResults,
      sources_analyzed: totalEnriched,
      queries_per_hat: Object.fromEntries(
        Object.entries(hatQueries).map(([k, v]) => [k, v.length])
      ),
      search_queries_used: Object.fromEntries(
        Object.entries(hatQueries).map(([k, v]) => [k, v.map(q => q.query)])
      ),
      duration_ms: Date.now() - startTime,
    },
  };

  console.log(`[audience-research] Complete in ${output._meta.duration_ms}ms. Awareness: ${analysis.awareness_assessment.primary_stage} (${Math.round(analysis.awareness_assessment.confidence * 100)}%). Cross-hat insights: ${analysis.cross_hat_insights?.length || 0}`);

  return output;
}

// ─── BRIDGE: RESEARCH → FICHTEAN WRITER ────────────────────────────────────

/**
 * Extract _audienceFraming from stored research for the Fichtean Writer.
 * Checks hat coverage before pulling — insufficient hats are skipped.
 *
 * @param {object} params
 * @param {object} params.audienceResearch - Stored audience_research JSONB
 * @param {string} [params.hatKey] - Override hat. If null, auto-selects.
 * @param {string} [params.awarenessKey] - Override awareness. If null, uses assessment.
 * @param {string} [params.emotionalDriver] - Content angle driver for auto-selection.
 * @param {string} [params.brandDomain] - For prompt context.
 * @returns {object|null} { awarenessKey, hatKey, hatEvidence, brandDomain }
 */
export function extractAudienceFraming({
  audienceResearch,
  hatKey = null,
  awarenessKey = null,
  emotionalDriver = null,
  brandDomain = null,
}) {
  if (!audienceResearch?.hats || !audienceResearch?.awareness_assessment) return null;

  const resolvedAwareness = awarenessKey || audienceResearch.awareness_assessment.primary_stage;

  let resolvedHat = hatKey;
  if (!resolvedHat) {
    if (emotionalDriver) {
      const DRIVER_HAT_AFFINITY = {
        fear: 'black', identity: 'red', curiosity: 'green',
        injustice: 'black', wonder: 'yellow',
      };
      resolvedHat = DRIVER_HAT_AFFINITY[emotionalDriver] || 'red';
    } else if (audienceResearch.recommended_pairings?.length) {
      const match = audienceResearch.recommended_pairings.find(p => p.awareness === resolvedAwareness);
      resolvedHat = match?.hat || audienceResearch.recommended_pairings[0].hat;
    } else {
      resolvedHat = 'red';
    }
  }

  // Check coverage — don't pull from insufficient hats unless explicitly requested
  const hatData = audienceResearch.hats[resolvedHat];
  if (!hatKey && hatData?.coverage === 'insufficient') {
    // Try to find a hat with better coverage
    const alternatives = Object.entries(audienceResearch.hats)
      .filter(([, data]) => data.coverage !== 'insufficient')
      .sort((a, b) => {
        const order = { strong: 3, adequate: 2, insufficient: 1 };
        return (order[b[1].coverage] || 0) - (order[a[1].coverage] || 0);
      });
    if (alternatives.length) {
      resolvedHat = alternatives[0][0];
      console.log(`[audience-research] Auto-selected ${resolvedHat} (original had insufficient coverage)`);
    }
  }

  const finalHatData = audienceResearch.hats[resolvedHat];

  // Bridge to the existing buildAudienceFramingSection format.
  // Map per-hat typed findings back to the generic raw_evidence format
  // that the system prompt injection expects.
  const rawEvidence = (finalHatData?.findings || []).map(f => ({
    quote: f.verbatim_quote || f.raw_ammunition || f.claim || f.observation || '',
    source_url: f.source_url || '',
    source_type: inferSourceType(f.source_url || f.source || ''),
    verbatim: !!f.verbatim_quote,
    context: f.context || f.source || '',
  }));

  return {
    awarenessKey: resolvedAwareness,
    hatKey: resolvedHat,
    hatEvidence: {
      insights: finalHatData?.content_angles || [],
      raw_evidence: rawEvidence,
    },
    brandDomain,
  };
}

function inferSourceType(urlOrSource) {
  const s = urlOrSource.toLowerCase();
  if (s.includes('reddit.com')) return 'reddit';
  if (s.includes('g2.com') || s.includes('trustpilot') || s.includes('capterra')) return 'review';
  if (s.includes('quora.com') || s.includes('indiehackers')) return 'forum';
  if (s.includes('twitter.com') || s.includes('x.com') || s.includes('linkedin.com')) return 'social';
  if (s.includes('.gov') || s.includes('bls.gov') || s.includes('census.gov')) return 'report';
  if (s.includes('gartner') || s.includes('forrester') || s.includes('emarketer') || s.includes('statista')) return 'report';
  return 'article';
}

export default { runAudienceResearch, extractAudienceFraming, extractBriefFromProfile, DEPTH_CONFIG };
