/**
 * POST /api/brands/generate-topics
 *
 * Generate topic suggestions for a brand using:
 *   - Brand profile (domain, expertise, target viewer, pain points)
 *   - Selected content angle (emotional driver, lens, hook patterns)
 *   - Stored audience research (DeBono Six Hats × Schwartz 5 Stages with verbatim evidence)
 *   - Recent industry news (Exa neural search)
 *   - Outlier viral video patterns (Exa)
 *
 * Generation: Claude Opus 4.7 with tool_use + Zod-validated structured output.
 *
 * Body: {
 *   brand_profile_id: string,
 *   content_angle_id?: string,
 *   count?: number,            // default: 10
 *   include_news?: boolean,    // default: true
 *   hat_key?: string,          // override DeBono hat (else auto-selects from emotional driver)
 *   awareness_key?: string,    // override Schwartz stage (else uses brand's primary_stage)
 * }
 */

import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { selectNextAngle, EMOTIONAL_DRIVERS } from '../lib/brandMode.js';
import { extractAudienceFraming } from '../lib/audienceResearchEngine.js';
import { buildAudienceFramingSection } from '../lib/fichteanWriter/core/deBonoSchwartz.js';
import { logCost } from '../lib/costLogger.js';
import { googleNews, googleRelatedQuestions } from '../lib/serpResearch.js';

function hashTitle(title) {
  return crypto.createHash('sha256').update(String(title || '').trim().toLowerCase()).digest('hex');
}

