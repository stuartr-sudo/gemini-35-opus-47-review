/**
 * Exa API research helpers.
 *
 * Wraps the `exa-js` SDK with:
 *   - exaSearch             — /search (type: auto | neural | keyword | deep | deep-lite | deep-reasoning)
 *   - exaNewsSearch         — /search pre-tuned for news queries (domain whitelist + date filter)
 *   - exaContents           — /contents (clean markdown + highlights + summaries + subpage crawl)
 *   - exaFindSimilar        — /findSimilar
 *   - exaAnswer             — /answer (RAG with citations)
 *   - Monitors: createMonitor, listMonitors, getMonitor, updateMonitor, deleteMonitor,
 *               triggerMonitor, listMonitorRuns, getMonitorRun, verifyMonitorWebhook
 *   - Websets: createWebset, listWebsets, getWebset, cancelWebset, listWebsetItems
 *
 * Every LLM/search call logs to cost_ledger (category='exa', model='exa-<op>').
 *
 * EXA_API_KEY must be set.
 */

import Exa from 'exa-js';
import crypto from 'node:crypto';
import { logCost } from './costLogger.js';

// Round-8 Agent 4 #5: per-user Exa key support. The previous singleton
// memoized the OWNER env key on first call and re-used it for every later
// caller — leaking the owner's quota to non-owner users that arrived
// after the first call. With per-user threading enabled below, callers
// pass `exaKey` (typically `userKeys.exaKey`) and we build a fresh client
// for that key. The owner-env path is still available when no key is
// passed (and the OWNER_EMAIL gate already filtered upstream in
// getUserKeys).
let _envClient = null;
function client(exaKey) {
  if (exaKey) return new Exa(exaKey);
  if (_envClient) return _envClient;
  const key = process.env.EXA_API_KEY;
  if (!key) throw new Error('EXA_API_KEY not configured');
  _envClient = new Exa(key);
  return _envClient;
}

function logExaCost(operation, username, metadata = {}) {
  if (!username) return;
  logCost({
    username,
    category: 'exa',
    operation,
    model: `exa-${operation}`,
    metadata: { ...metadata, search_count: metadata.search_count ?? 1 },
  }).catch(() => {});
}

// Trusted news domain whitelist for exaNewsSearch when caller doesn't pass one.
// Bias toward established outlets; callers can override.
const DEFAULT_NEWS_DOMAINS = [
  'reuters.com', 'apnews.com', 'bbc.com', 'nytimes.com', 'wsj.com',
  'ft.com', 'economist.com', 'bloomberg.com', 'theguardian.com',
  'techcrunch.com', 'theverge.com', 'arstechnica.com', 'wired.com',
];

/**
 * Generic Exa search.
 *
 * @param {object} opts
 * @param {string} opts.query
 * @param {string} [opts.type='auto']      — 'auto' | 'neural' | 'keyword' | 'deep' | 'deep-lite' | 'deep-reasoning'
 * @param {number} [opts.numResults=10]
 * @param {string[]} [opts.includeDomains]
 * @param {string[]} [opts.excludeDomains]
 * @param {string} [opts.startPublishedDate]
 * @param {string} [opts.endPublishedDate]
 * @param {object} [opts.contents]         — { text, highlights, summary } — to pull content alongside search
 * @param {object} [opts.outputSchema]     — for deep variants, structured output
 * @param {string} [opts.systemPrompt]     — synthesis guidance
 * @param {string} [opts.username]
 * @returns {Promise<{ results, output, autopromptString, resolvedSearchType }>}
 */
