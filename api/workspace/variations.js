/**
 * Workspace variation endpoints — the operator approval surface for
 * style_variations rows produced by contentPack.
 *
 *   GET    /api/workspace/runs/:runId/variations
 *     → { run, scripts: [...], variations: [...], slots: [...] }
 *     Returns all style_variations rows for the run, grouped via the
 *     script_usage join table (run_id → script_id → variations).
 *
 *   PATCH  /api/workspace/variations/:id
 *     body: { action: 'keep' | 'edit', edited_content?: object }
 *     → { variation }
 *     KEEP   = status='keep',   approved_at=now()
 *     EDIT   = status='edited', edited_content=<body.edited_content>
 *
 *   DELETE /api/workspace/variations/:id
 *     → { deleted: true }
 *     Hard delete (no soft-delete; "we don't save trash").
 *
 *   POST   /api/workspace/runs/:runId/compose
 *     body: { slot_key, max_compositions? }
 *     → { written_count, skipped_count_due_to_cap }
 *     Triggers compose.js for ONE slot. Only fires if every beat in
 *     that slot has at least one keep/edited variation.
 *
 * All endpoints are user-scoped via brand_profile ownership chain:
 *   variation → script_id → multi_pass_scripts.user_id == auth user
 */

import { createClient } from '@supabase/supabase-js';
import { composeApproved } from '../lib/contentPack/compose.js';
import { buildOutputConfig } from '../lib/contentProducer/outputConfig.js';
import { getUserKeys } from '../lib/getUserKeys.js';

