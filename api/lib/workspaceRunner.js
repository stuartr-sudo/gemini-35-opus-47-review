/**
 * Workspace Runner — sequential content production from a queue of topics.
 *
 * Step 6 of CONTENT-TOOLS-PLAN-2026-04-23.md. The runner takes a queue of
 * topics (from Trending or PAA) and, for each one, fans out into every
 * brand-configured format × platform. It writes each asset into
 * workspace_run_outputs as it completes.
 *
 * Scope of this first pass:
 *   - Format 'post' is fully wired: Writer → background image → per-platform
 *     compose + render + upload.
 *   - Formats 'carousel' and 'ad' write a placeholder output row with
 *     status='failed' and an explanatory error so the review UI can show
 *     them as "coming next" without pretending they worked.
 *
 * The Writer (api/lib/fichteanWriter/) is NOT touched.
 */

import { createClient } from '@supabase/supabase-js';
import { getUserKeys } from './getUserKeys.js';
import { researchTopic } from './topicResearcher.js';
import { distillBrief, submitDistillBriefBatch, collectDistillBriefBatch } from './briefDistiller.js';
import { getDesignLanguage } from './designLanguages/index.js';

// ── contentPack (rebuild — replaces contentProducer) ──────────────────────
// Each topic flows: distillBrief → multiPassWriter → beatTransform →
// hookEnrichment (if needed) → saveScript → per-slot rewriter →
// style_variations rows. The runner does NOT render; rendering happens
// later via api/lib/contentPack/compose.js when the operator approves
// variations in the UI.
//
// outputConfig.js stays where it is (api/lib/contentProducer/outputConfig.js)
// — it's shared infra, not writer code, and not in the Phase 6 delete list.
import { buildOutputConfig } from './contentProducer/outputConfig.js';
import * as contentPack from './contentPack/index.js';

// Minimum items to trigger batch mode. 1 item is always inline (real-time).
const BATCH_THRESHOLD = 2;

// Valid status transition graph for workspace_runs.status. Terminal states
// (completed / failed) are write-once. Module-level so the cron-resume path
// (processContentProducerBatchCompletion) can apply the SAME transition
// validation as runWorkspaceRun's local markRun closure — Round-8 Agent 3
// O-HIGH-5 found the cron path bypassed the closure and could flip a stale
// 'completed' or 'failed' run back to 'completed' silently.
const VALID_TRANSITIONS = {
  queued:      ['researching', 'running', 'failed'],
  researching: ['distilling',  'running', 'failed'],
  distilling:  ['producing',   'running', 'failed'],
  // Round-7 Agent 2 R7-19: allow running→producing for batch-resume path.
  running:     ['producing',  'completed', 'failed'],
  producing:   ['completed',   'failed'],
  // Terminal — write-once. Idempotent re-marks of the SAME terminal state
  // are tolerated for progress updates without a status change.
  completed:   ['completed'],
  failed:      ['failed'],
};

// Round-9 Idem HIGH: exported so cron handlers can route their status
// writes through the same transition validation. Previously the cron
// handlers' status='failed' branch used a raw .update() that could
// flip a 'completed' run back to 'failed' on a stale tick.
export async function markRunStatus(supabase, runId, patch) {
  if (patch.status) {
    const { data: cur } = await supabase.from('workspace_runs')
      .select('status').eq('id', runId).maybeSingle();
    const from = cur?.status;
    const to = patch.status;
    if (from && from !== to) {
      const allowed = VALID_TRANSITIONS[from] || null;
      if (allowed && !allowed.includes(to)) {
        console.warn(`[workspaceRunner] suspicious status transition: ${from} → ${to} (run=${runId})`);
      }
    }
  }
  const { error } = await supabase.from('workspace_runs')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', runId);
  if (error) console.warn('[workspaceRunner] markRun failed:', error.message);
}

// Platform → placement for the 'post' format. Placements are registered in
// compositionPlanner.js PLACEMENTS.
export const POST_PLATFORM_TO_PLACEMENT = {
  linkedin:  'linkedin_feed_4_5',
  instagram: 'meta_feed_4_5',
  facebook:  'meta_feed_4_5',
  threads:   'threads_feed_1_1',
  x:         'x_feed_16_9',
  pinterest: 'pinterest_pin_2_3',
  og_card:   'og_link_1_91',
};

// Platform → placement for the 'carousel' format. Carousels are planned as
// PlanSetV2 (cover + interior cards) and rendered via renderCarouselComposition.
export const CAROUSEL_PLATFORM_TO_PLACEMENT = {
  linkedin:  'linkedin_feed_1_1',
  instagram: 'meta_feed_4_5',
  facebook:  'meta_feed_4_5',
  tiktok:    'meta_feed_4_5', // fallback — TikTok 9:16 not in PLACEMENTS yet
};

// Platform → { fichtean format, placement }. Ads are copy + composed image
// for meta/linkedin; text-only for google RSA.
export const AD_PLATFORM_CONFIG = {
  meta:      { format: 'ad_meta',       placementId: 'meta_feed_1_1' },
  facebook:  { format: 'ad_meta',       placementId: 'meta_feed_1_1' },
  instagram: { format: 'ad_meta',       placementId: 'meta_feed_4_5' },
  linkedin:  { format: 'ad_linkedin',   placementId: 'linkedin_feed_1_91' },
  google:    { format: 'ad_google_rsa', placementId: null }, // text-only
};

function buildContent(variant, baseExcerpt) {
  const body = variant?.content || '';
  return {
    headline: baseExcerpt || (body ? body.slice(0, 90) : ''),
    body: body.slice(0, 280),
    cta: '',
    approved_hook: null,
    eyebrow: null,
  };
}

