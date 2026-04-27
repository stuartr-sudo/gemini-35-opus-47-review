/**
 * SERP API research helpers.
 *
 * Wraps the `serpapi` SDK with per-engine helpers that each log cost to
 * `cost_ledger` (category='serp', model='serp-search', per_search pricing).
 *
 * Engines covered:
 *   - googleSearch              — organic + related_questions + knowledge_graph + answer_box
 *   - googleRelatedQuestions    — PAA expansion via google_related_questions
 *   - googleNews                — fresh news, date-sortable
 *   - googleTrends              — interest over time (TIMESERIES) + geo breakdown
 *   - youtubeSearch             — YouTube engine (video_results + shorts_results + channel_results)
 *   - googleShortVideos         — Google short-video results for a query
 *   - googleAdsTransparency     — competitor ad creatives from Google Ads Transparency Center
 *
 * SERP_API_KEY must be set in the environment.
 *
 * Consumed by:
 *   - api/lib/topicResearcher.js     → orchestrator that fans out across all helpers
 *   - api/brands/generate-topics.js  → Trending (News + PAA + Trends gate + Outlier)
 *   - api/studio/paa-themes.js       → live PAA fallback
 */

import { getJson } from 'serpapi';
import { logCost } from './costLogger.js';

// Round-8 Agent 4 #5: per-user SERP key — accepts an explicit override
// (typically `userKeys.serpKey` from getUserKeys) and falls back to the
// server env. Callers that want owner-only fallback should resolve the
// per-user key via getUserKeys upstream and pass it in. The env fallback
// here is the hop the OWNER hits when getUserKeys returns null + their
// account is gated as owner; non-owner accounts will get null from
// getUserKeys and the explicit override path is the only one that runs.
function apiKey(override) {
  if (override) return override;
  const key = process.env.SERP_API_KEY || process.env.SERPAPI_KEY;
  if (!key) throw new Error('SERP_API_KEY not configured');
  return key;
}

function logSerpCost(operation, username, metadata = {}) {
  // serpapi.com "Developer" plan: $75 / month / 5000 searches ≈ $0.015/search.
  // Conservative estimate. Adjust the 'serp-search' entry in costLogger.js
  // PRICING if your plan is different — we pass the metadata so a future
  // per_search pricing can pick it up.
  if (!username) return;
  logCost({
    username,
    category: 'serp',
    operation,
    model: 'serp-search',
    metadata: { ...metadata, search_count: 1 },
  }).catch(() => {});
}

/**
 * Basic Google organic search via SERP API.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.location]       — e.g. 'Australia', 'United States'
 * @param {string} [opts.gl='us']        — country code
 * @param {string} [opts.hl='en']        — language
 * @param {number} [opts.num=10]         — result count (1-100)
 * @param {string} [opts.username]       — cost logger attribution
 * @returns {Promise<{ organic_results, related_questions, related_searches, knowledge_graph, answer_box }>}
 */
export async function googleSearch({ query, location, gl = 'us', hl = 'en', num = 10, username = null, serpKey = null }) {
  if (!query) throw new Error('googleSearch: query required');
  const params = {
    engine: 'google',
    api_key: apiKey(serpKey),
    q: query,
    gl,
    hl,
    num,
  };
  if (location) params.location = location;

  const json = await getJson(params);
  logSerpCost('google_search', username, { query, gl, hl });
  return {
    organic_results:     json.organic_results || [],
    related_questions:   json.related_questions || [],
    related_searches:    json.related_searches || [],
    knowledge_graph:     json.knowledge_graph || null,
    answer_box:          json.answer_box || null,
  };
}

/**
 * Fetch Google's "People Also Ask" expansion for a query.
 *
 * A standard `engine: google` call returns the FIRST few related_questions
 * inline. For deep PAA trees you can follow the returned tokens via the
 * `google_related_questions` engine. This helper does it in one pass: initial
 * search → collect up to N related_questions, optionally expand the first K
 * via the google_related_questions engine.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {number} [opts.max=12]            — max questions to return
 * @param {number} [opts.expandDepth=0]     — how many questions to expand (0 = just the surface set)
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ question, snippet, title, link }>>}
 */
