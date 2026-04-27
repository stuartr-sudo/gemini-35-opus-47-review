/**
 * Deep Research Agent — runs before script generation to ground the writer in facts.
 *
 * For factual/educational/news-style topics, this replaces hand-written story_context
 * with structured, sourced research that the writer must reference explicitly.
 *
 * Uses Exa neural search (via EXA_API_KEY) + Claude Sonnet 4.6 for structured
 * extraction. Results cached on the topic text for re-use across sessions.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from '../../costLogger.js';

// ─── STRUCTURED RESEARCH SCHEMA ────────────────────────────────────────────

const ResearchOutput = z.object({
  primary_sources: z.array(z.object({
    title: z.string(),
    url: z.string(),
    summary: z.string().describe('1-2 sentence summary of what this source contributes'),
    key_facts: z.array(z.string()).describe('Specific facts extracted from this source — each must be atomic and cite-able'),
  })).min(2).max(8).describe('Authoritative sources with extracted facts. Prioritise recency and credibility.'),

  contested_facts: z.array(z.object({
    claim: z.string().describe('The contested statement'),
    position_a: z.string().describe('First side of the dispute'),
    position_b: z.string().describe('Second side of the dispute'),
    confidence: z.enum(['low', 'medium', 'high']).describe('How settled is the factual basis'),
  })).describe('Where sources disagree — this is gold for tension in the script. Empty array if nothing is contested.'),

  unresolved_mysteries: z.array(z.string()).describe('Open questions nobody has answered — these become hooks for information gaps.'),

  expert_quotes: z.array(z.object({
    speaker: z.string(),
    role: z.string().describe('Their expertise or position'),
    quote: z.string().describe('Direct quote, verbatim'),
    source: z.string().describe('Where this quote came from'),
  })).describe('Direct quotes from experts. Empty if none found.'),

  numerical_data: z.array(z.object({
    stat: z.string().describe('The specific number or measurement'),
    context: z.string().describe('What the number means and why it matters'),
    source: z.string(),
  })).describe('Hard numbers the writer can deploy for specificity.'),

  sensory_details: z.array(z.string()).describe('Specific sensory/physical details from the research that would make the story come alive (sounds, smells, textures, moments, settings). These are what make content feel REAL.'),

  timeline: z.array(z.object({
    when: z.string(),
    what: z.string(),
  })).describe('Chronology of key events if relevant to the topic. Empty if timeline irrelevant.'),

  surprising_angle: z.string().describe('The ONE most counterintuitive, surprising, or under-reported angle from the research. This is usually where the Climax should land.'),

  synthesis: z.string().describe('2-3 sentence synthesis of what the research collectively reveals. Ends with the strongest hook opportunity.'),
});

// ─── EXA SEARCH ─────────────────────────────────────────────────────────────

async function searchExa(query, exaKey, { numResults = 8, startPublishedDate } = {}) {
  try {
    const body = {
      query,
      numResults,
      type: 'auto',
      useAutoprompt: true,
      contents: {
        text: { maxCharacters: 3000, includeHtmlTags: false },
      },
    };
    if (startPublishedDate) body.startPublishedDate = startPublishedDate;

    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'x-api-key': exaKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      console.error('[deepResearch] Exa search failed:', res.status);
      return [];
    }
    const data = await res.json();
    return data.results || [];
  } catch (e) {
    console.error('[deepResearch] Exa search error:', e.message);
    return [];
  }
}

// ─── DEEP RESEARCH FUNCTION ─────────────────────────────────────────────────

/**
 * Run deep research on a topic. Returns structured evidence for the Writer.
 *
 * @param {object} params
 * @param {string} params.topic - The video topic
 * @param {string} params.niche - Niche key for context-appropriate search
 * @param {string} [params.storyContext] - Optional user-provided context to enrich
 * @param {string} params.userId - For cost logging
 * @param {string} [params.userEmail] - For cost logging
 * @param {boolean} [params.recentOnly] - Only pull sources from last 6 months
 * @returns {Promise<object>} Structured research output, or null if research unavailable
 */