const TopicSchema = z.object({
  topics: z.array(z.object({
    title: z.string().describe('Curiosity-driven title, under 60 characters'),
    hook_concept: z.string().describe('The opening paradox/contradiction/surprise in 1-2 sentences'),
    payoff: z.string().describe('What the viewer learns or feels by the end, 1 sentence'),
    emotional_endpoint: z.string().describe('What the viewer should think/feel after watching'),
    story_context: z.string().describe('2-3 sentences of factual background to seed the production engine'),
    is_evergreen: z.boolean().describe('True if not dependent on current events'),
    grounded_in: z.string().nullable().optional().describe('If grounded in a specific verbatim quote, scar, statistic, or aspiration from audience research, name it briefly. Otherwise null.'),
    outlier_inspiration: z.string().nullable().optional().describe('If inspired by an outlier video pattern, briefly note the pattern. Otherwise null.'),
    // Round-4 audit (Audit 2 #11): source_url propagates through to the
    // Writer's prompt as "Source URL (context only — do not cite as fact
    // source)". Was previously hardcoded null in brand_topics_seen
    // persistence, so the Writer's instruction operated on null and the
    // hint was dead code. Now optional + flowed through end-to-end.
    source_url: z.string().nullable().optional().describe('If the topic was suggested by a specific outlier video, news article, forum thread, or court case, the source URL. Otherwise null.'),
  })),
});

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const {
      brand_profile_id,
      content_angle_id,
      count = 10,
      include_news = true,
      hat_key = null,
      awareness_key = null,
    } = req.body;
    if (!brand_profile_id) return res.status(400).json({ error: 'brand_profile_id required' });

    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { data: brand, error: brandErr } = await supabase.from('brand_profiles')
      .select('*')
      .eq('id', brand_profile_id)
      .eq('user_id', userId)
      .single();
    if (brandErr) {
      console.error('[brands/generate-topics] brand lookup failed:', brandErr.message);
      return res.status(404).json({ error: `Brand lookup: ${brandErr.message}` });
    }
    if (!brand) return res.status(404).json({ error: 'Brand profile not found' });

    // ── Resolve content angle ──────────────────────────────────────────────
    let selectedAngle;
    if (content_angle_id) {
      selectedAngle = (brand.content_angles || []).find(a => a.id === content_angle_id);
    } else {
      const { data: recentTopics } = await supabase.from('brand_topics')
        .select('content_angle_id')
        .eq('brand_profile_id', brand_profile_id)
        .in('status', ['generating', 'published'])
        .order('created_at', { ascending: false })
        .limit(20);
      selectedAngle = selectNextAngle(brand, recentTopics || []);
    }
    if (!selectedAngle) return res.status(400).json({ error: 'No content angles defined for this brand' });

    const driver = EMOTIONAL_DRIVERS[selectedAngle.emotional_driver];

    // ── Load previously-shown topics for this brand so Claude doesn't repeat ──
    // Without this, identical brand profile + angle + audience research yields
    // identical Claude output every call — which is exactly the "no fresh
    // topics" complaint we hit with this endpoint.
    const { data: seenRows } = await supabase
      .from('brand_topics_seen')
      .select('topic_title_hash, title')
      .eq('brand_profile_id', brand_profile_id)
      .order('seen_at', { ascending: false })
      .limit(150);
    const seenHashes = new Set((seenRows || []).map(r => r.topic_title_hash));
    const seenTitles = (seenRows || []).map(r => r.title);
    const seenTitlesBlock = seenTitles.length > 0
      ? `\n\nAVOID these already-shown titles (no dupes, no near-paraphrases):\n${seenTitles.slice(0, 60).map(t => `- ${t}`).join('\n')}`
      : '';

    // ── Audience framing (DeBono × Schwartz) ──────────────────────────────
    let audienceFramingSection = '';
    let framingMeta = null;
    if (brand.audience_research) {
      const framing = extractAudienceFraming({
        audienceResearch: brand.audience_research,
        hatKey: hat_key,
        awarenessKey: awareness_key,
        emotionalDriver: selectedAngle.emotional_driver,
        brandDomain: brand.brand_domain,
      });
      if (framing) {
        audienceFramingSection = buildAudienceFramingSection(framing);
        framingMeta = {
          hat: framing.hatKey,
          awareness: framing.awarenessKey,
          evidence_count: framing.hatEvidence?.raw_evidence?.length || 0,
          insight_count: framing.hatEvidence?.insights?.length || 0,
        };
      }
    }

    // Round-4 audit (Audit 2 #15): per-user API keys via getUserKeys —
    // honours user_api_keys table + owner-email + SHARED_KEY_EMAILS env.
    // Falls back to env when the user has no key configured.
    const { getUserKeys } = await import('../lib/getUserKeys.js');
    const userKeys = await getUserKeys(userId, req.user?.email);
    const anthropicKey = userKeys?.anthropicKey || process.env.ANTHROPIC_API_KEY;
    if (!anthropicKey) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });

    // ── News + outlier search (optional) ──────────────────────────────────
    // Use a 7-day published-date filter so news genuinely changes between
    // calls instead of returning the same stale top-5 every time. The
    // hardcoded year string ("latest news 2026") was a ranking bug — Exa
    // returns substantially the same results with or without it.
    // Same per-user-key resolution for Exa as for Anthropic above.
    const exaKey = userKeys?.exaKey || process.env.EXA_API_KEY;
    let newsContext = '';
    let outlierContext = '';
    const now = new Date();
    const last7d = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
    if (include_news && exaKey) {
      try {
        // Rotate search angles so each call explores different territory.
        // Rotation seed grows with the seen-pool so the angle changes every
        // successive call for a given brand. Six complementary angles.
        const expertiseParts = (brand.brand_expertise || '').split(',').map(s => s.trim()).filter(Boolean);
        const e0 = expertiseParts[0] || brand.brand_domain;
        const e1 = expertiseParts[1] || e0;
        const viewer = (brand.target_viewer || '').split(',')[0].trim() || 'customers';
        const nicheHuman = (brand.primary_niche || '').replace(/_/g, ' ').trim();
        const yearNow = new Date().getFullYear();
        const QUERY_TEMPLATES = [
          `${brand.brand_domain} news controversy ${yearNow}`,
          `${brand.brand_domain} why ${viewer} ${nicheHuman} struggle`,
          `${e0} mistakes myths hidden cost`,
          `${brand.brand_domain} industry research report data ${yearNow}`,
          `${nicheHuman} ${viewer} case study failure`,
          `${e1} ${brand.brand_domain} trends`,
        ];
        const rotationSeed = (seenRows?.length || 0) + (hat_key ? 1 : 0) + (awareness_key ? 2 : 0);
        const searchQuery = QUERY_TEMPLATES[rotationSeed % QUERY_TEMPLATES.length];
        console.log(`[generate-topics] Exa query (rotation ${rotationSeed % QUERY_TEMPLATES.length}): "${searchQuery}"`);
        const exaRes = await fetch('https://api.exa.ai/search', {
          method: 'POST',
          headers: { 'x-api-key': exaKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: searchQuery,
            numResults: 8,
            useAutoprompt: true,
            type: 'neural',
            startPublishedDate: last7d,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (exaRes.ok) {
          const exaData = await exaRes.json();
          const headlines = (exaData.results || []).map(r => `- ${r.title} (${r.url})`).join('\n');
          if (headlines) newsContext = `\n\nRECENT INDUSTRY NEWS (last 7 days):\n${headlines}`;
        }
      } catch (_) { /* news search is optional */ }

      try {
        const outlierQuery = `site:youtube.com ${(brand.primary_niche || '').replace(/_/g, ' ')} viral video 2025 2026 most viewed`;
        const outlierRes = await fetch('https://api.exa.ai/search', {
          method: 'POST',
          headers: { 'x-api-key': exaKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: outlierQuery, numResults: 5, type: 'auto', useAutoprompt: true }),
          signal: AbortSignal.timeout(10000),
        });
        if (outlierRes.ok) {
          const outlierData = await outlierRes.json();
          if (outlierData.results?.length > 0) {
            outlierContext = '\n\nOUTLIER VIDEOS (study titles for proven topic patterns):\n' +
              outlierData.results.map(r => `- "${r.title}" (${r.url})`).join('\n');
          }
        }
      } catch (e) {
        console.log('[generate-topics] Outlier search failed (non-fatal):', e.message);
      }
    }

    // ── SERP seed (Google News + related questions) ──────────────────────
    // Runs alongside Exa to broaden topic territory with Google's index.
    // Feeds into newsContext + adds a "READER QUESTIONS (Google PAA)" block.
    let serpNewsContext = '';
    let serpPaaContext = '';
    // Round-8 Agent 4 #5: per-user SERP key via getUserKeys (BYOK + owner
    // env fallback for the OWNER_EMAIL account). The previous shape read
    // process.env.SERP_API_KEY directly which (a) bypassed the owner-only
    // fallback gate so any non-owner without a per-user key got the
    // owner's quota silently, and (b) made the gate unreachable for
    // any user who had configured their key in user_api_keys.
    const serpKey = userKeys?.serpKey || null;
    if (include_news && serpKey) {
      const serpUser = req.user?.email || req.user?.id || 'generate-topics';
      const serpQuery = brand.brand_domain || brand.brand_expertise || brand.primary_niche?.replace(/_/g, ' ') || '';
      if (serpQuery) {
        try {
          const news = await googleNews({ query: serpQuery, tbs: 'qdr:w', username: serpUser, serpKey });
          if (news.length) {
            const lines = news.slice(0, 6).map(n => `- ${n.title} — ${n.source} (${n.date})`).join('\n');
            serpNewsContext = `\n\nSERP NEWS (Google, last 7 days):\n${lines}`;
          }
        } catch (e) {
          console.log('[generate-topics] SERP news failed (non-fatal):', e.message);
        }
        try {
          const paa = await googleRelatedQuestions({ query: serpQuery, max: 8, expandDepth: 0, username: serpUser, serpKey });
          if (paa.length) {
            const qs = paa.map((q, i) => `${i + 1}. ${q.question}`).join('\n');
            serpPaaContext = `\n\nREADER QUESTIONS (Google "People Also Ask" for "${serpQuery}"):\n${qs}`;
          }
        } catch (e) {
          console.log('[generate-topics] SERP PAA failed (non-fatal):', e.message);
        }
      }
    }
    // Append SERP signals to the newsContext so the planner sees both.
    if (serpNewsContext) newsContext += serpNewsContext;
    if (serpPaaContext)  newsContext += serpPaaContext;

    // ── Build prompts ─────────────────────────────────────────────────────
    const systemPrompt = `You are a topic strategist for a brand content channel. You generate ${count} short-form video topics that will be developed by the Fichtean Curve production engine.

Today is ${now.toISOString().slice(0, 10)}.

You operate at the intersection of:
- The brand's domain expertise (where they have authority)
- The viewer's lived experience (real pain points, scars, aspirations from audience research)
- A specific content angle (defines the emotional driver and lens)
- The DeBono × Schwartz audience framing (which viewer mindset to target)

EVERY topic must:
- Be a SPECIFIC story, scenario, or insight — not a generic theme
- Be tellable in 60-75 seconds using Fichtean Curve (hook → context → escalation → climax → kicker)
- Feel like editorial journalism or documentary content, never marketing
- Have a clear HOOK (surprising/compelling opening) and clear PAYOFF (the reveal)
- NEVER mention the brand name "${brand.brand_name}" in the topic or its eventual content
- When audience research evidence is available, GROUND topics in real verbatim quotes / scars / statistics. Do not paraphrase real quotes into generic phrasing — the specificity is what stops the scroll.
- Be DIFFERENT from previously-shown topics. Reach for unused corners of the brand's expertise rather than recycling the obvious angles.${seenTitlesBlock}
${audienceFramingSection || '(No audience research available — work from brand profile + content angle.)'}`;

    const userPrompt = `Generate ${count} short-form video topics for this brand.

BRAND DOMAIN: ${brand.brand_domain}
BRAND EXPERTISE: ${brand.brand_expertise}
TARGET VIEWER: ${brand.target_viewer}

VIEWER PAIN POINTS:
${(brand.target_viewer_pain_points || []).map(p => `- ${p}`).join('\n')}

CONTENT ANGLE: ${selectedAngle.name}
EMOTIONAL DRIVER: ${driver?.name || selectedAngle.emotional_driver}
LENS: ${selectedAngle.lens}
DESCRIPTION: ${selectedAngle.description}

HOOK PATTERNS FOR THIS ANGLE:
${(selectedAngle.hook_patterns || []).map(h => `- "${h}"`).join('\n')}
${newsContext}${outlierContext}

DISTRIBUTION:
- At least 3 topics grounded in real, verifiable events or data
- At least 2 topics evergreen (not dependent on current events)
${framingMeta ? `- When you draw a topic from the audience research evidence above, name the specific quote/scar/stat in the "grounded_in" field. This keeps topics anchored to lived experience.` : ''}

Generate ${count} topics now.`;

    // ── Claude Opus 4.7 with tool_use ─────────────────────────────────────
    const client = new Anthropic({ apiKey: anthropicKey });
    const jsonSchema = zodToJsonSchema(TopicSchema, { target: 'openApi3' });
    const toolInputSchema = jsonSchema.definitions?.[Object.keys(jsonSchema.definitions || {})[0]] || jsonSchema;

    const response = await client.messages.create({
      model: 'claude-opus-4-7',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      tools: [{
        name: 'topic_suggestions',
        description: `Output ${count} topic suggestions for this brand.`,
        input_schema: toolInputSchema,
      }],
      tool_choice: { type: 'tool', name: 'topic_suggestions' },
    });

    const toolUseBlock = response.content.find(b => b.type === 'tool_use');
    if (!toolUseBlock) throw new Error('Claude did not return topic_suggestions');
    const result = toolUseBlock.input;

    if (response.usage) {
      logCost({
        username: req.user?.email,
        category: 'anthropic',
        operation: 'brand_topics',
        model: 'claude-opus-4-7',
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
      }).catch(() => {});
    }

    // ── Dedup against seen + persist so future calls have something to avoid ──
    // Filter Claude's output by title hash. Same hash as a previously-shown
    // topic (or another within this same batch) gets dropped on the floor.
    const enriched = (result.topics || []).map(t => ({
      ...t,
      content_angle_id: selectedAngle.id,
      emotional_driver: selectedAngle.emotional_driver,
      preferred_niche: selectedAngle.preferred_niche || brand.primary_niche,
    }));

    const batchHashes = new Set();
    const fresh = [];
    let droppedDupes = 0;
    for (const topic of enriched) {
      const h = hashTitle(topic.title);
      if (seenHashes.has(h) || batchHashes.has(h)) {
        droppedDupes++;
        continue;
      }
      batchHashes.add(h);
      fresh.push({ ...topic, _hash: h });
    }

    // Persist into brand_topics_seen so the NEXT call has fresh dedup signal.
    // topic_type is required by the table CHECK constraint — derive from
    // is_evergreen (no separate trending/fresh distinction in this endpoint).
    const insertRows = fresh.map(t => ({
      brand_profile_id,
      topic_title_hash: t._hash,
      title: t.title,
      topic_type: t.is_evergreen ? 'evergreen' : 'fresh',
      // Round-4 audit (Audit 2 #11): persist source_url end-to-end
      // instead of hardcoding null. Workspace runner reads
      // item.source_url || item.url to populate topic.source_url.
      source_url: t.source_url || null,
      payload: { ...t, _hash: undefined },
    }));
    let persisted = [];
    if (insertRows.length > 0) {
      const { data: ins, error: insErr } = await supabase
        .from('brand_topics_seen')
        .insert(insertRows)
        .select('id, title, topic_type, source_url, payload');
      if (insErr) {
        console.warn('[brands/generate-topics] persist failed (returning unsaved):', insErr.message);
      } else {
        persisted = ins || [];
      }
    }

    // Frontend gets either persisted rows (with id for downstream use) OR
    // fresh-but-unsaved (if persistence failed). Either way the duplicates
    // Claude tried to give us are filtered out.
    const topics = persisted.length > 0
      ? persisted.map(p => ({ id: p.id, ...p.payload, topic_type: p.topic_type }))
      : fresh.map(t => { const { _hash, ...rest } = t; return rest; });

    // Also persist user-facing topics to brand_topics so angle rotation history
    // (selectNextAngle) works and topics survive page refresh. Non-blocking —
    // a persist failure doesn't break the generation response.
    const topicRows = topics.map(t => ({
      user_id: userId,
      brand_profile_id,
      content_angle_id: t.content_angle_id,
      emotional_driver: t.emotional_driver,
      preferred_niche: t.preferred_niche,
      title: t.title,
      hook_concept: t.hook_concept,
      payoff: t.payoff,
      emotional_endpoint: t.emotional_endpoint,
      story_context: t.story_context,
      is_evergreen: t.is_evergreen ?? false,
      status: 'draft',
    }));
    if (topicRows.length > 0) {
      const { error: insertErr } = await supabase
        .from('brand_topics')
        .insert(topicRows);
      if (insertErr) {
        console.warn('[brands/generate-topics] brand_topics persist failed:', insertErr.message);
      }
    }


    return res.json({
      topics,
      angle: { id: selectedAngle.id, name: selectedAngle.name, emotional_driver: selectedAngle.emotional_driver },
      framing: framingMeta,
      _dedup: { dropped: droppedDupes, seen_pool: seenTitles.length },
    });
  } catch (outerErr) {
    console.error('[brands/generate-topics] Error:', outerErr.message, outerErr.stack);
    return res.status(500).json({ error: outerErr.message });
  }
}
