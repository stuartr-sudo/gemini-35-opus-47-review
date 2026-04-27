import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

/**
 * GET /api/brands/provision/:job_id
 *
 * Returns: {
 *   id, status, phase_results, warnings, result_data,
 *   error_message, created_at, updated_at, completed_at
 * }
 *
 * RLS guards user ownership.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });

  const jobId = req.params?.job_id || req.query?.job_id;
  if (!jobId) return res.status(400).json({ error: 'Missing job_id' });

  const { data, error } = await supabase
    .from('provision_jobs')
    .select('id, username, display_name, status, phase_results, warnings, result_data, error_message, created_at, updated_at, completed_at')
    .eq('id', jobId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Job not found' });

  return res.json(data);
}