export async function googleRelatedQuestions({ query, max = 12, expandDepth = 0, username = null, serpKey = null }) {
  if (!query) throw new Error('googleRelatedQuestions: query required');
  const baseParams = {
    engine: 'google',
    api_key: apiKey(serpKey),
    q: query,
    num: 10,
  };

  const base = await getJson(baseParams);
  logSerpCost('google_related_questions_seed', username, { query });

  const surface = Array.isArray(base.related_questions) ? base.related_questions : [];
  const collected = [];

  for (const r of surface) {
    if (collected.length >= max) break;
    collected.push({
      question: r.question || '',
      snippet:  r.snippet  || '',
      title:    r.title    || '',
      link:     r.link     || '',
    });
  }

  // Optional deep-expand: for each of the first `expandDepth` questions that
  // carry a next_page_token, call the google_related_questions engine.
  if (expandDepth > 0) {
    const expandable = surface.filter((r) => r.next_page_token).slice(0, expandDepth);
    for (const seed of expandable) {
      try {
        const expanded = await getJson({
          engine: 'google_related_questions',
          api_key: apiKey(serpKey),
          next_page_token: seed.next_page_token,
        });
        logSerpCost('google_related_questions_expand', username, { seed: seed.question });
        for (const r of (expanded.related_questions || [])) {
          if (collected.length >= max) break;
          collected.push({
            question: r.question || '',
            snippet:  r.snippet  || '',
            title:    r.title    || '',
            link:     r.link     || '',
          });
        }
        if (collected.length >= max) break;
      } catch (err) {
        console.warn(`[serpResearch] related-questions expand failed for "${seed.question}":`, err.message);
      }
    }
  }

  return collected;
}

/**
 * Google News results for a query — fresh, date-sorted.
 *
 * Used for Trending topic seeding alongside Exa.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {string} [opts.tbs='qdr:w']  — time filter: 'qdr:d' day, 'qdr:w' week, 'qdr:m' month
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, snippet, date, source }>>}
 */
export async function googleNews({ query, gl = 'us', hl = 'en', tbs = 'qdr:w', username = null, serpKey = null }) {
  if (!query) throw new Error('googleNews: query required');
  const json = await getJson({
    engine: 'google_news',
    api_key: apiKey(serpKey),
    q: query,
    gl,
    hl,
    tbs,
  });
  logSerpCost('google_news', username, { query, tbs });
  const stories = Array.isArray(json.news_results) ? json.news_results : [];
  return stories.map((s) => ({
    title:   s.title   || '',
    link:    s.link    || '',
    snippet: s.snippet || '',
    date:    s.date    || '',
    source:  s.source?.name || s.source || '',
  }));
}

/**
 * Google Trends — interest over time for a query.
 *
 * @param {object} opts
 * @param {string} opts.query               — query OR comma-separated list (max 5 for comparison)
 * @param {string} [opts.date='today 12-m'] — 'now 1-d', 'now 7-d', 'today 1-m', 'today 3-m', 'today 12-m', 'today 5-y', 'all'
 * @param {string} [opts.geo]               — country code, e.g. 'US', 'AU'; omit for worldwide
 * @param {string} [opts.tz='0']            — timezone offset minutes from UTC (e.g. '420' = UTC-7)
 * @param {string} [opts.data_type='TIMESERIES'] — TIMESERIES | GEO_MAP | RELATED_QUERIES | RELATED_TOPICS
 * @param {string} [opts.username]
 * @returns {Promise<{ interest_over_time, average_interest, rising_queries, top_queries, geo_map, raw }>}
 */