export async function exaSearch({
  query,
  type = 'auto',
  numResults = 10,
  includeDomains,
  excludeDomains,
  startPublishedDate,
  endPublishedDate,
  contents,
  outputSchema,
  systemPrompt,
  username = null,
  exaKey = null,
}) {
  if (!query) throw new Error('exaSearch: query required');
  const opts = { type, numResults };
  if (includeDomains)     opts.includeDomains     = includeDomains;
  if (excludeDomains)     opts.excludeDomains     = excludeDomains;
  if (startPublishedDate) opts.startPublishedDate = startPublishedDate;
  if (endPublishedDate)   opts.endPublishedDate   = endPublishedDate;
  if (contents)           opts.contents           = contents;
  if (outputSchema)       opts.outputSchema       = outputSchema;
  if (systemPrompt)       opts.systemPrompt       = systemPrompt;

  const res = await client(exaKey).search(query, opts);
  logExaCost('search', username, { query, type, numResults });
  return res;
}

/**
 * Exa news search — pre-configured for news use cases. Restricts to a trusted
 * domain whitelist (override with includeDomains) and applies a 30-day window
 * by default (override with startPublishedDate).
 */
export async function exaNewsSearch({
  query,
  numResults = 10,
  includeDomains,
  startPublishedDate,
  endPublishedDate,
  contents,
  username = null,
  exaKey = null,
}) {
  if (!query) throw new Error('exaNewsSearch: query required');
  const start = startPublishedDate
    || new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  return exaSearch({
    query,
    type: 'auto',
    numResults,
    includeDomains: includeDomains || DEFAULT_NEWS_DOMAINS,
    startPublishedDate: start,
    endPublishedDate,
    contents: contents || { highlights: { maxCharacters: 4000 } },
    username,
    exaKey,
  });
}

/**
 * Exa Contents — clean markdown + highlights + summaries from one or more URLs.
 *
 * @param {object} opts
 * @param {string[]} opts.urls
 * @param {object}  [opts.text]        — true | { maxCharacters, includeHtmlTags, verbosity, includeSections, excludeSections }
 * @param {object}  [opts.highlights]  — true | { query, maxCharacters }
 * @param {object}  [opts.summary]     — true | { query, maxTokens, schema }
 * @param {number}  [opts.subpages]    — 0-100, crawl N subpages per URL
 * @param {string[]} [opts.subpageTarget]
 * @param {number}  [opts.maxAgeHours] — 0 = always livecrawl, -1 = cache only
 * @param {string}  [opts.livecrawl]   — 'never' | 'always' | 'fallback' | 'auto' | 'preferred'
 * @param {string}  [opts.username]
 * @returns {Promise<{ results }>}
 */
export async function exaContents({
  urls,
  text,
  highlights,
  summary,
  subpages,
  subpageTarget,
  maxAgeHours,
  livecrawl,
  username = null,
  exaKey = null,
}) {
  if (!Array.isArray(urls) || urls.length === 0) throw new Error('exaContents: urls required');
  const opts = {};
  if (text !== undefined)          opts.text          = text;
  if (highlights !== undefined)    opts.highlights    = highlights;
  if (summary !== undefined)       opts.summary       = summary;
  if (subpages !== undefined)      opts.subpages      = subpages;
  if (subpageTarget !== undefined) opts.subpageTarget = subpageTarget;
  if (maxAgeHours !== undefined)   opts.maxAgeHours   = maxAgeHours;
  if (livecrawl !== undefined)     opts.livecrawl     = livecrawl;

  const res = await client(exaKey).getContents(urls, opts);
  logExaCost('contents', username, { url_count: urls.length, search_count: urls.length });
  return res;
}

/**
 * Exa findSimilar — given a URL, find semantically similar pages.
 */
export async function exaFindSimilar({ url, contents, numResults = 10, excludeSourceDomain = true, username = null, exaKey = null }) {
  if (!url) throw new Error('exaFindSimilar: url required');
  const opts = { numResults, excludeSourceDomain };
  if (contents) opts.contents = contents;
  const res = await client(exaKey).findSimilar(url, opts);
  logExaCost('find_similar', username, { url });
  return res;
}

/**
 * Exa answer — RAG Q&A with citations.
 */
export async function exaAnswer({ query, username = null, exaKey = null }) {
  if (!query) throw new Error('exaAnswer: query required');
  const res = await client(exaKey).answer(query);
  logExaCost('answer', username, { query });
  return res;
}