export async function runDeepResearch({ topic, niche, storyContext, userId, userEmail, recentOnly = false }) {
  const exaKey = process.env.EXA_API_KEY;
  if (!exaKey) {
    console.warn('[deepResearch] EXA_API_KEY not set — skipping research');
    return null;
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) {
    console.warn('[deepResearch] ANTHROPIC_API_KEY not set — skipping research');
    return null;
  }

  // Build 3 search queries: the topic itself, a "mystery/surprising" angle, and a "recent news" angle
  const nicheClean = String(niche).replace(/_/g, ' ');
  const queries = [
    topic,  // direct topic search
    `${topic} surprising facts unknown truth`,  // surprising angle
    `${topic} ${nicheClean} recent 2025 2026`,  // recent context
  ];

  const startDate = recentOnly ? new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] : undefined;

  // Run all searches in parallel
  const searchResults = await Promise.all(
    queries.map(q => searchExa(q, exaKey, { numResults: 6, startPublishedDate: startDate }))
  );

  // Flatten + dedupe by URL
  const seen = new Set();
  const allResults = [];
  for (const results of searchResults) {
    for (const r of results) {
      if (!r.url || seen.has(r.url)) continue;
      seen.add(r.url);
      allResults.push(r);
    }
  }

  if (allResults.length === 0) {
    console.log('[deepResearch] No search results — returning null');
    return null;
  }

  // Build a compact research summary for Claude to process
  const researchText = allResults.slice(0, 12).map((r, i) => {
    const text = (r.text || r.snippet || '').slice(0, 2000);
    return `SOURCE ${i + 1}: "${r.title}"\nURL: ${r.url}\nPublished: ${r.publishedDate || 'unknown'}\nContent:\n${text}`;
  }).join('\n\n---\n\n');

  // Extract structured research via Claude Sonnet
  const client = new Anthropic({ apiKey: anthropicKey });

  const systemPrompt = `You are a research analyst. Given raw search results, extract STRUCTURED evidence that will be used to write a short-form video script.

Your job: find REAL facts, REAL quotes, REAL numbers. Never invent anything.

CRITICAL RULES:
- Every fact MUST be traceable to a specific source
- Prefer RECENT and AUTHORITATIVE sources
- If sources disagree, capture BOTH positions as a contested fact (this creates script tension)
- Unresolved mysteries are gold — they become information-gap hooks
- Sensory details (sounds, textures, specific settings) are what make scripts feel REAL
- Numerical data with context >> vague claims
- The surprising_angle is the ONE counterintuitive finding — this usually becomes the Climax

If the research is thin or unreliable, return honest synthesis that says so — don't fabricate confidence.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: systemPrompt,
      tools: [{
        name: 'research_output',
        description: 'Output the structured research findings',
        input_schema: zodToJsonSchema(ResearchOutput),
      }],
      tool_choice: { type: 'tool', name: 'research_output' },
      messages: [{
        role: 'user',
        content: `Extract structured research for a short-form video.

TOPIC: ${topic}
NICHE: ${nicheClean}
${storyContext ? `USER CONTEXT: ${storyContext}\n` : ''}
RAW SEARCH RESULTS (${allResults.length} sources, showing top 12):

${researchText}

Extract the structured research. Remember: every fact traceable, sensory details prioritised, surprising angle identified.`,
      }],
    });

    const toolUse = response.content.find(c => c.type === 'tool_use');
    if (!toolUse?.input) {
      console.error('[deepResearch] Claude did not return structured research');
      return null;
    }

    logCost({
      username: userEmail,
      category: 'anthropic',
      operation: 'deep_research',
      input_tokens: response.usage?.input_tokens || 0,
      output_tokens: response.usage?.output_tokens || 0,
      model: 'claude-sonnet-4-6',
    }).catch(() => {});

    const research = toolUse.input;
    // Also attach the raw source count for audit
    research._source_count = allResults.length;
    research._queried_at = new Date().toISOString();

    return research;
  } catch (err) {
    console.error('[deepResearch] Error:', err.message);
    return null;
  }
}

/**
 * Format research into a compact text block suitable for injection into
 * the Writer's system prompt. This is what actually reaches the LLM.
 */
export function formatResearchForWriter(research) {
  if (!research) return '';

  const parts = [];
  parts.push('═══ DEEP RESEARCH EVIDENCE (use these facts VERBATIM — do not invent details) ═══');

  if (research.synthesis) {
    parts.push(`SYNTHESIS: ${research.synthesis}`);
  }

  if (research.surprising_angle) {
    parts.push(`SURPRISING ANGLE (candidate for Climax): ${research.surprising_angle}`);
  }

  if (research.numerical_data?.length) {
    parts.push(`\nHARD NUMBERS (deploy for specificity):`);
    for (const n of research.numerical_data) {
      parts.push(`- ${n.stat} — ${n.context} [${n.source}]`);
    }
  }

  if (research.sensory_details?.length) {
    parts.push(`\nSENSORY DETAILS (make the script feel real):`);
    for (const d of research.sensory_details) {
      parts.push(`- ${d}`);
    }
  }

  if (research.expert_quotes?.length) {
    parts.push(`\nEXPERT QUOTES (use verbatim if relevant):`);
    for (const q of research.expert_quotes) {
      parts.push(`- "${q.quote}" — ${q.speaker}, ${q.role}`);
    }
  }

  if (research.contested_facts?.length) {
    parts.push(`\nCONTESTED FACTS (great for tension):`);
    for (const c of research.contested_facts) {
      parts.push(`- Claim: ${c.claim}`);
      parts.push(`  Position A: ${c.position_a}`);
      parts.push(`  Position B: ${c.position_b}`);
    }
  }

  if (research.unresolved_mysteries?.length) {
    parts.push(`\nUNRESOLVED MYSTERIES (hook opportunities):`);
    for (const m of research.unresolved_mysteries) {
      parts.push(`- ${m}`);
    }
  }

  if (research.timeline?.length) {
    parts.push(`\nTIMELINE:`);
    for (const t of research.timeline) {
      parts.push(`- ${t.when}: ${t.what}`);
    }
  }

  if (research.primary_sources?.length) {
    parts.push(`\nPRIMARY SOURCES:`);
    for (const s of research.primary_sources.slice(0, 5)) {
      parts.push(`- "${s.title}" — ${s.summary} [${s.url}]`);
    }
  }

  parts.push('\nIMPORTANT: The script MUST use facts, numbers, and details from the research above. Do NOT invent consequences, quotes, or numbers. If you need a detail the research doesn\'t have, acknowledge the gap rather than fabricate.');

  return parts.join('\n');
}
