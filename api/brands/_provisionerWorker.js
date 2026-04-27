import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

/**
 * Long-running async caller that POSTs to doubleclicker-1's /api/provision
 * and updates the provision_jobs row as it progresses.
 *
 * NOTE: The Provisioner blocks for the full 9-phase duration (~5-15 min).
 * This function returns only after the upstream completes (or errors).
 * Do NOT await this from an HTTP handler — fire-and-forget instead.
 */
export async function runProvisionJob(jobId) {
  // Mark job as running
  await supabase
    .from('provision_jobs')
    .update({ status: 'running', updated_at: new Date().toISOString() })
    .eq('id', jobId);

  // Load the request payload
  const { data: job, error: loadErr } = await supabase
    .from('provision_jobs')
    .select('request_payload, user_id')
    .eq('id', jobId)
    .single();

  if (loadErr || !job) {
    console.error(`[provisionerWorker] failed to load job ${jobId}:`, loadErr?.message);
    await supabase
      .from('provision_jobs')
      .update({
        status: 'failed',
        error_message: 'Failed to load job from DB',
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    return;
  }

  const url = `${process.env.PROVISIONER_URL}/api/provision`;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${process.env.PROVISION_SECRET}`,
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(job.request_payload),
      signal: AbortSignal.timeout(20 * 60 * 1000), // 20 min hard ceiling
    });

    const text = await res.text();
    let body;
    try { body = JSON.parse(text); } catch { body = { raw: text }; }

    if (!res.ok) {
      await supabase
        .from('provision_jobs')
        .update({
          status: 'failed',
          error_message: body?.error || `HTTP ${res.status}`,
          result_data: body,
          completed_at: new Date().toISOString(),
        })
        .eq('id', jobId);
      console.error(`[provisionerWorker] job ${jobId} failed: HTTP ${res.status}`);
      return;
    }

    // Provisioner returns 200 with phase_results + warnings + success boolean
    await supabase
      .from('provision_jobs')
      .update({
        status: body.success === false ? 'failed' : 'succeeded',
        phase_results: body.phase_results || [],
        warnings: body.warnings || [],
        result_data: body,
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    console.log(`[provisionerWorker] job ${jobId} done (success=${body.success !== false})`);
  } catch (err) {
    await supabase
      .from('provision_jobs')
      .update({
        status: 'failed',
        error_message: err.message || 'Unknown error',
        completed_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    console.error(`[provisionerWorker] job ${jobId} threw:`, err.message);
  }
}
