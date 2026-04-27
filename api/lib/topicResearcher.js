/**
 * Topic Researcher — orchestrator that fans out across Exa + SERP and returns
 * a consolidated `research_context` bundle.
 *
 * The workspaceRunner (and eventually the Writer) consumes this bundle to
 * ground generation in real evidence — cutting fabrication risk and giving
 * the Writer richer context than a title + URL list.
 *
 * Parallel fan-out (each tool call is independent, we await Promise.allSettled):
 *
 *   1. Exa News Search (whitelisted domains, last 30d) — news headlines + URLs
 *   2. Exa Contents on the top N URLs — clean markdown + highlights
 *   3. SERP Google News — complementary fresh index, locale-aware
 *   4. SERP Google PAA (related questions) — reader question seeds
 *   5. SERP Google Trends — rising/flat signal for the topic
 *   6. SERP YouTube search — outlier video + shorts patterns
 *   7. Optional SERP Google Ads Transparency — competitor ad creatives
 *
 * Returns a single object with all streams plus a `_telemetry` block
 * recording which streams succeeded, failure reasons, and total latency.
 *
 * Cost: each tool logs its own cost_ledger row. Typical cost per research
 * call: $0.04-0.08 depending on how many URLs get contents-extracted.
 */

import {
  exaNewsSearch,
  exaContents,
  exaAnswer,
} from './exaResearch.js';
import {
  googleNews,
  googleRelatedQuestions,
  googleTrends,
  youtubeSearch,
  googleAdsTransparency,
  googleScholarCaseLaw,
  googleDiscussionsAndForums,
} from './serpResearch.js';

const DEFAULT_CONTENT_URL_LIMIT = 4;  // Exa Contents is priced per URL — keep bounded.

/**
 * Build a consolidated research context for a topic / query.
 *
 * @param {object} opts
 * @param {string} opts.query              — the topic query to research
 * @param {string} [opts.locale_gl='us']   — country code for SERP (e.g. 'au')
 * @param {string} [opts.locale_hl='en']
 * @param {string} [opts.trends_geo]       — 2-letter country code for Trends (defaults to locale_gl uppercased)
 * @param {number} [opts.num_news=8]
 * @param {number} [opts.num_content_urls=4]  — how many URLs to Contents-extract
 * @param {string[]} [opts.news_include_domains]  — Exa News domain whitelist override
 * @param {string} [opts.advertiser_id]    — optional Google Ads Transparency advertiser ID (competitor)
 * @param {string[]} [opts.enabled]        — subset of streams to run (defaults to all safe streams)
 * @param {number}   [opts.paa_answer_count=0]  — how many PAA questions to enrich with Exa Answer (costly; default off)
 * @param {string}   [opts.case_law_query]      — override query for Scholar case law; omit = reuse `query`
 * @param {string}   [opts.location]            — US city/state string for Google forums, e.g. "Austin, TX, Texas, United States"
 * @param {string}   [opts.username]
 * @returns {Promise<ResearchContext>}
 */