export async function googleTrends({
  query,
  date = 'today 12-m',
  geo,
  tz = '0',
  data_type = 'TIMESERIES',
  username = null,
  serpKey = null,
}) {
  if (!query) throw new Error('googleTrends: query required');
  const params = {
    engine: 'google_trends',
    api_key: apiKey(serpKey),
    q: query,
    date,
    tz,
    data_type,
  };
  if (geo) params.geo = geo;

  const json = await getJson(params);
  logSerpCost('google_trends', username, { query, date, data_type, geo: geo || 'worldwide' });

  const interest = json.interest_over_time?.timeline_data || [];
  const latest = interest[interest.length - 1]?.values?.[0]?.extracted_value ?? null;
  const firstN = interest.slice(0, 4).map(t => t.values?.[0]?.extracted_value || 0);
  const lastN  = interest.slice(-4).map(t => t.values?.[0]?.extracted_value || 0);
  const earlyAvg = firstN.length ? firstN.reduce((a, b) => a + b, 0) / firstN.length : 0;
  const lateAvg  = lastN.length  ? lastN.reduce((a, b) => a + b, 0) / lastN.length  : 0;
  const trajectory = earlyAvg === 0 ? null : (lateAvg - earlyAvg) / Math.max(1, earlyAvg);

  return {
    interest_over_time: interest,
    average_interest: Math.round((interest.reduce((a, t) => a + (t.values?.[0]?.extracted_value || 0), 0) / Math.max(1, interest.length)) * 10) / 10,
    latest_interest: latest,
    trajectory, // >0 rising, <0 falling, null when we can't tell
    rising_queries: json.related_queries?.rising || [],
    top_queries: json.related_queries?.top || [],
    geo_map: json.interest_by_region?.map || [],
    raw: json,
  };
}

/**
 * YouTube search — returns video_results, shorts_results, channel_results all in one call.
 *
 * Replaces the `site:youtube.com` hack in generate-topics.js outlier search.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {string} [opts.sp]           — filter/sort encoded param (e.g. 'CAMSAhAB' = this week + sort by view count)
 * @param {string} [opts.username]
 * @returns {Promise<{ video_results, shorts_results, channel_results }>}
 */
export async function youtubeSearch({ query, gl = 'us', hl = 'en', sp, username = null, serpKey = null }) {
  if (!query) throw new Error('youtubeSearch: query required');
  const params = {
    engine: 'youtube',
    api_key: apiKey(serpKey),
    search_query: query,
    gl,
    hl,
  };
  if (sp) params.sp = sp;

  const json = await getJson(params);
  logSerpCost('youtube_search', username, { query });

  const trimVideo = (v) => ({
    title: v.title || '',
    link: v.link || '',
    channel: v.channel?.name || v.channel || '',
    published_time: v.published_time || '',
    views: v.views || null,
    duration: v.length || '',
    description: v.description || '',
    thumbnail: v.thumbnail?.static || v.thumbnail || null,
  });

  return {
    video_results:   (json.video_results   || []).map(trimVideo),
    shorts_results:  (json.shorts_results  || []).map(trimVideo),
    channel_results: (json.channel_results || []).map((c) => ({
      title: c.title, link: c.link, subscribers: c.subscribers, description: c.description,
    })),
  };
}

/**
 * Google Short Videos — scraped short-form video results for a query.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, source, duration, views, published, thumbnail, description }>>}
 */
export async function googleShortVideos({ query, gl = 'us', hl = 'en', username = null, serpKey = null }) {
  if (!query) throw new Error('googleShortVideos: query required');
  const json = await getJson({
    engine: 'google_short_videos',
    api_key: apiKey(serpKey),
    q: query,
    gl,
    hl,
  });
  logSerpCost('google_short_videos', username, { query });

  const items = json.short_video_results || [];
  return items.map((v) => ({
    title: v.title || '',
    link: v.link || '',
    source: v.source || '',
    duration: v.duration || v.length || '',
    views: v.views || null,
    published: v.published_date || v.date || '',
    thumbnail: v.thumbnail || null,
    description: v.description || v.snippet || '',
  }));
}

/**
 * Google Ads Transparency Center — pull a competitor's currently-running ad creatives.
 *
 * @param {object} opts
 * @param {string} opts.advertiser_id  — AR-prefixed ID from the transparency center URL
 * @param {string} [opts.region]       — 2-letter country code
 * @param {string} [opts.text]         — free-text filter
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ creative_id, format, first_shown, last_shown, preview_url, text, video_url, image_url, landing_url }>>}
 */
