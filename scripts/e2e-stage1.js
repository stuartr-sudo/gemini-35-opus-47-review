/**
 * E2E Stage 1: 1 topic × 3 formats (post + carousel + ad), inline path.
 *
 * Calls runWorkspaceRun directly (skips HTTP/JWT). Exercises:
 *   - Distiller (Sonnet 4.6, real-time)
 *   - Writer (Opus 4.7, contentProducer, 1 call producing 3 emissions)
 *   - Render: post FAL bg + composition; carousel 8 cards; ad FAL bg + composition
 *   - Storage uploads
 *
 * Stop-on-error. Reports cost from cost_ledger at the end.
 */
import dotenv from 'dotenv';
dotenv.config({ override: true });  // mirror server.js — empty shell vars must NOT override .env
import { createClient } from '@supabase/supabase-js';
import { runWorkspaceRun } from '../api/lib/workspaceRunner.js';

// Confirm critical env is loaded BEFORE the runner kicks off.
const need = ['ANTHROPIC_API_KEY', 'FAL_KEY', 'EXA_API_KEY', 'SERP_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'OWNER_EMAIL'];
const missing = need.filter((k) => !process.env[k]);
if (missing.length) {
  console.error('[E2E Stage 1] missing env vars:', missing.join(', '));
  process.exit(1);
}
console.log('[E2E Stage 1] env keys present:', need.join(', '));

const USER_ID    = 'b7225201-9328-452e-b7a4-f4d440854232';
const USERNAME   = 'stuartr@sewo.io';
const BRAND_KIT  = '1feb764f-6660-4bec-a0d1-1c5f0c6d29b3';
const BRAND_PROF = 'a662a704-67f8-4c53-82be-2ae82c813745';

const TOPIC = {
  title: "The Subrogation Letter Pros Send Their Supplier's Insurer",
  hook_concept: "When a product hurts a customer, hobby sellers pay the claim and move on. Pro sellers send one letter to the factory's insurer — and get reimbursed.",
  payoff: "Viewer learns that 'subrogation' is the legal right their insurer uses to recover payouts from the actually-at-fault supplier, and a vendor agreement with an indemnification clause is what makes it possible.",
  story_context: "Subrogation is the standard insurance mechanism where your insurer, after paying your claim, steps into your shoes and pursues the upstream at-fault party. For e-commerce, that means the overseas factory. It only works when the seller has a signed supplier agreement with an indemnification and insurance clause naming the seller as additional insured on the factory's product liability policy. Pros structure this on day one; hobbyists have a WhatsApp thread.",
  source: 'manual',
};

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function main() {
  // 1) Pre-flight: count cost_ledger BEFORE the run so we can diff after
  const { data: priorCost } = await supabase
    .from('cost_ledger')
    .select('total_usd')
    .eq('username', USERNAME)
    .order('created_at', { ascending: false })
    .limit(1);
  const t0 = Date.now();

  // 2) Create the run row
  const { data: run, error: insErr } = await supabase.from('workspace_runs').insert({
    user_id: USER_ID,
    brand_kit_id: BRAND_KIT,
    brand_profile_id: BRAND_PROF,
    design_language_id: 'brutalist',
    items: [TOPIC],
    status: 'queued',
    progress: { total: 1, done: 0 },
  }).select().single();
  if (insErr) throw new Error(`run insert failed: ${insErr.message}`);
  console.log(`\n[E2E Stage 1] run created: ${run.id}`);
  console.log(`[E2E Stage 1] topic: ${TOPIC.title}`);
  console.log(`[E2E Stage 1] starting runner (inline path — single item)\n`);

  // 3) Invoke the runner directly
  let runnerResult, runnerErr;
  try {
    runnerResult = await runWorkspaceRun({ runId: run.id, userId: USER_ID, username: USERNAME });
  } catch (err) {
    runnerErr = err;
    console.error('[E2E Stage 1] RUNNER THREW:', err.message);
    console.error(err.stack);
  }

  const elapsed = Math.round((Date.now() - t0) / 1000);
  console.log(`\n[E2E Stage 1] runner finished in ${elapsed}s\n`);

  // 4) Read the final state
  const { data: finalRun } = await supabase
    .from('workspace_runs').select('*').eq('id', run.id).single();
  const { data: outputs, error: outErr } = await supabase
    .from('workspace_run_outputs')
    .select('id, format, platform, status, error, image_url, title, copy, hashtags, writer_output')
    .eq('run_id', run.id)
    .order('format', { ascending: true });
  if (outErr) console.error('[E2E] outputs query error:', outErr.message);

  console.log('───── RUN FINAL STATE ─────');
  console.log(`run_id:          ${finalRun.id}`);
  console.log(`status:          ${finalRun.status}`);
  console.log(`error:           ${finalRun.error || '(none)'}`);
  console.log(`completed_at:    ${finalRun.completed_at || '(none)'}`);
  console.log('');

  console.log('───── OUTPUTS ─────');
  for (const o of (outputs || [])) {
    console.log(`  [${o.status}] ${o.format}/${o.platform}`);
    if (o.error) console.log(`         ERROR: ${String(o.error).slice(0, 200)}`);
    if (o.title) console.log(`         TITLE:  ${String(o.title).slice(0, 100)}`);
    if (o.copy)  console.log(`         COPY:   ${String(o.copy).slice(0, 100)}${String(o.copy).length > 100 ? '…' : ''}`);
    const cap = o.writer_output?.caption;
    if (cap)     console.log(`         CAPTION:${String(cap).slice(0, 80)}…`);
    if (o.image_url) console.log(`         IMG:    ${o.image_url}`);
  }
  console.log('');

  // 5) Cost diff
  const { data: postCosts } = await supabase
    .from('cost_ledger')
    .select('category, operation, model, total_usd, created_at')
    .eq('username', USERNAME)
    .gte('created_at', new Date(t0 - 5_000).toISOString())
    .order('created_at', { ascending: true });

  console.log('───── COST LEDGER (this run) ─────');
  let totalUsd = 0;
  for (const c of (postCosts || [])) {
    const cents = Number(c.total_usd) || 0;
    totalUsd += cents;
    console.log(`  ${c.category.padEnd(10)} ${String(c.operation).padEnd(36)} ${c.model || '-'.padEnd(20)}  $${cents.toFixed(4)}`);
  }
  console.log(`  ───────────────────────────────────────────────────`);
  console.log(`  TOTAL                                                  $${totalUsd.toFixed(4)}`);
  console.log('');

  // 6) Verdict
  const failedOutputs = (outputs || []).filter((o) => o.status === 'failed');
  const okOutputs = (outputs || []).filter((o) => o.status === 'ready' || o.status === 'approved');
  console.log('───── VERDICT ─────');
  console.log(`run.status: ${finalRun.status}`);
  console.log(`outputs:    ${okOutputs.length} ready / ${failedOutputs.length} failed / ${outputs?.length || 0} total`);
  console.log(`elapsed:    ${elapsed}s`);
  console.log(`spend:      $${totalUsd.toFixed(4)} (cap $17 for E2E across both stages)`);
  if (runnerErr) {
    console.log('STATUS: RUNNER THREW — see stack above');
    process.exit(2);
  } else if (finalRun.status === 'completed' && failedOutputs.length === 0) {
    console.log('STATUS: ✅ STAGE 1 GREEN');
  } else {
    console.log('STATUS: ⚠ STAGE 1 NEEDS REVIEW');
  }

  // Emit run id + output ids for the verifier script
  console.log(`\nRUN_ID=${finalRun.id}`);
}

main().catch((err) => {
  console.error('[E2E Stage 1] fatal:', err.message);
  console.error(err.stack);
  process.exit(1);
});