export async function researchTopic({
  query,
  locale_gl = 'us',
  locale_hl = 'en',
  trends_geo,
  num_news = 8,
  num_content_urls = DEFAULT_CONTENT_URL_LIMIT,
  news_include_domains,
  advertiser_id,
  enabled,
  paa_answer_count = 0,
  case_law_query,
  location,
  username = null,
  // Round-8 Agent 4 #5: per-user SERP key threading. When omitted, the
  // serpResearch helpers fall back to process.env (owner-only path).
  serpKey = null,
  exaKey = null,
}) {
  if (!query) throw new Error('researchTopic: query required');

  const allStreams = [
    'exa_news', 'exa_contents',
    'serp_news', 'serp_paa', 'serp_trends', 'serp_youtube', 'serp_ads',
    'serp_case_law', 'serp_forums', 'paa_answers',
  ];
  // Stream-key alias map. The frontend Brand Kit modal + the migration
  // default for brand_kit.research_streams.enabled use the LEGACY short
  // names ('forums', 'case_law'); this code uses the prefixed names
  // ('serp_forums', 'serp_case_law'). Without alias translation, every
  // brand using the migration default silently has those two streams
  // disabled, and the Distiller then emits empty arrays for forum_snippets
  // + case_law. Round-4 audit (Audit 1, finding #1) flagged this as the
  // #1 stream-quality regression in production.
  const STREAM_KEY_ALIASES = {
    forums: 'serp_forums',
    case_law: 'serp_case_law',
    paa: 'serp_paa',
    news: 'serp_news',
    trends: 'serp_trends',
    youtube: 'serp_youtube',
    ads: 'serp_ads',
  };
  const requestedStreams = (enabled || allStreams).map((s) => STREAM_KEY_ALIASES[s] || s);
  // Validate against the canonical list AFTER alias resolution. Unknown
  // stream keys are a configuration error (typo, schema drift, frontend
  // mistake). Fail loud — no silent drop.
  const unknownStreams = requestedStreams.filter((s) => !allStreams.includes(s));
  if (unknownStreams.length > 0) {
    throw new Error(`researchTopic: unknown research stream keys: ${unknownStreams.join(', ')}. Valid keys: ${allStreams.join(', ')} (legacy aliases: ${Object.keys(STREAM_KEY_ALIASES).join(', ')})`);
  }
  const run = new Set(requestedStreams);
  const trendsGeo = trends_geo || locale_gl.toUpperCase();

  const t0 = Date.now();
  const telemetry = { started_at: new Date(t0).toISOString(), streams: {} };

  // Stream 1: Exa News Search — returns URLs + highlights
  const exaNewsP = run.has('exa_news')
    ? exaNewsSearch({
        query,
        numResults: num_news,
        includeDomains: news_include_domains,
        contents: { highlights: { maxCharacters: 4000 } },
        username,
        exaKey,
      }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  // Streams 3-7 run in parallel — independent of Exa news URLs.
  const serpNewsP = run.has('serp_news')
    ? googleNews({ query, gl: locale_gl, hl: locale_hl, tbs: 'qdr:w', username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpPaaP = run.has('serp_paa')
    ? googleRelatedQuestions({ query, max: 12, expandDepth: 1, username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpTrendsP = run.has('serp_trends')
    ? googleTrends({ query, date: 'today 12-m', geo: trendsGeo, data_type: 'TIMESERIES', username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpYoutubeP = run.has('serp_youtube')
    ? youtubeSearch({ query, gl: locale_gl, hl: locale_hl, username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpAdsP = (run.has('serp_ads') && advertiser_id)
    ? googleAdsTransparency({ advertiser_id, region: trendsGeo, text: query, username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpCaseLawP = run.has('serp_case_law')
    ? googleScholarCaseLaw({ query: case_law_query || query, username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const serpForumsP = run.has('serp_forums')
    ? googleDiscussionsAndForums({ query, location, gl: locale_gl, hl: locale_hl, max: 10, username, serpKey }).catch((e) => ({ _error: e.message }))
    : Promise.resolve(null);

  const [exaNews, serpNews, serpPaa, serpTrends, serpYt, serpAds, serpCaseLaw, serpForums] =
    await Promise.all([exaNewsP, serpNewsP, serpPaaP, serpTrendsP, serpYoutubeP, serpAdsP, serpCaseLawP, serpForumsP]);

  // Stream 2: Exa Contents — extract clean text from top N URLs from exaNews
  let exaContentsResult = null;
  if (run.has('exa_contents') && exaNews && !exaNews._error) {
    const urls = (exaNews.results || [])
      .map((r) => r.url)
      .filter(Boolean)
      .slice(0, num_content_urls);
    if (urls.length) {
      try {
        exaContentsResult = await exaContents({
          urls,
          highlights: { maxCharacters: 3000 },
          text: { maxCharacters: 8000 },
          maxAgeHours: 48,
          username,
          exaKey,
        });
      } catch (e) {
        exaContentsResult = { _error: e.message };
      }
    }
  }

  // Stream 8 (optional): Exa Answer enrichment on the top-K PAA questions.
  // Feeds the Distiller grounded Q→A pairs with citations. Costly per Q, so
  // default off (paa_answer_count=0). Typical: enable for 2-3 top questions.
  let paaAnswers = null;
  if (run.has('paa_answers') && paa_answer_count > 0 && serpPaa && !serpPaa._error && Array.isArray(serpPaa)) {
    const topQuestions = serpPaa.slice(0, paa_answer_count).map((q) => q.question).filter(Boolean);
    const answers = await Promise.all(
      topQuestions.map((q) =>
        exaAnswer({ query: q, username, exaKey }).catch((e) => ({ _error: e.message, question: q }))
      )
    );
    paaAnswers = topQuestions.map((q, idx) => {
      const res = answers[idx];
      if (res?._error) return { question: q, error: res._error };
      return {
        question: q,
        answer: res?.answer || '',
        citations: Array.isArray(res?.citations)
          ? res.citations.map((c) => ({ url: c.url, title: c.title, publishedDate: c.publishedDate })).slice(0, 4)
          : [],
      };
    });
  }

  telemetry.streams = {
    exa_news:     exaNews?._error ? { ok: false, error: exaNews._error }
                 : exaNews ? { ok: true, result_count: (exaNews.results || []).length } : { skipped: true },
    exa_contents: exaContentsResult?._error ? { ok: false, error: exaContentsResult._error }
                 : exaContentsResult ? { ok: true, url_count: (exaContentsResult.results || []).length } : { skipped: true },
    serp_news:    serpNews?._error ? { ok: false, error: serpNews._error }
                 : serpNews ? { ok: true, result_count: (serpNews || []).length } : { skipped: true },
    serp_paa:     serpPaa?._error ? { ok: false, error: serpPaa._error }
                 : serpPaa ? { ok: true, question_count: (serpPaa || []).length } : { skipped: true },
    serp_trends:  serpTrends?._error ? { ok: false, error: serpTrends._error }
                 : serpTrends ? { ok: true, trajectory: serpTrends.trajectory, avg: serpTrends.average_interest } : { skipped: true },
    serp_youtube: serpYt?._error ? { ok: false, error: serpYt._error }
                 : serpYt ? { ok: true, video_count: (serpYt.video_results || []).length, shorts_count: (serpYt.shorts_results || []).length } : { skipped: true },
    serp_ads:     serpAds?._error ? { ok: false, error: serpAds._error }
                 : serpAds ? { ok: true, ad_count: (serpAds || []).length } : { skipped: true },
    serp_case_law: serpCaseLaw?._error ? { ok: false, error: serpCaseLaw._error }
                 : serpCaseLaw ? { ok: true, case_count: (serpCaseLaw.case_results || []).length } : { skipped: true },
    serp_forums:  serpForums?._error ? { ok: false, error: serpForums._error }
                 : serpForums ? { ok: true, result_count: (serpForums || []).length } : { skipped: true },
    paa_answers:  paaAnswers ? { ok: true, answer_count: paaAnswers.length } : { skipped: true },
  };
  telemetry.completed_at = new Date().toISOString();
  telemetry.duration_ms = Date.now() - t0;

  return {
    query,
    locale: { gl: locale_gl, hl: locale_hl, trends_geo: trendsGeo },

    // Exa News URLs + highlights
    exa_news: exaNews?._error ? null : (exaNews?.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      publishedDate: r.publishedDate || r.published_date,
      highlights: r.highlights || [],
      domain: r.url ? new URL(r.url).hostname : '',
    })),

    // Exa Contents extraction (clean markdown / highlights)
    extracted_content: exaContentsResult?._error ? null : (exaContentsResult?.results || []).map((r) => ({
      url: r.url,
      title: r.title,
      text: r.text || null,
      highlights: r.highlights || [],
      publishedDate: r.publishedDate || r.published_date,
    })),

    // SERP complementary news
    serp_news: serpNews?._error ? null : serpNews,

    // Reader questions
    related_questions: serpPaa?._error ? null : serpPaa,

    // Trends signal — used by callers as a gate
    trends: serpTrends?._error ? null : {
      trajectory: serpTrends?.trajectory ?? null,
      average_interest: serpTrends?.average_interest ?? null,
      latest_interest: serpTrends?.latest_interest ?? null,
      rising_queries: serpTrends?.rising_queries || [],
      top_queries: serpTrends?.top_queries || [],
    },

    // Outlier video patterns
    youtube: serpYt?._error ? null : {
      videos: serpYt?.video_results || [],
      shorts: serpYt?.shorts_results || [],
    },

    // Competitor ads (optional)
    competitor_ads: serpAds?._error ? null : serpAds,

    // Case law — named cases + holdings; great for legal-adjacent brands
    case_law: serpCaseLaw?._error ? null : (serpCaseLaw?.case_results || []),

    // Forums / discussions — voice-of-customer
    forums: serpForums?._error ? null : serpForums,

    // Exa Answer enrichment on top PAA questions (opt-in via paa_answer_count)
    paa_answers: paaAnswers,

    _telemetry: telemetry,
  };
}

/**
 * Trend-gate helper — returns true when a topic's trajectory is rising or its
 * average interest is meaningful. Callers pass this before spending Opus
 * budget on topics that are flatlining.
 */
export function isTopicTrending(researchContext, { minAvg = 10, minTrajectory = -0.25 } = {}) {
  const t = researchContext?.trends;
  if (!t) return true; // no trend data — don't gate
  if (t.average_interest != null && t.average_interest < minAvg) return false;
  if (t.trajectory != null && t.trajectory < minTrajectory) return false;
  return true;
}

/**
 * Summarise a research_context into a compact prompt string for the Writer.
 * The Writer team owns the final integration — this helper just gives them a
 * ready-to-concatenate block so they don't have to re-assemble it.
 */
export function researchContextToPrompt(ctx, { maxQuestions = 8, maxNews = 6, maxContentExtracts = 3 } = {}) {
  if (!ctx) return '';
  const parts = [];

  if (ctx.related_questions?.length) {
    parts.push(
      'READER QUESTIONS (Google "People Also Ask"):',
      ...ctx.related_questions.slice(0, maxQuestions).map((q, i) => `  ${i + 1}. ${q.question}`),
    );
  }

  if (ctx.exa_news?.length || ctx.serp_news?.length) {
    parts.push('', 'RECENT NEWS:');
    const exaNews = (ctx.exa_news || []).slice(0, maxNews).map((n) => `  - ${n.title} (${n.domain})`);
    const serpNews = (ctx.serp_news || []).slice(0, maxNews).map((n) => `  - ${n.title} — ${n.source} (${n.date})`);
    parts.push(...exaNews, ...serpNews);
  }

  if (ctx.extracted_content?.length) {
    parts.push('', 'ARTICLE EXCERPTS (grounding):');
    for (const e of ctx.extracted_content.slice(0, maxContentExtracts)) {
      const hl = (e.highlights || []).slice(0, 2).join(' … ');
      parts.push(`  [${e.title || e.url}]`, hl ? `    ${hl}` : '');
    }
  }

  if (ctx.trends) {
    const t = ctx.trends;
    const traj = t.trajectory == null ? 'unknown' : t.trajectory > 0.2 ? 'RISING' : t.trajectory < -0.2 ? 'FALLING' : 'FLAT';
    parts.push('', `TRENDS: avg_interest=${t.average_interest ?? '?'} trajectory=${traj}`);
    if (t.rising_queries?.length) {
      parts.push(`  Rising queries: ${t.rising_queries.slice(0, 5).map((q) => q.query).join(', ')}`);
    }
  }

  if (ctx.youtube?.videos?.length) {
    parts.push('', 'OUTLIER VIDEOS (proven patterns):');
    for (const v of ctx.youtube.videos.slice(0, 4)) {
      parts.push(`  - "${v.title}" (${v.views || 'views unknown'}, ${v.channel})`);
    }
  }

  if (ctx.competitor_ads?.length) {
    parts.push('', 'COMPETITOR ADS currently running:');
    for (const a of ctx.competitor_ads.slice(0, 3)) {
      parts.push(`  - [${a.format}] ${a.text || '(no text)'}`);
    }
  }

  return parts.join('\n');
}

export default { researchTopic, isTopicTrending, researchContextToPrompt };
