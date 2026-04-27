/**
 * POST /api/brands/research
 *
 * Run DeBono × Schwartz audience research (v2).
 *
 * Two input paths:
 *   1. brand_profile_id — auto-extracts a research brief from the profile
 *   2. brief — standalone research brief (no brand profile required)
 *
 * Body: {
 *   brand_profile_id?: string — convenience path: extracts brief from brand profile
 *   brief?: { audience, problem_space, product_context?, geography?, excluded_verticals?, pain_points?, content_angles? }
 *   depth?: 'surface' | 'medium' | 'deep' — defaults to 'medium'
 *   force?: boolean — re-run even if cached research exists (default false)
 * }
 *
 * At least one of brand_profile_id or brief must be provided.
 * If both are provided, brief takes precedence (explicit over extracted).
 *
 * When brand_profile_id is provided, results are stored on the profile.
 * Standalone brief results are returned but not persisted.
 *
 * Returns: {
 *   audience_research: { ... structured output ... },
 *   awareness_stage: string,
 *   recommended_pairings: [...],
 *   is_cached: boolean,
 * }
 *
 * GET /api/brands/research?brand_profile_id=xxx
 *   Returns existing research data without re-running.
 */

import { createClient } from '@supabase/supabase-js';
import { runAudienceResearch, extractBriefFromProfile } from '../lib/audienceResearchEngine.js';

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Auth required' });

  // GET — return existing research
  if (req.method === 'GET') {
    const brandProfileId = req.query?.brand_profile_id;
    if (!brandProfileId) return res.status(400).json({ error: 'brand_profile_id query param required' });

    const { data: brand, error } = await supabase.from('brand_profiles')
      .select('id, brand_name, audience_research, audience_research_at, audience_research_version')
      .eq('id', brandProfileId)
      .eq('user_id', userId)
      .single();
    if (error || !brand) return res.status(404).json({ error: 'Brand profile not found' });

    if (!brand.audience_research) {
      return res.json({ audience_research: null, message: 'No research has been run yet for this profile.' });
    }

    return res.json({
      audience_research: brand.audience_research,
      awareness_stage: brand.audience_research?.awareness_assessment?.primary_stage || null,
      recommended_pairings: brand.audience_research?.recommended_pairings || [],
      researched_at: brand.audience_research_at,
      version: brand.audience_research_version,
    });
  }

  // POST — run research
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { brand_profile_id, brief: rawBrief, depth = 'medium', force = false } = req.body;

  if (!brand_profile_id && !rawBrief) {
    return res.status(400).json({ error: 'Provide either brand_profile_id or brief ({ audience, problem_space, ... })' });
  }

  try {
    let brand = null;
    let brief = rawBrief || null;

    // If brand_profile_id provided, load the profile
    if (brand_profile_id) {
      const { data, error: brandError } = await supabase.from('brand_profiles')
        .select('*')
        .eq('id', brand_profile_id)
        .eq('user_id', userId)
        .single();
      if (brandError || !data) return res.status(404).json({ error: 'Brand profile not found' });
      brand = data;

      // Extract brief from profile if not provided explicitly
      if (!brief) {
        if (!brand.brand_domain) return res.status(400).json({ error: 'Brand profile is missing brand_domain. Fill in the Strategy tab first.' });
        if (!brand.target_viewer) return res.status(400).json({ error: 'Brand profile is missing target_viewer. Fill in the Strategy tab first.' });
        brief = extractBriefFromProfile(brand);
      }

      // Check for cached research (skip if force=true)
      if (!force && brand.audience_research && brand.audience_research_at) {
        const ageHours = (Date.now() - new Date(brand.audience_research_at).getTime()) / (1000 * 60 * 60);
        if (ageHours < 24) {
          console.log(`[brands/research] Returning cached research (${Math.round(ageHours)}h old)`);
          return res.json({
            audience_research: brand.audience_research,
            awareness_stage: brand.audience_research?.awareness_assessment?.primary_stage || null,
            recommended_pairings: brand.audience_research?.recommended_pairings || [],
            is_cached: true,
            researched_at: brand.audience_research_at,
            version: brand.audience_research_version,
          });
        }
      }
    }

    // Validate brief
    if (!brief?.audience) return res.status(400).json({ error: 'Brief must include audience (who they are)' });
    if (!brief?.problem_space) return res.status(400).json({ error: 'Brief must include problem_space (the domain)' });

    // Run the research
    const label = brand ? `"${brand.brand_name}"` : `"${brief.audience}" × "${brief.problem_space}"`;
    console.log(`[brands/research] Running ${depth} audience research for ${label}...`);

    // Per-user Anthropic key (Round-4 audit, Audit 2 #16). Falls back
    // to env when no key is configured for this user.
    const { getUserKeys } = await import('../lib/getUserKeys.js');
    const keys = await getUserKeys(userId, req.user?.email);
    const researchOutput = await runAudienceResearch({
      brief,
      userId,
      username: req.user?.email || 'unknown',
      depth,
      anthropicKey: keys?.anthropicKey || null,
    });

    // Store results on brand profile if we have one
    let newVersion = null;
    if (brand) {
      newVersion = (brand.audience_research_version || 0) + 1;
      const { error: updateError } = await supabase.from('brand_profiles')
        .update({
          audience_research: researchOutput,
          audience_research_at: new Date().toISOString(),
          audience_research_version: newVersion,
          updated_at: new Date().toISOString(),
        })
        .eq('id', brand_profile_id)
        .eq('user_id', userId);

      if (updateError) {
        console.error('[brands/research] Failed to store research:', updateError.message);
        // Still return results even if storage fails
      }
    }

    return res.json({
      audience_research: researchOutput,
      awareness_stage: researchOutput.awareness_assessment?.primary_stage || null,
      recommended_pairings: researchOutput.recommended_pairings || [],
      is_cached: false,
      researched_at: new Date().toISOString(),
      version: newVersion,
    });

  } catch (err) {
    console.error('[brands/research] Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}