export async function googleAdsTransparency({ advertiser_id, region, text, username = null, serpKey = null }) {
  if (!advertiser_id) throw new Error('googleAdsTransparency: advertiser_id required');
  const params = {
    engine: 'google_ads_transparency_center',
    api_key: apiKey(serpKey),
    advertiser_id,
  };
  if (region) params.region = region;
  if (text)   params.text = text;

  const json = await getJson(params);
  logSerpCost('google_ads_transparency', username, { advertiser_id });

  const ads = json.ad_creatives || [];
  return ads.map((a) => ({
    creative_id: a.creative_id || a.id || '',
    format:      a.format      || a.creative_type || '',
    first_shown: a.first_shown || a.first_shown_date || '',
    last_shown:  a.last_shown  || a.last_shown_date  || '',
    preview_url: a.preview_url || a.link || '',
    text:        a.text        || a.headline || a.description || '',
    video_url:   a.video_url   || null,
    image_url:   a.image_url   || a.thumbnail || null,
    landing_url: a.landing_url || a.destination_url || null,
  }));
}

/**
 * Google Scholar Case Law — search legal opinions + cases.
 *
 * Useful for brands whose content requires legal grounding (Assureful:
 * product-liability cases; fintech: securities-fraud cases; healthtech:
 * malpractice). Pass either a free-text query OR a case_id.
 *
 * @param {object} opts
 * @param {string} [opts.query]          — free-text query, e.g. "marketplace product liability"
 * @param {string} [opts.case_id]        — Scholar case id; returns that specific opinion
 * @param {string} [opts.jurisdiction]   — e.g. 'us-federal' or a specific court
 * @param {number} [opts.start]          — pagination offset
 * @param {string} [opts.username]
 * @returns {Promise<{ case_results, pagination }>}
 */
export async function googleScholarCaseLaw({
  query,
  case_id,
  jurisdiction,
  start,
  username = null,
  serpKey = null,
}) {
  if (!query && !case_id) throw new Error('googleScholarCaseLaw: query or case_id required');
  const params = { engine: 'google_scholar_case_law', api_key: apiKey(serpKey) };
  if (query)        params.q            = query;
  if (case_id)      params.case_id      = case_id;
  if (jurisdiction) params.scisbd       = jurisdiction;
  if (start)        params.start        = start;

  const json = await getJson(params);
  logSerpCost('google_scholar_case_law', username, { query, case_id });

  const cases = json.case_results || [];
  const mapped = cases.map((c) => ({
    case_id:       c.case_id       || c.id || '',
    title:         c.title         || '',
    link:          c.link          || '',
    snippet:       c.snippet       || c.publication_info?.summary || '',
    court:         c.publication_info?.summary || c.court || '',
    year:          c.year          || c.publication_info?.authors?.[0]?.year || '',
    cited_by_count: c.inline_links?.cited_by?.total || null,
  }));
  return { case_results: mapped, pagination: json.pagination || null };
}

/**
 * Google discussions_and_forums — voice-of-customer from Reddit / forums / Q&A
 * sites. Surfaced by the main google engine as a SERP feature; we pull it here
 * with a dedicated helper for clarity.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.location]
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {number} [opts.max=10]
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, source, snippet, date, extensions }>>}
 */
export async function googleDiscussionsAndForums({
  query,
  location,
  gl = 'us',
  hl = 'en',
  max = 10,
  username = null,
  serpKey = null,
}) {
  if (!query) throw new Error('googleDiscussionsAndForums: query required');
  const params = {
    engine: 'google',
    api_key: apiKey(serpKey),
    q: query,
    gl,
    hl,
    device: 'desktop',
  };
  if (location) params.location = location;

  const json = await getJson(params);
  logSerpCost('google_discussions_and_forums', username, { query });

  const df = Array.isArray(json.discussions_and_forums) ? json.discussions_and_forums : [];
  return df.slice(0, max).map((d) => ({
    title:      d.title      || '',
    link:       d.link       || '',
    source:     d.source     || (d.link ? new URL(d.link).hostname : ''),
    snippet:    d.snippet    || '',
    date:       d.date       || '',
    extensions: d.extensions || [],
  }));
}