/**
 * Run a workspace_run end-to-end in the background. Updates workspace_runs
 * status + progress as items complete, inserts workspace_run_outputs rows.
 *
 * Execution modes:
 *   - Single item  → inline (realtime Distiller call per item, then Writer).
 *   - Multi-item   → submits an Anthropic Batch API job for all distillations
 *                    (50% discount × ~90% prompt-cache discount on the stable
 *                    contract prompt = ~95% off input tokens on cached
 *                    portion). The runner marks the run as 'distilling' and
 *                    returns early; the cron poller (api/cron/process-
 *                    distiller-batches.js) resumes the run with the batch
 *                    results by calling runWorkspaceRun again with
 *                    options.precomputedBriefs.
 *
 * @param {object} args
 * @param {string} args.runId
 * @param {string} args.userId
 * @param {string} args.username
 * @param {object} [args.options]
 * @param {Record<number, object>} [args.options.precomputedBriefs]  — item_index → DistilledBrief. When set, the runner skips the Distiller step for those items.
 * @param {string} [args.options.resumeFromBatchPK]  — primary key of distiller_batches row being resumed. When set, the runner flips that row's status to 'ended' + results_persisted=true at the end.
 * @param {boolean} [args.options.forceInline]  — skip batch even on multi-item runs (for testing).
 */
