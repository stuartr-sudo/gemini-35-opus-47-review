/**
 * Workspace run endpoints.
 *
 *   POST /api/workspace/runs         — create a run, kick off background processing
 *   GET  /api/workspace/runs/:id     — fetch run + outputs
 *   POST /api/workspace/runs/:id/outputs/:outputId/approve  — mark an output approved
 *   POST /api/workspace/runs/:id/outputs/:outputId/unapprove
 */

import { createClient } from '@supabase/supabase-js';
import { runWorkspaceRun } from '../lib/workspaceRunner.js';

function parseParts(url) {
  // /api/workspace/runs/:id            → [..., 'workspace', 'runs', ':id']
  // /api/workspace/runs/:id/outputs/:outputId/approve
  return url.split('?')[0].split('/').filter(Boolean);
}

export default async function handler(req, res) {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const userId = req.user?.id;
  const username = req.user?.email;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const parts = parseParts(req.url);
  // parts: ['api','workspace','runs', (id?), ...]
  const runId = parts[3] || null;
  const outputOp = parts[4]; // 'outputs'
  const outputId = parts[5];
  const action = parts[6]; // 'approve' | 'unapprove'

  try {
    // ── POST /api/workspace/runs — create a run ────────────────────────
    if (req.method === 'POST' && !runId) {
      const { brand_kit_id, items } = req.body || {};
      if (!brand_kit_id) return res.status(400).json({ error: 'brand_kit_id required' });
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'items array required (non-empty)' });
      }
      // Round-8 Agent 4 #4: shape-validate each item. The runner reads
      // item.title (or topic_title), item.hook / hook_concept,
      // story_context, payoff, source / source_type, source_url / url. A
      // missing/empty title bricks the Distiller (it keys on topic.title)
      // and downstream tracking. Fail loud at submit time so the user
      // sees the bad row instead of waiting for a half-completed run.
      if (items.length > 50) {
        return res.status(400).json({ error: `items array too large (${items.length}); maximum 50 per run` });
      }
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it || typeof it !== 'object' || Array.isArray(it)) {
          return res.status(400).json({ error: `items[${i}] must be an object` });
        }
        if (typeof it.title !== 'string' || !it.title.trim()) {
          return res.status(400).json({ error: `items[${i}].title required (non-empty string)` });
        }
        if (it.title.length > 500) {
          return res.status(400).json({ error: `items[${i}].title exceeds 500 chars` });
        }
        if (it.source != null && !['trending', 'paa', 'manual', 'evergreen'].includes(it.source)) {
          return res.status(400).json({ error: `items[${i}].source must be one of: trending, paa, manual, evergreen (got "${it.source}")` });
        }
        const url = it.source_url || it.url;
        if (url != null && (typeof url !== 'string' || url.length > 2048)) {
          return res.status(400).json({ error: `items[${i}].source_url must be a string ≤ 2048 chars` });
        }
        // Round-9 Schema HIGH: hook_concept / story_context / payoff flow
        // verbatim into the Distiller user message (briefDistiller.js).
        // A non-string (object from a buggy frontend, etc.) gets
        // JSON-stringified into the prompt and the Distiller emits a
        // malformed handoff. Guard each field as optional-string.
        for (const field of ['hook', 'hook_concept', 'story_context', 'payoff']) {
          if (it[field] != null && typeof it[field] !== 'string') {
            return res.status(400).json({ error: `items[${i}].${field} must be a string when provided` });
          }
          if (typeof it[field] === 'string' && it[field].length > 2000) {
            return res.status(400).json({ error: `items[${i}].${field} exceeds 2000 chars` });
          }
        }
      }

      // Round-5 audit (Agent 4 #1): IDOR — confirm the user OWNS this
      // brand_kit before resolving the profile. Previously we accepted
      // any brand_kit_id and looked up the profile keyed only by it,
      // letting a user submit another user's kit_id and produce content
      // against their brand. Service-role bypass (used downstream) means
      // RLS doesn't catch it. Hard ownership check here.
      const { data: ownedKit, error: kitErr } = await supabase
        .from('brand_kit')
        .select('id')
        .eq('id', brand_kit_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (kitErr) throw new Error(kitErr.message);
      if (!ownedKit) return res.status(404).json({ error: 'Brand kit not found or not accessible' });

      // Resolve brand_profile + output config — scope by user_id AND
      // is_active = true so a soft-deleted profile doesn't accidentally
      // route a run.
      const { data: profile, error: profErr } = await supabase
        .from('brand_profiles')
        .select('id, design_language_id, output_formats, format_platforms')
        .eq('brand_kit_id', brand_kit_id)
        .eq('user_id', userId)
        .eq('is_active', true)
        .maybeSingle();
      if (profErr) throw new Error(profErr.message);
      if (!profile) return res.status(400).json({ error: 'Brand has no active profile — configure Output tab first' });
      if (!profile.design_language_id) return res.status(400).json({ error: 'Brand is missing design_language_id' });
      if (!(profile.output_formats || []).length) return res.status(400).json({ error: 'Brand has no output_formats configured' });

      const { data: run, error: insErr } = await supabase.from('workspace_runs').insert({
        user_id: userId,
        brand_kit_id,
        brand_profile_id: profile.id,
        design_language_id: profile.design_language_id,
        items,
        status: 'queued',
        progress: { total: items.length, done: 0 },
      }).select().single();
      if (insErr) throw new Error(insErr.message);

      // Fire-and-forget. The runner updates rows as it goes; the client polls.
      setImmediate(() => {
        runWorkspaceRun({ runId: run.id, userId, username })
          .catch(err => console.error('[workspace/runs] runner crash:', err));
      });

      return res.json({ run_id: run.id, status: run.status, total: items.length });
    }

    // ── GET /api/workspace/runs/:id — fetch run + outputs + brand ─────
    if (req.method === 'GET' && runId && !outputOp) {
      const { data: run, error: runErr } = await supabase
        .from('workspace_runs').select('*').eq('id', runId).eq('user_id', userId).maybeSingle();
      if (runErr) throw new Error(runErr.message);
      if (!run) return res.status(404).json({ error: 'Run not found' });

      const [{ data: outputs, error: outErr }, { data: brand }] = await Promise.all([
        supabase.from('workspace_run_outputs').select('*').eq('run_id', runId)
          .order('item_index', { ascending: true })
          .order('format', { ascending: true })
          .order('platform', { ascending: true }),
        supabase.from('brand_kit').select('id, brand_name, brand_username, logo_url, colors')
          .eq('id', run.brand_kit_id).eq('user_id', userId).maybeSingle(),
      ]);
      if (outErr) throw new Error(outErr.message);

      // Per-status counts — cheap to compute here so the client doesn't.
      const counts = { pending: 0, generating: 0, ready: 0, approved: 0, failed: 0 };
      for (const o of outputs || []) {
        if (counts[o.status] !== undefined) counts[o.status]++;
      }

      return res.json({ run, outputs: outputs || [], brand: brand || null, counts });
    }

    // ── POST approve / unapprove ────────────────────────────────────────
    if (req.method === 'POST' && runId && outputOp === 'outputs' && outputId) {
      if (action !== 'approve' && action !== 'unapprove') {
        return res.status(400).json({ error: 'action must be approve or unapprove' });
      }
      // Round-8 Agent 4 #3: gate the transition on current status.
      // Previously approve flipped ANY status (failed / needs_review /
      // generating / pending) directly to 'approved' — laundering bad
      // outputs into the campaign feed. Same for unapprove → 'ready',
      // which could overwrite an active 'needs_review' or 'failed'
      // state. Now: approve requires status='ready'; unapprove requires
      // status='approved'.
      const { data: existing, error: exErr } = await supabase
        .from('workspace_run_outputs')
        .select('status')
        .eq('id', outputId)
        .eq('user_id', userId)
        .maybeSingle();
      if (exErr) throw new Error(exErr.message);
      if (!existing) return res.status(404).json({ error: 'Output not found' });
      if (action === 'approve' && existing.status !== 'ready') {
        return res.status(409).json({ error: `Cannot approve output in status "${existing.status}" — must be "ready"` });
      }
      if (action === 'unapprove' && existing.status !== 'approved') {
        return res.status(409).json({ error: `Cannot unapprove output in status "${existing.status}" — must be "approved"` });
      }
      const patch = action === 'approve'
        ? { status: 'approved', approved_at: new Date().toISOString(), updated_at: new Date().toISOString() }
        : { status: 'ready', approved_at: null, updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from('workspace_run_outputs')
        .update(patch)
        .eq('id', outputId)
        .eq('user_id', userId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return res.json({ output: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('[workspace/runs]', err);
    return res.status(500).json({ error: err.message });
  }
}
