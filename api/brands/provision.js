import { createClient } from '@supabase/supabase-js';
import { runProvisionJob } from './_provisionerWorker.js';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

/**
 * POST /api/brands/provision
 *
 * Body: full Provisioner payload (username, display_name, website_url, etc.).
 * Returns: { job_id } that the frontend polls for status.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const payload = req.body || {};
  const { username, display_name } = payload;

  if (!username || !display_name) {
    return res.status(400).json({ error: 'username and display_name are required' });
  }

  // Sanity-check: refuse if a brand_kit with this username already exists for this user
  const { data: existing, error: existingErr } = await supabase
    .from('brand_kit')
    .select('id')
    .eq('user_id', userId)
    .eq('username', username)
    .maybeSingle();

  if (existingErr) {
    console.error('[brands/provision] existing brand check failed:', existingErr.message);
    return res.status(500).json({ error: 'Failed to check for existing brand' });
  }

  if (existing) {
    return res.status(409).json({ error: `Brand "${username}" already exists` });
  }

  // Prevent concurrent provisions for the same user
  const { data: inFlight, error: inFlightErr } = await supabase
    .from('provision_jobs')
    .select('id, username, status')
    .eq('user_id', userId)
    .in('status', ['pending', 'running'])
    .maybeSingle();

  if (inFlightErr) {
    console.error('[brands/provision] in-flight check failed:', inFlightErr.message);
    return res.status(500).json({ error: 'Failed to check for in-flight provisions' });
  }

  if (inFlight) {
    return res.status(409).json({
      error: `A provision job is already in progress (${inFlight.username}, status=${inFlight.status})`,
    });
  }

  // Create the job row
  const { data: job, error: insertErr } = await supabase
    .from('provision_jobs')
    .insert({
      user_id: userId,
      username,
      display_name,
      request_payload: payload,
      status: 'pending',
    })
    .select('id')
    .single();

  if (insertErr) {
    console.error('[brands/provision] insert failed:', insertErr.message);
    return res.status(500).json({ error: 'Failed to create provision job' });
  }

  // Fire-and-forget the worker. Do NOT await — the HTTP response goes back immediately.
  runProvisionJob(job.id).catch(err => {
    console.error(`[brands/provision] worker error for job ${job.id}:`, err);
  });

  return res.status(202).json({ job_id: job.id });
}