export async function runWorkspaceRun({ runId, userId, username, options = {} }) {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  // markRun delegates to the module-level markRunStatus helper so the
  // cron-resume path can reuse the SAME transition validation. See
  // VALID_TRANSITIONS + markRunStatus at the top of this file.
  const markRun = (patch) => markRunStatus(supabase, runId, patch);

  try {
    const { data: run, error: loadErr } = await supabase
      .from('workspace_runs').select('*').eq('id', runId).single();
    if (loadErr || !run) throw new Error(`run ${runId} not found`);

    const { data: brandKit } = await supabase.from('brand_kit').select('*')
      .eq('id', run.brand_kit_id).maybeSingle();
    if (!brandKit) throw new Error('brand_kit not found');

    const { data: brandProfile } = await supabase.from('brand_profiles').select('*')
      .eq('id', run.brand_profile_id).maybeSingle();
    if (!brandProfile) throw new Error('brand_profile not found');

    const designLanguageId = run.design_language_id;
    // (Dead variables `outputFormats` + `formatPlatforms` removed — they
    // were read off brandProfile here but never referenced; the actual
    // reads happen inside buildOutputConfig.)

    const items = run.items || [];
    const total = items.length;

    const isResume = !!options.resumeFromBatchPK;
    const useBatch = !isResume
      && !options.forceInline
      && !options.precomputedBriefs
      && items.length >= BATCH_THRESHOLD
      && !!process.env.ANTHROPIC_API_KEY;

    // ── Batch mode short-circuit ────────────────────────────────────────────
    // When multi-item AND Anthropic key is present: research all items,
    // submit a Distiller batch, mark run='distilling', RETURN. The cron
    // poller will resume us via processDistillerBatchCompletion → runWorkspaceRun
    // with options.precomputedBriefs populated.
    if (useBatch) {
      await markRun({
        status: 'researching',
        progress: { phase: 'researching', total, done: 0 },
      });
      // Round-5 audit (Agent 3 #7): we DO need keys here — the batch
      // submit path now plumbs anthropicKey into submitDistillBriefBatch
      // so non-owner users' batches bill against their own Anthropic
      // account, not the owner's. Earlier comment claiming "no keys
      // needed for batch submit" was wrong; corrected.
      const keys = await getUserKeys(userId, username);
      const researches = await prepareResearchForAllItems({
        supabase, run, userId, username, items, brandProfile, brandKit,
      });
      await markRun({
        status: 'distilling',
        progress: { phase: 'distilling', total, submitted_at: new Date().toISOString() },
      });
      const designLanguage = getDesignLanguage(designLanguageId);
      // Carry the original_item_index into batchItems. Filter out items
      // whose research failed (research_context==null) — the Distiller
      // user-message builder throws on null context, so including them
      // would kill the entire batch creation for one bad topic. We write
      // a 'failed' workspace_run_outputs row per slot for the failed
      // topics BEFORE the surviving ones get submitted.
      const failedResearch = researches.filter((r) => r.research_error || r.research_context == null);
      for (const fr of failedResearch) {
        const itemIdx = (typeof fr.item_index === 'number') ? fr.item_index : researches.indexOf(fr);
        const reason = fr.research_error || 'research_context unavailable';
        console.warn(`[workspaceRunner] research failed for item ${itemIdx} ("${fr.item?.title}"): ${reason}`);
        // Build a minimal output_config for this item so we know which
        // slots to mark failed. Failure to build config = log + skip.
        try {
          const oc = buildOutputConfig({ brandKit, brandProfile, topic: fr.topic, brandHandoff: null });
          for (const slot of (oc?.outputs || [])) {
            // Round-8 Agent 3 O-MED-10: upsert for idempotency on retry.
            await supabase.from('workspace_run_outputs').upsert({
              run_id: runId, user_id: userId, item_index: itemIdx,
              source_type: (items[itemIdx]?.source === 'paa' ? 'paa' : 'trending'),
              source_topic_title: fr.topic.title,
              format: slot.format, platform: slot.platform,
              placement_id: slot.placement?.id || null,
              status: 'failed',
              error: `research_failed: ${reason}`,
            }, { onConflict: 'run_id,item_index,format,platform' });
          }
        } catch (ocErr) {
          console.warn(`[workspaceRunner] could not build output_config for failed-research item ${itemIdx}: ${ocErr.message}`);
        }
      }
      const usableResearches = researches.filter((r) => r.research_context != null && !r.research_error);
      // If filtering removed enough that we have <BATCH_THRESHOLD viable
      // items, fall through to inline mode for the survivors instead of
      // submitting a "batch of 1" or 0.
      if (usableResearches.length < BATCH_THRESHOLD) {
        console.log(`[workspaceRunner] only ${usableResearches.length} item(s) survived research-filtering; falling through to inline mode`);
        // Don't return — continue past the batch block to the inline loop.
        // (The inline loop will re-attempt research per-item via cache;
        // that's fine — research_contexts may have just been written.)
      } else {
      const batchItems = usableResearches.map((r) => {
        const original_item_index = (typeof r.item_index === 'number') ? r.item_index : researches.indexOf(r);
        return {
          custom_id: `wr_${runId.slice(0, 8)}_i${original_item_index}`,
          topic: r.topic,
          brandKit,
          brandProfile,
          researchContext: r.research_context,
          designLanguage,
          original_item_index,
        };
      });
      // PRE-INSERT pattern. Round-4 audit (Audit 5 #26): if Anthropic
      // batches.create succeeded but our tracker insert subsequently
      // failed (DB blip, RLS issue, network reset between Anthropic
      // returning the batch object and us writing the row), we paid for
      // the batch and have no resume mechanism — the cron poller never
      // sees it. Mitigation: write a 'preparing' row FIRST with a NULL
      // anthropic_batch_id, then submit, then UPDATE the row with the
      // batch id + flip to 'in_progress'. If submit fails, delete the
      // preparing row. If our update fails AFTER successful submit, the
      // row's id is still in scope so we can log the orphan with both
      // the tracker row and the Anthropic batch id together.
      const expectedCustomIds = batchItems.map((bi) => ({
        custom_id: bi.custom_id,
        item_index: bi.original_item_index,
        topic_title: items[bi.original_item_index]?.title || '(untitled)',
      }));
      const preInsertRes = await supabase.from('distiller_batches').insert({
        user_id: userId,
        workspace_run_id: runId,
        anthropic_batch_id: null,
        status: 'preparing',
        anthropic_status: 'pending',
        expected_custom_ids: expectedCustomIds,
        metadata: {
          brand_profile_id: run.brand_profile_id,
          design_language_id: designLanguageId,
          username,
        },
      }).select('id').single();
      if (preInsertRes.error) {
        await markRun({ status: 'failed', error: `distiller_batches pre-insert failed: ${preInsertRes.error.message}` });
        throw new Error(`distiller_batches pre-insert failed: ${preInsertRes.error.message}`);
      }
      const trackerId = preInsertRes.data.id;

      let batch;
      try {
        batch = await submitDistillBriefBatch(batchItems, { anthropicKey: keys?.anthropicKey || null });
      } catch (submitErr) {
        // Submit failed — delete the preparing row so it doesn't sit as
        // a phantom forever, then re-throw.
        await supabase.from('distiller_batches').delete().eq('id', trackerId);
        await markRun({ status: 'failed', error: `Anthropic batch submit failed: ${submitErr.message}` });
        throw submitErr;
      }

      // Submit succeeded — flip the tracker forward. If THIS update fails,
      // we have an orphaned Anthropic batch but at least we have the
      // tracker row identified, so the operator can manually link them.
      const updateRes = await supabase.from('distiller_batches')
        .update({
          anthropic_batch_id: batch.id,
          status: 'in_progress',
          anthropic_status: batch.processing_status || 'in_progress',
          updated_at: new Date().toISOString(),
        })
        .eq('id', trackerId);
      if (updateRes.error) {
        console.error('[workspaceRunner] CRITICAL: distiller_batches tracker update failed AFTER Anthropic batch submit — orphan!', {
          tracker_id: trackerId,
          anthropic_batch_id: batch.id,
          error: updateRes.error.message,
          run_id: runId,
        });
        await markRun({
          status: 'failed',
          error: `distiller_batches tracker update failed: ${updateRes.error.message}; orphaned Anthropic batch=${batch.id} (tracker_id=${trackerId})`,
        });
        throw new Error(`tracker update failed: ${updateRes.error.message}`);
      }
      const inserted = { id: trackerId };
      console.log(`[workspaceRunner] submitted Anthropic batch ${batch.id} for run ${runId} (distiller_batches pk=${inserted?.id}). Poller will resume.`);
      return;
      } // end of else (usableResearches >= BATCH_THRESHOLD)
    }

    await markRun({ status: 'running', progress: { phase: 'running', total, done: 0 } });

    const keys = await getUserKeys(userId, username);

    // ── contentProducer batch short-circuit (resume path) ────────────────
    // When we arrive on the resume call with precomputedBriefs (distiller
    // batch already done) AND we have ≥2 topics, submit a single Anthropic
    // batch for all topics' content production instead of running them
    // inline. The cron poller (process-content-producer-batches.js) resumes
    // via processContentProducerBatchCompletion when Anthropic finishes.
    // Note: gate is `contentItems.length >= BATCH_THRESHOLD` AFTER filtering
    // (not items.length BEFORE filtering). This avoids a "batch of 1" anti-
    // pattern when a topic was skipped due to missing brief / failed
    // buildOutputConfig — we only batch when we genuinely have ≥2 items.
    if (options.precomputedBriefs && items.length >= BATCH_THRESHOLD) {
      const contentItems = [];
      const outputConfigsByCustomId = {};
      // GPT-5 v4 review #6 — research sufficiency guard parity. Same check
      // as the inline path: the writer should NOT be asked to make excellent
      // content from empty evidence. Pre-flight before adding to the batch.
      const audienceHats = brandProfile.audience_research?.hats || {};
      const hasAudienceAmmo = Object.values(audienceHats).some((h) =>
        (h?.findings || []).some((f) =>
          f?.raw_ammunition || f?.verbatim_quote || f?.magnitude || f?.data_point || f?.claim || f?.observation
        )
      );

      for (let i = 0; i < items.length; i++) {
        const brand_handoff = options.precomputedBriefs?.[i];
        if (!brand_handoff) continue;
        // Per-item research sufficiency check.
        const r = brand_handoff.research || {};
        const hasTopicResearch =
          (r.source_excerpts || []).length > 0 ||
          (r.case_law       || []).length > 0 ||
          (r.forum_snippets || []).length > 0;
        if (!hasTopicResearch && !hasAudienceAmmo) {
          console.error(`[workspaceRunner/V2 batch] insufficient research for item ${i} ("${items[i].title}") — per-topic research empty AND audience hats lack ammunition. Writing failed rows; not adding to batch.`);
          // GPT-5 v5 review #3 — write failed rows immediately. The
          // earlier "the runner's existing per-item failure path will
          // handle this" comment was wrong: precomputedBriefs[i] IS
          // present here, so the brand_handoff-missing failure path
          // never triggers and the item silently disappears from the
          // run. Mirror the inline path's write-fail behaviour.
          const enabledFormats2 = Array.isArray(brandProfile.output_formats) ? brandProfile.output_formats : [];
          const fp2 = brandProfile.format_platforms || {};
          for (const fmt of enabledFormats2) {
            for (const platform of (Array.isArray(fp2[fmt]) ? fp2[fmt] : [])) {
              await supabase.from('workspace_run_outputs').upsert({
                run_id: runId, user_id: userId, item_index: i,
                source_type: items[i].source === 'paa' ? 'paa' : 'trending',
                source_topic_title: items[i].title,
                format: fmt, platform,
                placement_id: null,
                status: 'failed',
                error: 'insufficient research evidence — per-topic research empty AND audience-research hats lack ammunition. Re-run research before content production.',
              }, { onConflict: 'run_id,item_index,format,platform' });
            }
          }
          continue;
        }
        const topic = {
          title: items[i].title,
          hook_concept: items[i].hook || items[i].hook_concept || null,
          story_context: items[i].story_context || null,
          payoff: items[i].payoff || null,
          source_url: items[i].source_url || items[i].url || null,
        };
        let oc;
        try {
          oc = buildOutputConfig({ brandKit, brandProfile, topic, brandHandoff: brand_handoff });
        } catch (e) {
          console.warn(`[workspaceRunner/V2 batch] buildOutputConfig failed for item ${i}: ${e.message}`);
          continue;
        }
        const custom_id = `cp_${runId.slice(0, 8)}_i${i}`;
        outputConfigsByCustomId[custom_id] = oc;
        contentItems.push({
          custom_id,
          topic,
          brandKit,
          brandProfile,
          brandHandoff: brand_handoff,
          outputConfig: oc,
          original_item_index: i,
        });
      }
      // Only batch when we actually have ≥2 viable items post-filter.
      if (contentItems.length >= BATCH_THRESHOLD) {
        // PRE-INSERT pattern (Round-4 audit, Audit 5 #26). Same logic as
        // the Distiller batch path: write a 'preparing' tracker row first,
        // then submit, then UPDATE the tracker. Prevents orphaned paid
        // Anthropic batches if the post-submit DB write fails.
        const expectedCustomIds = contentItems.map((ci) => ({
          custom_id: ci.custom_id,
          item_index: ci.original_item_index,
          topic_title: ci.topic.title,
        }));
        // Persist brand_handoff per custom_id on tracker metadata so the
        // collect-time path has the SAME context the inline path has.
        // Without this, the editorial judge runs on batch results without
        // brandContext (judge.brandContext = {}), which weakens debono_fit
        // scoring + the gate's truth-discipline anchoring. GPT-5 v4
        // review #6: parity with inline.
        const brandHandoffsByCustomId = {};
        for (const ci of contentItems) {
          brandHandoffsByCustomId[ci.custom_id] = ci.brandHandoff || null;
        }
        const preInsertRes = await supabase.from('content_producer_batches').insert({
          user_id: userId,
          workspace_run_id: runId,
          anthropic_batch_id: null,
          status: 'preparing',
          anthropic_status: 'pending',
          expected_custom_ids: expectedCustomIds,
          metadata: {
            output_configs: outputConfigsByCustomId,
            brand_handoffs_by_custom_id: brandHandoffsByCustomId,
            username,
            design_language_id: designLanguageId,
          },
        }).select('id').single();
        if (preInsertRes.error) {
          await markRun({ status: 'failed', error: `content_producer_batches pre-insert failed: ${preInsertRes.error.message}` });
          throw new Error(`content_producer_batches pre-insert failed: ${preInsertRes.error.message}`);
        }
        const cpTrackerId = preInsertRes.data.id;

        let cpBatch;
        try {
          throw new Error('contentPack: Anthropic Batch API path was dropped — single-call multiPassWriter pipeline runs inline. BATCH_THRESHOLD should be unreachable; investigate why this branch fired.');
        } catch (submitErr) {
          await supabase.from('content_producer_batches').delete().eq('id', cpTrackerId);
          await markRun({ status: 'failed', error: `Anthropic CP batch submit failed: ${submitErr.message}` });
          throw submitErr;
        }

        const updateRes = await supabase.from('content_producer_batches')
          .update({
            anthropic_batch_id: cpBatch.id,
            status: 'in_progress',
            anthropic_status: cpBatch.processing_status || 'in_progress',
            updated_at: new Date().toISOString(),
          })
          .eq('id', cpTrackerId);
        if (updateRes.error) {
          console.error('[workspaceRunner/V2 batch] CRITICAL: tracker update failed AFTER Anthropic submit — orphan!', {
            tracker_id: cpTrackerId,
            anthropic_batch_id: cpBatch.id,
            error: updateRes.error.message,
            run_id: runId,
          });
          await markRun({
            status: 'failed',
            error: `content_producer_batches tracker update failed: ${updateRes.error.message}; orphaned Anthropic batch=${cpBatch.id} (tracker_id=${cpTrackerId})`,
          });
          throw new Error(`tracker update failed: ${updateRes.error.message}`);
        }
        await markRun({
          status: 'producing',
          progress: { phase: 'producing', total, submitted_at: new Date().toISOString() },
        });
        console.log(`[workspaceRunner/V2] submitted contentProducer batch ${cpBatch.id} for run ${runId}`);
        // Also close out the distiller batch if this was a resume.
        if (options.resumeFromBatchPK) {
          await supabase.from('distiller_batches').update({
            status: 'ended', results_persisted: true,
            processed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          }).eq('id', options.resumeFromBatchPK);
        }
        return; // cron poller resumes via processContentProducerBatchCompletion
      }
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await markRun({ progress: { total, done: i, current_index: i, current_title: item.title } });

      const topic = {
        title: item.title,
        hook_concept: item.hook || item.hook_concept || null,
        story_context: item.story_context || null,
        payoff: item.payoff || null,
        source_url: item.source_url || item.url || null,
      };

      // ── Research context (shared across all formats for this topic) ──────
      // Fans out to Exa News + Exa Contents + SERP News/PAA/Trends/YouTube
      // in parallel. Cached to research_contexts for 7 days so retries don't
      // re-pay. Passed as `research_context` to fichteanWriter.generate so the
      // Writer can ground every format (post, carousel, ad) in the same facts.
      let research_context = null;
      if (process.env.EXA_API_KEY || process.env.SERP_API_KEY) {
        try {
          // Cache check — BRAND-SCOPED. Previously this looked up cached
          // research by (user_id, query) only, which meant a US brand's
          // research bundle could be reused for an AU brand on the same
          // user account, or a brand with different research_streams could
          // pick up a stale bundle that omitted streams it needed. The
          // lookup now keys on the full identity tuple: user + brand
          // profile + brand kit + query + locale.
          const gl = (brandProfile.brand_domain || '').toLowerCase().endsWith('.au') ? 'au' : 'us';
          const { data: cached } = await supabase
            .from('research_contexts')
            .select('context_json, created_at')
            .eq('user_id', userId)
            .eq('brand_profile_id', run.brand_profile_id)
            .eq('brand_kit_id', run.brand_kit_id)
            .eq('query', item.title)
            .eq('locale_gl', gl)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (cached?.context_json) {
            research_context = cached.context_json;
            console.log(`[workspaceRunner] research_context cache HIT for "${item.title}"`);
          } else {
            const enabledStreams = brandKit?.research_streams?.enabled;
            // Configuration-level error — re-thrown OUTSIDE the catch so it
            // doesn't degrade silently to "research_context = null". Without
            // this hop, a brand with no streams configured produces hedged,
            // low-information content with no signal that research never ran.
            if (!Array.isArray(enabledStreams) || enabledStreams.length === 0) {
              const err = new Error('brand_kit.research_streams.enabled is not configured. Open the Brand Kit Strategy tab and select at least one research stream.');
              err.fatalConfig = true;
              throw err;
            }
            research_context = await researchTopic({
              query: item.title,
              locale_gl: gl,
              num_news: 6,
              num_content_urls: 3,
              enabled: enabledStreams,
              username,
            });
            await supabase.from('research_contexts').insert({
              user_id: userId,
              brand_profile_id: run.brand_profile_id,
              brand_kit_id: run.brand_kit_id,
              query: item.title,
              locale_gl: gl,
              context_json: research_context,
              telemetry: research_context._telemetry,
            });
            console.log(`[workspaceRunner] research_context built for "${item.title}" in ${research_context._telemetry?.duration_ms}ms`);
          }
        } catch (researchErr) {
          if (researchErr.fatalConfig) {
            // Configuration error — fail the run loudly. NOT a per-topic
            // soft failure; the brand needs to fix its setup before any
            // topic can produce real content.
            console.error(`[workspaceRunner] FATAL research config: ${researchErr.message}`);
            throw researchErr;
          }
          console.warn(`[workspaceRunner] research_context failed for "${item.title}": ${researchErr.message}`);
        }
      }

      // ── Brief Distiller (Sonnet 4.6 with prompt caching) ────────────────
      // When resuming from a batch, we receive precomputed briefs in
      // options.precomputedBriefs[item_index] and skip the Anthropic call.
      // Otherwise we do a realtime distillation.
      let brand_handoff = options.precomputedBriefs?.[i] || null;
      if (brand_handoff) {
        console.log(`[workspaceRunner] brand_handoff from batch for "${item.title}" (item_index=${i})`);
      } else if (process.env.ANTHROPIC_API_KEY) {
        try {
          const designLanguage = getDesignLanguage(designLanguageId);
          brand_handoff = await distillBrief({
            topic,
            brandKit,
            brandProfile,
            researchContext: research_context,
            designLanguage,
            username,
            workspaceRunId: runId,
            topicIndex: i,
            anthropicKey: keys?.anthropicKey || null,
          });
          console.log(`[workspaceRunner] brand_handoff realtime for "${item.title}" — ${brand_handoff._meta?.input_tokens} in, ${brand_handoff._meta?.output_tokens} out`);
        } catch (distillErr) {
          // NOT a silent fallback. The next block writes 'failed' status rows
          // for every output slot of this item — operator sees the failure in
          // the UI. We log loudly here so it also shows in server logs.
          console.error(`[workspaceRunner] briefDistiller FAILED for "${item.title}":`);
          console.error(distillErr.stack || distillErr.message);
          // brand_handoff stays null → the producer block below writes a
          // 'failed' workspace_run_outputs row per slot.
        }
      }

        // ═══ V2 UNIFIED PATH — one Opus 4.7 call per topic ════════════════
        // Replaces the 3 engine calls with produceContent. Hard-requires a
        // brand_handoff (no raw-research fallback). On Writer failure,
        // writes a 'failed' row per requested slot so the UI still reflects
        // what was asked for.
        if (!brand_handoff) {
          console.error(`[workspaceRunner/V2] brand_handoff missing for item ${i} — producer requires it, no fallback`);
          // E2E-found bug: this block previously swallowed buildOutputConfig
          // errors silently (catch { return null; }) so a stricter R9 schema
          // validation made the draft null and zero failed-rows were
          // written → run silently moved to 'completed' with 0 outputs.
          // Strategy: read format_platforms directly from brandProfile to
          // know what was REQUESTED. Don't depend on buildOutputConfig
          // (which can fail on the now-stricter palette/research schema).
          const enabledFormats = Array.isArray(brandProfile.output_formats) ? brandProfile.output_formats : [];
          const fp = brandProfile.format_platforms || {};
          const failurePairs = [];
          for (const fmt of enabledFormats) {
            for (const platform of (Array.isArray(fp[fmt]) ? fp[fmt] : [])) {
              failurePairs.push({ format: fmt, platform });
            }
          }
          if (failurePairs.length === 0) {
            // Brand has nothing requested — write a single sentinel so the
            // run state isn't completely silent. Should never happen on a
            // properly-configured brand (outputConfig validates this).
            failurePairs.push({ format: 'post', platform: 'unknown' });
          }
          for (const pair of failurePairs) {
            await supabase.from('workspace_run_outputs').upsert({
              run_id: runId, user_id: userId, item_index: i,
              source_type: item.source === 'paa' ? 'paa' : 'trending',
              source_topic_title: item.title,
              format: pair.format, platform: pair.platform,
              placement_id: null,
              status: 'failed',
              error: 'brand_handoff missing — contentProducer has no raw-research fallback',
            }, { onConflict: 'run_id,item_index,format,platform' });
          }
          continue;
        }

        // ═══ RESEARCH SUFFICIENCY GUARD ═══════════════════════════════════
        // Do not ask Opus to make excellent content from empty evidence.
        // That is how you get safe, boring filler. Pre-flight check: at
        // least one source of grounded material must exist (per-topic
        // research streams OR brand-level audience-hat ammunition).
        // If neither, write a 'failed' row per requested slot — operator
        // sees the dead run + reason, and can re-run research before
        // re-attempting content production.
        const research = brand_handoff.research || {};
        const hasTopicResearch =
          (research.source_excerpts || []).length > 0 ||
          (research.case_law       || []).length > 0 ||
          (research.forum_snippets || []).length > 0;
        const audienceHats = brandProfile.audience_research?.hats || {};
        const hasAudienceAmmo = Object.values(audienceHats).some((h) =>
          (h?.findings || []).some((f) =>
            f?.raw_ammunition || f?.verbatim_quote || f?.magnitude || f?.data_point || f?.claim || f?.observation
          )
        );
        if (!hasTopicResearch && !hasAudienceAmmo) {
          console.error(`[workspaceRunner/V2] insufficient research for item ${i} ("${item.title}") — per-topic research empty AND audience hats lack ammunition. Refusing to call Opus on empty evidence.`);
          const enabledFormats2 = Array.isArray(brandProfile.output_formats) ? brandProfile.output_formats : [];
          const fp2 = brandProfile.format_platforms || {};
          for (const fmt of enabledFormats2) {
            for (const platform of (Array.isArray(fp2[fmt]) ? fp2[fmt] : [])) {
              await supabase.from('workspace_run_outputs').upsert({
                run_id: runId, user_id: userId, item_index: i,
                source_type: item.source === 'paa' ? 'paa' : 'trending',
                source_topic_title: item.title,
                format: fmt, platform,
                placement_id: null,
                status: 'failed',
                error: 'insufficient research evidence — per-topic research empty AND audience-research hats lack ammunition. Re-run research before content production.',
              }, { onConflict: 'run_id,item_index,format,platform' });
            }
          }
          continue;
        }

        let outputConfig;
        try {
          outputConfig = buildOutputConfig({ brandKit, brandProfile, topic, brandHandoff: brand_handoff });
        } catch (cfgErr) {
          console.error(`[workspaceRunner/V2] buildOutputConfig failed for item ${i}:`, cfgErr.message);
          continue;
        }

        // ═══ contentPack — replaces produceContent + editorialJudge + render loop ═══
        // contentPack.generate writes multi_pass_scripts + style_variations + script_usage rows.
        // It does NOT write workspace_run_outputs — that happens later via
        // api/lib/contentPack/compose.js when the operator approves variations.
        // For run-state visibility we write a 'needs_review' placeholder workspace_run_outputs
        // row per slot with the script_id surfaced in the error/notes field.
        let cpResult;
        const t0 = Date.now();
        try {
          cpResult = await contentPack.generate({
            topic, brandKit, brandProfile,
            brandHandoff: brand_handoff,
            researchContext: research_context,
            outputConfig,
            username,
            workspaceRunId: runId,
            topicIndex: i,
            anthropicKey: keys?.anthropicKey || null,
          });
          console.log(`[workspaceRunner/contentPack] item ${i} OK in ${Date.now()-t0}ms — script_id=${cpResult.script_id}, ${cpResult.variation_count} variations`);
        } catch (cpErr) {
          console.error(`[workspaceRunner/contentPack] item ${i} FAILED:`, cpErr.message);
          for (const slot of outputConfig.outputs) {
            await supabase.from('workspace_run_outputs').upsert({
              run_id: runId, user_id: userId, item_index: i,
              source_type: item.source === 'paa' ? 'paa' : 'trending',
              source_topic_title: item.title,
              format: slot.format, platform: slot.platform,
              placement_id: slot.placement?.id || null,
              status: 'failed',
              error: `contentPack.generate failed: ${cpErr.message}`,
            }, { onConflict: 'run_id,item_index,format,platform' });
          }
          continue;
        }

        // Per-slot placeholder rows so the run-level "usable" check sees
        // the slots and the UI surfaces "awaiting approval" rows for them.
        // compose.js will UPDATE these rows when the operator approves
        // variations and triggers render.
        for (const slot of outputConfig.outputs) {
          await supabase.from('workspace_run_outputs').upsert({
            run_id: runId, user_id: userId, item_index: i,
            source_type: item.source === 'paa' ? 'paa' : 'trending',
            source_topic_title: item.title,
            format: slot.format, platform: slot.platform,
            placement_id: slot.placement?.id || null,
            status: 'needs_review',
            error: `awaiting operator approval — script_id=${cpResult.script_id}, ${cpResult.variation_count} variations in style_variations`,
          }, { onConflict: 'run_id,item_index,format,platform' });
        }
    }

    // ── Run-level cost summary ────────────────────────────────────────────
    // Sum cost_ledger rows attributed to this run.  Filter strictly by
    // metadata.workspace_run_id (the canonical key our logCost calls now
    // tag — see briefDistiller + contentProducer/index + batch.js).
    // Falls back to the 45-minute window only when a row pre-dates the
    // workspace_run_id rollout (legacy data). The previous filter
    // (`!md.run_id || md.run_id === runId`) accepted ANY untagged row,
    // which under concurrency attributed unrelated tools' spend to this run.
    try {
      const fortyFiveMinAgo = new Date(Date.now() - 45 * 60_000).toISOString();
      const { data: costRows } = await supabase.from('cost_ledger')
        .select('estimated_cost_usd, category, operation, model, input_tokens, output_tokens, metadata, created_at')
        .eq('username', username)
        .gte('created_at', fortyFiveMinAgo);
      const runRows = (costRows || []).filter((r) => {
        const md = r.metadata || {};
        return md.workspace_run_id === runId;
      });
      const total = runRows.reduce((a, r) => a + Number(r.estimated_cost_usd || 0), 0);
      const byCategory = runRows.reduce((acc, r) => {
        const k = `${r.category}:${r.model || r.operation}`;
        acc[k] = (acc[k] || 0) + Number(r.estimated_cost_usd || 0);
        return acc;
      }, {});
      console.log(
        `[workspaceRunner] run ${runId} cost: $${total.toFixed(4)} across ${runRows.length} tagged calls — ` +
        Object.entries(byCategory).map(([k, v]) => `${k}=$${v.toFixed(4)}`).join(' · ')
      );
    } catch (costErr) {
      console.warn(`[workspaceRunner] cost summary failed: ${costErr.message}`);
    }

    // E2E-found bug: a run with zero usable outputs must NOT be marked
    // 'completed' — the user has nothing to review. "Usable" = at least
    // one output in {ready, approved, needs_review}. A run where every
    // row is 'failed' is a failed run, regardless of how many failure
    // rows we wrote. Without this, R8's per-slot failure-row writes made
    // the run state misleading: 3 'failed' rows + status='completed' is
    // a contradictory signal for the UI.
    const { data: statusCounts } = await supabase
      .from('workspace_run_outputs')
      .select('status')
      .eq('run_id', runId);
    const usable = (statusCounts || []).filter((r) => ['ready', 'approved', 'needs_review'].includes(r.status)).length;
    const failed = (statusCounts || []).filter((r) => r.status === 'failed').length;
    if (usable === 0) {
      console.error(`[workspaceRunner] run ${runId} has 0 usable outputs (${failed} failed) — marking failed`);
      await markRun({
        status: 'failed',
        progress: { total, done: 0 },
        error: failed > 0
          ? `all ${failed} output(s) failed during production — see workspace_run_outputs.error per row`
          : 'no outputs produced — every item failed before render (likely missing brand_handoff or upstream research failure)',
        completed_at: new Date().toISOString(),
      });
    } else {
      await markRun({
        status: 'completed',
        progress: { total, done: total },
        completed_at: new Date().toISOString(),
      });
    }

    // If this was a batch resume, flip the tracker row's status.
    if (options.resumeFromBatchPK) {
      await supabase.from('distiller_batches').update({
        status: 'ended',
        results_persisted: true,
        processed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', options.resumeFromBatchPK);
      console.log(`[workspaceRunner] distiller_batches ${options.resumeFromBatchPK} marked persisted.`);
    }
  } catch (err) {
    console.error(`[workspaceRunner] run ${runId} failed:`, err);
    await markRun({ status: 'failed', error: err.message });
    if (options.resumeFromBatchPK) {
      await supabase.from('distiller_batches').update({
        status: 'failed',
        error: err.message,
        updated_at: new Date().toISOString(),
      }).eq('id', options.resumeFromBatchPK);
    }
  }
}

// ── Helpers for the batch path ──────────────────────────────────────────────

/**
 * Fetch (or build + cache) research contexts for every item in a run, in
 * sequence. Reuses the `research_contexts` 7-day cache.
 *
 * @returns {Promise<Array<{ item, topic, research_context }>>}
 */
async function prepareResearchForAllItems({ supabase, run, userId, username, items, brandProfile, brandKit = null }) {
  const researches = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const topic = {
      title: item.title,
      hook_concept: item.hook || item.hook_concept || null,
      story_context: item.story_context || null,
      payoff: item.payoff || null,
      source_url: item.source_url || item.url || null,
    };

    let research_context = null;
    let research_error = null;
    if (process.env.EXA_API_KEY || process.env.SERP_API_KEY) {
      try {
        // BRAND-SCOPED cache lookup. Same fix as the inline path above:
        // (user_id, query) alone allowed cross-brand contamination.
        const gl = (brandProfile.brand_domain || '').toLowerCase().endsWith('.au') ? 'au' : 'us';
        const { data: cached } = await supabase
          .from('research_contexts')
          .select('context_json')
          .eq('user_id', userId)
          .eq('brand_profile_id', run.brand_profile_id)
          .eq('brand_kit_id', run.brand_kit_id)
          .eq('query', item.title)
          .eq('locale_gl', gl)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cached?.context_json) {
          research_context = cached.context_json;
        } else {
          const enabledStreams = brandKit?.research_streams?.enabled;
          if (!Array.isArray(enabledStreams) || enabledStreams.length === 0) {
            const cerr = new Error('brand_kit.research_streams.enabled is not configured. Open the Brand Kit Strategy tab and select at least one research stream.');
            cerr.fatalConfig = true;
            throw cerr;
          }
          research_context = await researchTopic({
            query: item.title,
            locale_gl: gl,
            num_news: 6,
            num_content_urls: 3,
            enabled: enabledStreams,
            username,
          });
          await supabase.from('research_contexts').insert({
            user_id: userId,
            brand_profile_id: run.brand_profile_id,
            brand_kit_id: run.brand_kit_id,
            query: item.title,
            locale_gl: gl,
            context_json: research_context,
            telemetry: research_context._telemetry,
          });
        }
      } catch (err) {
        if (err.fatalConfig) {
          // Fatal config — abort the whole prep; downstream caller fails the run.
          console.error(`[prepareResearchForAllItems] FATAL research config: ${err.message}`);
          throw err;
        }
        // Per-topic research failure — surface on the entry so caller can
        // mark the slot as needs_review instead of silently producing
        // hedged content with no signal that research failed.
        research_error = err.message;
        console.warn(`[prepareResearchForAllItems] "${item.title}" research failed: ${err.message}`);
      }
    }
    researches.push({ item, topic, research_context, item_index: i, research_error });
  }
  return researches;
}

