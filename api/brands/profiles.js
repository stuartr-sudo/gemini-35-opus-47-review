/**
 * Brand Profile CRUD
 * POST /api/brands/profiles — create or update
 * GET /api/brands/profiles — list user's profiles
 * GET /api/brands/profiles/:id — get single profile
 * DELETE /api/brands/profiles/:id — deactivate
 */

import { createClient } from '@supabase/supabase-js';

// Whitelist of fields a client may write onto brand_profiles. Any field NOT
// in this list is silently dropped from the payload. Specifically excludes:
// - audience_research / audience_research_at / audience_research_version
//   (managed exclusively by /api/brands/research)
// - is_active (managed by DELETE)
// - user_id / id / brand_kit_id (server-managed identity)
// - audience_framing (server-computed; may be set by future engine, never
//   directly client-writable).
const PROFILE_WRITABLE_FIELDS = [
  'brand_name', 'brand_slug', 'brand_logo_url', 'brand_domain',
  'primary_niche', 'content_angles',
  'design_language_id',
  'tone_override', 'forbidden_terms', 'preferred_terms',
  'hard_rules', 'voice_samples',
  'target_viewer', 'target_viewer_pain_points', 'brand_expertise',
  'geography',
  'output_formats', 'format_platforms',
];

function pickWritable(fields) {
  const out = {};
  for (const k of PROFILE_WRITABLE_FIELDS) {
    if (k in fields) out[k] = fields[k];
  }
  return out;
}

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Auth required' });

  // Extract ID from URL path if present
  const urlParts = req.url.split('/');
  const profileId = urlParts.length > 4 ? urlParts[4]?.split('?')[0] : null;

  try {
    // GET /api/brands/profiles — list all
    if (req.method === 'GET' && !profileId) {
      const { data, error } = await supabase.from('brand_profiles')
        .select('id, brand_name, brand_slug, brand_logo_url, brand_domain, primary_niche, content_angles, is_active, created_at, updated_at, brand_kit_id, audience_research_version, audience_research_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return res.json({ profiles: data || [] });
    }

    // GET /api/brands/profiles/:id — get single (active only).
    if (req.method === 'GET' && profileId) {
      const { data, error } = await supabase.from('brand_profiles')
        .select('*')
        .eq('id', profileId)
        .eq('user_id', userId)
        .eq('is_active', true)
        .maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'Brand profile not found or has been deactivated.' });
      return res.json({ profile: data });
    }

    // POST — create or update. Whitelist enforces server-side which fields
    // a client can write. Specifically rejects audience_research overwrite
    // (managed by /api/brands/research) and is_active flip (managed by DELETE).
    if (req.method === 'POST') {
      const { id, ...rawFields } = req.body;
      const fields = pickWritable(rawFields);

      if (id) {
        // Update — whitelist applied. brand_kit_id and other identity columns
        // cannot be flipped via this path.
        const { data, error } = await supabase.from('brand_profiles')
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', userId)
          .select('id')
          .single();
        if (error) throw error;
        return res.json({ profile_id: data.id, updated: true });
      }

      // Create — must validate post-whitelist (the original validation read
      // raw input, so a client could pass brand_name and we'd accept it; the
      // whitelist now mirrors that). Use rawFields for required-field check
      // since whitelist already preserves brand_name + brand_domain.
      if (!fields.brand_name) return res.status(400).json({ error: 'brand_name required' });
      if (!fields.brand_domain) return res.status(400).json({ error: 'brand_domain required' });

      // Auto-generate slug. Brand_profiles_user_slug_active_idx (migration
      // 20260426) enforces uniqueness server-side; on conflict we'd retry.
      const slug = fields.brand_slug || fields.brand_name.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

      const { data, error } = await supabase.from('brand_profiles').insert({
        user_id: userId,
        brand_slug: slug,
        ...fields,
      }).select('id').single();
      if (error) {
        // Surface unique-constraint violations as 409 so the UI can prompt
        // the user to choose a different name. Other errors → 500.
        if (error.code === '23505') {
          return res.status(409).json({ error: 'A brand profile with this slug already exists. Choose a different brand name or slug.' });
        }
        throw error;
      }

      console.log(`[brand-profiles] Created: ${String(fields.brand_name).slice(0, 60)} (${data.id})`);
      return res.json({ profile_id: data.id, created: true });
    }

    // DELETE — soft delete (set is_active = false)
    if (req.method === 'DELETE' && profileId) {
      const { error } = await supabase.from('brand_profiles')
        .update({ is_active: false })
        .eq('id', profileId)
        .eq('user_id', userId);
      if (error) throw error;
      return res.json({ deleted: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('[brand-profiles] Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}