// ── MONITORS ────────────────────────────────────────────────────────────────

/**
 * Create a scheduled Exa Monitor.
 *
 * IMPORTANT: the returned `webhookSecret` is only available at creation time.
 * Callers must persist it immediately (e.g. to the `exa_monitors` table)
 * because the webhook signature verification relies on it.
 */
export async function createMonitor({
  name,
  search,             // { query, numResults, contents? }
  trigger,            // { type: 'interval', period: '1h'|'6h'|'1d'|'7d' } or null for manual-only
  outputSchema,
  metadata,
  webhook,            // { url, events? }
  username = null,
}) {
  if (!search?.query) throw new Error('createMonitor: search.query required');
  if (!webhook?.url) throw new Error('createMonitor: webhook.url required');
  const payload = { search, webhook };
  if (name)         payload.name         = name;
  if (trigger)      payload.trigger      = trigger;
  if (outputSchema) payload.outputSchema = outputSchema;
  if (metadata)     payload.metadata     = metadata;
  const m = await client().monitors.create(payload);
  logExaCost('monitor_create', username, { monitor_id: m.id });
  return m;
}

export async function listMonitors({ status, cursor, limit = 50 } = {}) {
  const params = { limit };
  if (status) params.status = status;
  if (cursor) params.cursor = cursor;
  return client().monitors.list(params);
}

export async function getMonitor(id) {
  return client().monitors.get(id);
}

export async function updateMonitor(id, params) {
  return client().monitors.update(id, params);
}

export async function deleteMonitor(id) {
  return client().monitors.delete(id);
}

export async function triggerMonitor(id, { username = null } = {}) {
  const res = await client().monitors.trigger(id);
  logExaCost('monitor_trigger', username, { monitor_id: id });
  return res;
}

export async function listMonitorRuns(id, { cursor, limit = 50 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  return client().monitors.runs.list(id, params);
}

export async function getMonitorRun(monitorId, runId) {
  return client().monitors.runs.get(monitorId, runId);
}

/**
 * Verify an Exa monitor webhook signature.
 *
 * @param {string|Buffer} rawBody — the exact HTTP request body as received
 * @param {string} header         — value of the Exa-Signature header
 * @param {string} secret         — the webhookSecret stored at monitor creation
 * @returns {boolean}
 */
export function verifyMonitorWebhook(rawBody, header, secret) {
  if (!rawBody || !header || !secret) return false;
  const parts = Object.fromEntries(String(header).split(',').map(p => p.split('=', 2)));
  const timestamp = parts.t;
  const received = parts.v1 || '';
  if (!timestamp || !received) return false;
  const bodyString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  const signedPayload = `${timestamp}.${bodyString}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// ── WEBSETS ─────────────────────────────────────────────────────────────────

/**
 * Create a Webset — asynchronous curated dataset with enrichments.
 */
export async function createWebset({ search, metadata, username = null }) {
  if (!search?.query) throw new Error('createWebset: search.query required');
  const payload = { search };
  if (metadata) payload.metadata = metadata;
  const ws = await client().websets.create(payload);
  logExaCost('webset_create', username, { webset_id: ws.id });
  return ws;
}

export async function getWebset(id) {
  return client().websets.get(id);
}

export async function listWebsetItems(id, { cursor, limit = 50 } = {}) {
  const params = { limit };
  if (cursor) params.cursor = cursor;
  return client().websets.items.list(id, params);
}

export async function cancelWebset(id) {
  return client().websets.cancel(id);
}

export default {
  exaSearch,
  exaNewsSearch,
  exaContents,
  exaFindSimilar,
  exaAnswer,
  createMonitor,
  listMonitors,
  getMonitor,
  updateMonitor,
  deleteMonitor,
  triggerMonitor,
  listMonitorRuns,
  getMonitorRun,
  verifyMonitorWebhook,
  createWebset,
  getWebset,
  listWebsetItems,
  cancelWebset,
  DEFAULT_NEWS_DOMAINS,
};