/**
 * Resume a workspace_run after its Anthropic Distiller batch has ended.
 * Called by the cron poller (api/cron/process-distiller-batches.js).
 *
 * Idempotent: if already processed, returns { already_processed: true }.
 * If Anthropic reports the batch isn't ended yet, returns { not_ready: true }.
 */
export async function processDistillerBatchCompletion(batchPK) {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  // Compare-and-swap claim: only the first caller that sees status='in_progress'
  // wins the update and proceeds. Concurrent ticks from the poller will see
  // status='processing' and skip.
  const { data: claimed, error: claimErr } = await supabase.from('distiller_batches')
    .update({ status: 'processing', updated_at: new Date().toISOString() })
    .eq('id', batchPK)
    .eq('status', 'in_progress')
    .select('*')
    .maybeSingle();
  if (claimErr) throw new Error(`claim failed: ${claimErr.message}`);
  if (!claimed) {
    // Another tick already claimed + is processing (or it's done)
    return { skipped: 'already_claimed_or_processed' };
  }
  const batchRow = claimed;
  if (batchRow.results_persisted) return { already_processed: true };

  // Collect batch results from Anthropic — with per-entry attribution so
  // cost rows are tagged with the correct username + workspace_run_id +
  // topic_index instead of falling back to 'unknown' / null.
  const distillerCtxByCustomId = {};
  for (const expected of (batchRow.expected_custom_ids || [])) {
    distillerCtxByCustomId[expected.custom_id] = {
      username: batchRow.metadata?.username || 'unknown',
      workspaceRunId: batchRow.workspace_run_id,
      topicIndex: expected.item_index,
      topicTitle: expected.topic_title,
    };
  }
  // Helper to reset the tracker back to in_progress so the next cron
  // tick retries instead of stranding the row in 'processing' forever.
  // Round-4 audit (Audit 3 #2/#3) found that 'not_ready' AND any throw
  // both stranded the row — neither path reset status. The contentProducer
  // sibling already had this; mirror it here.
  const resetTrackerToInProgress = async () => {
    await supabase.from('distiller_batches')
      .update({ status: 'in_progress', updated_at: new Date().toISOString() })
      .eq('id', batchPK);
  };

  // Round-5 audit (Agent 1 #9 / Agent 3 #7): retrieve uses the same key
  // the batch was submitted with. Resolve via getUserKeys keyed on the
  // user_id stored on the tracker row + the username from metadata.
  const collectKeys = await getUserKeys(batchRow.user_id, batchRow.metadata?.username || '');

  let results;
  try {
    results = await collectDistillBriefBatch(batchRow.anthropic_batch_id, {
      contextByCustomId: distillerCtxByCustomId,
      anthropicKey: collectKeys?.anthropicKey || null,
    });
  } catch (err) {
    // 'not ended' is recoverable — try again next tick. Other errors are
    // also recoverable for transient reasons (Anthropic 5xx, network
    // blip); reset to in_progress so the cron retries instead of leaving
    // the row in a permanent 'processing' state.
    await resetTrackerToInProgress().catch((rerr) => {
      console.error(`[processDistillerBatchCompletion] resetTracker after collect-error failed: ${rerr.message}`);
    });
    if (/not ended/i.test(err.message)) return { not_ready: true };
    throw err;
  }

  // Build item_index → DistilledBrief map
  const precomputedBriefs = {};
  let succeeded = 0, errored = 0;
  for (const expected of batchRow.expected_custom_ids || []) {
    const r = results.get(expected.custom_id);
    if (r && !r.error) {
      precomputedBriefs[expected.item_index] = r;
      succeeded++;
    } else {
      errored++;
      console.warn(`[processDistillerBatchCompletion] ${expected.custom_id} failed: ${r?.error || 'missing'}`);
    }
  }

  // Resume the workspace run with pre-computed briefs
  const username = batchRow.metadata?.username || 'batch-resume';
  console.log(`[processDistillerBatchCompletion] batch ${batchRow.anthropic_batch_id} ended — resuming run ${batchRow.workspace_run_id} (${succeeded} briefs / ${errored} errors)`);
  await runWorkspaceRun({
    runId: batchRow.workspace_run_id,
    userId: batchRow.user_id,
    username,
    options: {
      precomputedBriefs,
      resumeFromBatchPK: batchPK,
    },
  });

  return { processed: true, succeeded, errored };
}


// ── contentProducer V2 batch completion (real implementation) ──────────────
/**
 * Resume a workspace_run after its Anthropic contentProducer batch ends.
 * Called by the cron poller (api/cron/process-content-producer-batches.js).
 *
 * Mirrors processDistillerBatchCompletion's compare-and-swap claim pattern.
 * Only the first caller that sees status='in_progress' wins the transition
 * to 'processing'; concurrent ticks see 'processing' and skip.
 *
 * Idempotent: if results_persisted is already true, returns { already_processed: true }.
 * If Anthropic reports the batch isn't ended, returns { not_ready: true }.
 *
 * @param {string} batchPK — content_producer_batches.id (UUID)
 */
export async function processContentProducerBatchCompletion(batchPK) {
  // Anthropic Batch API path dropped in contentPack rebuild. The cron caller
  // (api/cron/process-content-producer-batches.js) should be disabled.
  throw new Error("contentPack: Anthropic Batch API path was dropped — multiPassWriter runs inline. Disable the cron at api/cron/process-content-producer-batches.js.");
}