/**
 * Reddit thread mining via SERP `site:reddit.com` search.
 *
 * Voice-of-customer gold for the Red / Black hats. Returns organic results
 * restricted to reddit.com, sortable by recency. Different from
 * `googleDiscussionsAndForums` in two ways: (1) hard site restriction instead
 * of relying on the SERP feature appearing, (2) can target a specific subreddit
 * via `subreddit` param.
 *
 * @param {object} opts
 * @param {string} opts.query              — e.g. "wasted money on agency"
 * @param {string} [opts.subreddit]        — narrow to r/<sub>, e.g. 'smallbusiness'
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {number} [opts.num=10]
 * @param {string} [opts.tbs]              — e.g. 'qdr:y' for past year
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, snippet, date, source }>>}
 */
export async function redditSearch({
  query,
  subreddit,
  gl = 'us',
  hl = 'en',
  num = 10,
  tbs,
  username = null,
  serpKey = null,
}) {
  if (!query) throw new Error('redditSearch: query required');
  const site = subreddit ? `site:reddit.com/r/${subreddit}` : 'site:reddit.com';
  const params = {
    engine: 'google',
    api_key: apiKey(serpKey),
    q: `${query} ${site}`,
    gl,
    hl,
    num,
  };
  if (tbs) params.tbs = tbs;

  const json = await getJson(params);
  logSerpCost('reddit_search', username, { query, subreddit: subreddit || null });

  const organic = Array.isArray(json.organic_results) ? json.organic_results : [];
  return organic.map((r) => ({
    title:   r.title   || '',
    link:    r.link    || '',
    snippet: r.snippet || '',
    date:    r.date    || '',
    source:  'reddit.com',
  }));
}

/**
 * Quora thread mining via SERP `site:quora.com` search.
 *
 * Same shape as redditSearch — Red / Yellow / Blue hats benefit from Quora's
 * long-form Q&A answers (buying-process rationales, aspirational destinations).
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.gl='us']
 * @param {string} [opts.hl='en']
 * @param {number} [opts.num=10]
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, snippet, date, source }>>}
 */
export async function quoraSearch({
  query,
  gl = 'us',
  hl = 'en',
  num = 10,
  username = null,
  serpKey = null,
}) {
  if (!query) throw new Error('quoraSearch: query required');
  const json = await getJson({
    engine: 'google',
    api_key: apiKey(serpKey),
    q: `${query} site:quora.com`,
    gl,
    hl,
    num,
  });
  logSerpCost('quora_search', username, { query });

  const organic = Array.isArray(json.organic_results) ? json.organic_results : [];
  return organic.map((r) => ({
    title:   r.title   || '',
    link:    r.link    || '',
    snippet: r.snippet || '',
    date:    r.date    || '',
    source:  'quora.com',
  }));
}

/**
 * Google Scholar search — academic research for White Hat grounding.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {number} [opts.num=10]
 * @param {string} [opts.as_ylo]            — earliest year, e.g. '2022'
 * @param {string} [opts.username]
 * @returns {Promise<Array<{ title, link, snippet, publication, cited_by }>>}
 */
export async function googleScholar({
  query,
  num = 10,
  as_ylo,
  username = null,
  serpKey = null,
}) {
  if (!query) throw new Error('googleScholar: query required');
  const params = {
    engine: 'google_scholar',
    api_key: apiKey(serpKey),
    q: query,
    num,
  };
  if (as_ylo) params.as_ylo = as_ylo;

  const json = await getJson(params);
  logSerpCost('google_scholar', username, { query });

  const organic = Array.isArray(json.organic_results) ? json.organic_results : [];
  return organic.map((r) => ({
    title:       r.title       || '',
    link:        r.link        || '',
    snippet:     r.snippet     || '',
    publication: r.publication_info?.summary || '',
    cited_by:    r.inline_links?.cited_by?.total || null,
    year:        r.publication_info?.summary?.match(/\b(19|20)\d{2}\b/)?.[0] || null,
  }));
}

export default {
  googleSearch,
  googleRelatedQuestions,
  googleNews,
  googleTrends,
  youtubeSearch,
  googleShortVideos,
  googleAdsTransparency,
  googleScholarCaseLaw,
  googleDiscussionsAndForums,
  redditSearch,
  quoraSearch,
  googleScholar,
};