function parseParts(url) {
  return url.split('?')[0].split('/').filter(Boolean);
}

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const userId = req.user?.id;
  const username = req.user?.email;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const parts = parseParts(req.url);
  // /api/workspace/runs/:runId/variations
  // /api/workspace/variations/:id
  // /api/workspace/runs/:runId/compose

  try {
    // ── GET /api/workspace/runs/:runId/variations ─────────────────────
    if (req.method === 'GET' && parts[1] === 'workspace' && parts[2] === 'runs' && parts[4] === 'variations') {
      const runId = parts[3];

      // Verify run ownership.
      const { data: run, error: rErr } = await supabase
        .from('workspace_runs')
        .select('id, user_id, brand_kit_id, brand_profile_id, design_language_id, items, status')
        .eq('id', runId).eq('user_id', userId).maybeSingle();
      if (rErr) throw new Error(rErr.message);
      if (!run) return res.status(404).json({ error: 'Run not found' });

      // Find scripts associated with this run via script_usage. A single
      // run may use multiple scripts (one per topic + slot, or shared via
      // reuse mode).
      const { data: usageRows, error: uErr } = await supabase
        .from('script_usage')
        .select('script_id, format, platform, slot_key, used_at')
        .eq('run_id', runId);
      if (uErr) throw new Error(uErr.message);
      const scriptIds = [...new Set((usageRows || []).map((u) => u.script_id))];

      if (scriptIds.length === 0) {
        return res.json({ run, scripts: [], variations: [], slots: [] });
      }

      // Pull scripts (summary fields).
      const { data: scripts, error: sErr } = await supabase
        .from('multi_pass_scripts')
        .select('id, topic_title, topic_payload, virality_thesis, created_at')
        .in('id', scriptIds);
      if (sErr) throw new Error(sErr.message);

      // Pull all variations for these scripts.
      const { data: variations, error: vErr } = await supabase
        .from('style_variations')
        .select('id, script_id, style_language, format, platform, slot_key, beat_key, variation_index, content, edited_content, status, created_at, approved_at')
        .in('script_id', scriptIds)
        .order('slot_key').order('beat_key').order('variation_index');
      if (vErr) throw new Error(vErr.message);

      // Distinct slots present (drives the UI's slot cards).
      const slotKeys = [...new Set((variations || []).map((v) => v.slot_key))];
      const slots = slotKeys.map((sk) => {
        const sample = variations.find((v) => v.slot_key === sk);
        return {
          slot_key: sk,
          format: sample?.format,
          platform: sample?.platform,
          style_language: sample?.style_language,
          script_id: sample?.script_id,
          // Beat coverage: which beats have keep/edited rows?
          beats: [...new Set(variations.filter((v) => v.slot_key === sk).map((v) => v.beat_key))]
            .map((bk) => {
              const beatRows = variations.filter((v) => v.slot_key === sk && v.beat_key === bk);
              return {
                beat_key: bk,
                total: beatRows.length,
                approved: beatRows.filter((v) => ['keep', 'edited'].includes(v.status)).length,
                pending: beatRows.filter((v) => v.status === 'pending').length,
              };
            }),
        };
      });

      return res.json({ run, scripts: scripts || [], variations: variations || [], slots });
    }

    // ── PATCH /api/workspace/variations/:id ────────────────────────────
    if (req.method === 'PATCH' && parts[1] === 'workspace' && parts[2] === 'variations' && parts[3]) {
      const variationId = parts[3];
      const { action, edited_content } = req.body || {};
      if (!['keep', 'edit'].includes(action)) {
        return res.status(400).json({ error: 'action must be "keep" or "edit"' });
      }
      if (action === 'edit' && (typeof edited_content !== 'object' || !edited_content)) {
        return res.status(400).json({ error: 'edit action requires edited_content object' });
      }

      // Ownership check via parent script.
      const { data: existing, error: exErr } = await supabase
        .from('style_variations')
        .select('id, script_id, multi_pass_scripts:script_id(user_id)')
        .eq('id', variationId)
        .maybeSingle();
      if (exErr) throw new Error(exErr.message);
      if (!existing || existing.multi_pass_scripts?.user_id !== userId) {
        return res.status(404).json({ error: 'Variation not found' });
      }

      const patch = action === 'keep'
        ? { status: 'keep', approved_at: new Date().toISOString() }
        : { status: 'edited', edited_content };

      const { data, error } = await supabase
        .from('style_variations')
        .update(patch)
        .eq('id', variationId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return res.json({ variation: data });
    }

    // ── DELETE /api/workspace/variations/:id ───────────────────────────
    if (req.method === 'DELETE' && parts[1] === 'workspace' && parts[2] === 'variations' && parts[3]) {
      const variationId = parts[3];
      const { data: existing, error: exErr } = await supabase
        .from('style_variations')
        .select('id, multi_pass_scripts:script_id(user_id)')
        .eq('id', variationId)
        .maybeSingle();
      if (exErr) throw new Error(exErr.message);
      if (!existing || existing.multi_pass_scripts?.user_id !== userId) {
        return res.status(404).json({ error: 'Variation not found' });
      }
      const { error } = await supabase.from('style_variations').delete().eq('id', variationId);
      if (error) throw new Error(error.message);
      return res.json({ deleted: true });
    }

    // ── POST /api/workspace/runs/:runId/compose ───────────────────────
    if (req.method === 'POST' && parts[1] === 'workspace' && parts[2] === 'runs' && parts[4] === 'compose') {
      const runId = parts[3];
      const { slot_key, max_compositions = 16 } = req.body || {};
      if (!slot_key) return res.status(400).json({ error: 'slot_key required' });

      // Verify run ownership + load full context for renderer.
      const { data: run, error: rErr } = await supabase
        .from('workspace_runs')
        .select('id, user_id, brand_kit_id, brand_profile_id, design_language_id, items')
        .eq('id', runId).eq('user_id', userId).maybeSingle();
      if (rErr) throw new Error(rErr.message);
      if (!run) return res.status(404).json({ error: 'Run not found' });

      // Locate the script_id for this slot via script_usage.
      const { data: usageRow, error: uErr } = await supabase
        .from('script_usage')
        .select('script_id, format, platform, slot_key')
        .eq('run_id', runId)
        .eq('slot_key', slot_key)
        .maybeSingle();
      if (uErr) throw new Error(uErr.message);
      if (!usageRow) return res.status(404).json({ error: `No script_usage for slot_key="${slot_key}" in run ${runId}` });

      // Load brand context for renderEmission.
      const [{ data: brandKit }, { data: brandProfile }] = await Promise.all([
        supabase.from('brand_kit').select('*').eq('id', run.brand_kit_id).single(),
        supabase.from('brand_profiles').select('*').eq('id', run.brand_profile_id).single(),
      ]);

      // Locate the slot's full placement record. The runner already wrote a
      // workspace_run_outputs placeholder row with placement_id at submit
      // time — but the renderer also wants the dimensions/char_limits, so
      // we rebuild outputConfig from brandKit + brandProfile and pull the
      // matching slot. (No brandHandoff needed; outputConfig reads palette
      // / brand_rules / placements from brand_kit + brand_profile alone.)
      const itemIndex = 0;
      const item = run.items?.[itemIndex] || {};
      const topic = item || {};

      let outputConfigSlot = null;
      try {
        const oc = buildOutputConfig({ brandKit, brandProfile, topic, brandHandoff: null });
        outputConfigSlot = (oc.outputs || []).find((s) => s.slot_key === slot_key) || null;
      } catch (cfgErr) {
        // Fall through to a thin placement; renderEmission will still
        // upsert the workspace_run_outputs row but image-gen may fail.
        console.warn(`[variations/compose] buildOutputConfig failed: ${cfgErr.message}`);
      }
      if (!outputConfigSlot) {
        outputConfigSlot = {
          slot_key, format: usageRow.format, platform: usageRow.platform,
          placement: { id: `${usageRow.platform}_default`, platform: usageRow.platform },
        };
      }

      // Resolve API keys (FAL for image gen).
      const keys = await getUserKeys(username).catch(() => ({}));

      const result = await composeApproved({
        scriptId: usageRow.script_id,
        styleLanguage: run.design_language_id,
        format: usageRow.format,
        platform: usageRow.platform,
        slotKey: usageRow.slot_key,
        placement: outputConfigSlot.placement,
        brandKit,
        brandProfile,
        runId,
        userId,
        itemIndex,
        item,
        keys,
        designLanguageId: run.design_language_id,
        username,
        maxCompositions: max_compositions,
      });

      return res.json(result);
    }

    return res.status(405).json({ error: 'Method/path not supported' });
  } catch (err) {
    console.error('[workspace/variations]', err);
    return res.status(500).json({ error: err.message });
  }
}
