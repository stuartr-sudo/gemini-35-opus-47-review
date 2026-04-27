/**
 * Exa API helpers — /search, /contents, /findSimilar, /answer.
 *
 * Thin wrappers with consistent error handling + cost logging. Callers must
 * resolve the Exa API key themselves (via resolveExaKey from newsjackScorer.js).
 *
 * Endpoints covered:
 *   - exaSearch      — POST /search  (neural search with optional content extract)
 *   - exaContents    — POST /contents (fetch text + highlights for known URLs)
 *   - exaFindSimilar — POST /findSimilar (expand from one strong anchor URL)
 *   - exaAnswer      — POST /answer  (LLM-synthesised answer with citations)
 *
 * Auth: x-api-key header.
 * Cost logging: each helper tags `category: 'exa'`, model = `exa-${kind}`.
 *
 * Consumed by:
 *   - api/lib/audienceResearchAgentic.js
 */

import { logCost } from './costLogger.js';

const EXA_BASE = 'https://api.exa.ai';

function headers(exaKey) {
  return { 'x-api-key': exaKey, 'Content-Type': 'application/json' };
}

function logExaCost(op, username, metadata = {}) {
  if (!username) return;
  logCost({
    username,
    category: 'exa',
    operation: op,
    model: `exa-${op}`,
    metadata: { ...metadata, search_count: metadata.search_count || 1 },
  }).catch(() => {});
}

/**
 * POST /search — neural search, optionally with content extraction.
 * Returns [{ title, url, text, publishedDate, highlights? }, ...].
 */
export async function exaSearch(exaKey, {
  query,
  numResults = 6,
  includeDomains,
  excludeDomains,
  type = 'neural',
  useAutoprompt = true,
  text = { maxCharacters: 2000 },
  highlights,
  username = null,
}) {
  if (!exaKey) throw new Error('exaSearch: EXA API key required');
  if (!query) throw new Error('exaSearch: query required');

  const body = { query, numResults, useAutoprompt, type, contents: { text } };
  if (highlights) body.contents.highlights = highlights;
  if (includeDomains?.length) body.includeDomains = includeDomains;
  if (excludeDomains?.length) body.excludeDomains = excludeDomains;

  try {
    const res = await fetch(`${EXA_BASE}/search`, {
      method: 'POST',
      headers: headers(exaKey),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[exaSearch] ${res.status} for: ${query.slice(0, 60)}`);
      return [];
    }
    const data = await res.json();
    logExaCost('search', username, { query });
    return (data.results || []).map(r => ({
      title: r.title || '',
      url: r.url || '',
      text: r.text || '',
      publishedDate: r.publishedDate || null,
      highlights: r.highlights || [],
      highlightScores: r.highlightScores || [],
    }));
  } catch (err) {
    console.warn(`[exaSearch] failed: ${err.message}`);
    return [];
  }
}

/**
 * POST /contents — fetch full text (+ optional highlights) for known URLs.
 * Use for deep extraction when you already have strong source URLs.
 * Returns [{ url, text, highlights?, highlightScores? }, ...].
 */
export async function exaContents(exaKey, {
  urls,
  text = { maxCharacters: 5000 },
  highlights,
  livecrawl = 'fallback',
  username = null,
}) {
  if (!exaKey) throw new Error('exaContents: EXA API key required');
  if (!urls?.length) return [];

  const body = { urls, text, livecrawl };
  if (highlights) body.highlights = highlights;

  try {
    const res = await fetch(`${EXA_BASE}/contents`, {
      method: 'POST',
      headers: headers(exaKey),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[exaContents] ${res.status} for ${urls.length} URLs`);
      return [];
    }
    const data = await res.json();
    logExaCost('contents', username, { url_count: urls.length, search_count: urls.length });
    return (data.results || []).map(r => ({
      url: r.url || '',
      title: r.title || '',
      text: r.text || '',
      publishedDate: r.publishedDate || null,
      highlights: r.highlights || [],
      highlightScores: r.highlightScores || [],
    }));
  } catch (err) {
    console.warn(`[exaContents] failed: ${err.message}`);
    return [];
  }
}

/**
 * POST /findSimilar — expand from one anchor URL to semantically-similar pages.
 * Ideal when a specialist has found a single STRONG source and wants more
 * like it (e.g. Yellow Hat found one named-company case study → expand).
 */
export async function exaFindSimilar(exaKey, {
  url,
  numResults = 8,
  includeDomains,
  excludeDomains,
  text = { maxCharacters: 2000 },
  username = null,
}) {
  if (!exaKey) throw new Error('exaFindSimilar: EXA API key required');
  if (!url) throw new Error('exaFindSimilar: url required');

  const body = { url, numResults, contents: { text } };
  if (includeDomains?.length) body.includeDomains = includeDomains;
  if (excludeDomains?.length) body.excludeDomains = excludeDomains;

  try {
    const res = await fetch(`${EXA_BASE}/findSimilar`, {
      method: 'POST',
      headers: headers(exaKey),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[exaFindSimilar] ${res.status} for ${url}`);
      return [];
    }
    const data = await res.json();
    logExaCost('find_similar', username, { anchor_url: url });
    return (data.results || []).map(r => ({
      title: r.title || '',
      url: r.url || '',
      text: r.text || '',
      publishedDate: r.publishedDate || null,
    }));
  } catch (err) {
    console.warn(`[exaFindSimilar] failed: ${err.message}`);
    return [];
  }
}

/**
 * POST /answer — LLM-synthesised answer from a web search, with citations.
 * Used as an independent second-opinion in cross-hat synthesis.
 * Returns { answer, citations: [{ url, title, text? }, ...] }.
 */
export async function exaAnswer(exaKey, {
  query,
  text = false,
  username = null,
}) {
  if (!exaKey) throw new Error('exaAnswer: EXA API key required');
  if (!query) throw new Error('exaAnswer: query required');

  try {
    const res = await fetch(`${EXA_BASE}/answer`, {
      method: 'POST',
      headers: headers(exaKey),
      body: JSON.stringify({ query, text }),
    });
    if (!res.ok) {
      console.warn(`[exaAnswer] ${res.status} for: ${query.slice(0, 60)}`);
      return { answer: '', citations: [] };
    }
    const data = await res.json();
    logExaCost('answer', username, { query });
    return {
      answer: data.answer || '',
      citations: (data.citations || []).map(c => ({
        url: c.url || '',
        title: c.title || '',
        text: c.text || '',
        publishedDate: c.publishedDate || null,
      })),
    };
  } catch (err) {
    console.warn(`[exaAnswer] failed: ${err.message}`);
    return { answer: '', citations: [] };
  }
}

export default { exaSearch, exaContents, exaFindSimilar, exaAnswer };
