/**
 * Brand Kit resolver — single source of truth for loading a brand kit
 * with its linked profile, production defaults, design system, and references.
 *
 * Returns null when the brand kit doesn't exist or doesn't belong to the user.
 *
 * Used by:
 *   - Feature B (Design System) — pulls production_defaults.design_system.tokens
 *   - Feature C (References) — populates references[]
 *   - Feature A (Tweaks Panel) — pulls tokens for context-aware suggestions
 *   - All 5 production engines — when called outside the Fichtean dispatcher
 *
 * Returned shape:
 *   {
 *     id, brand_name, tagline, industry, audience, logo_url,
 *     colors, fonts,
 *     production_defaults: {
 *       enabled_formats, cadence, shorts, carousel, posts,
 *       design_system?: { tokens, html, updated_at }
 *     },
 *     brand_profile: { ... } | null,    // joined brand_profiles row when present
 *     references: DesignReference[]      // empty array until Feature C ships
 *   }
 *
 * Performance: one parallel set of queries. Caller should NOT re-fetch.
 */

export async function getBrandKit(supabase, userId, brandKitId) {
  if (!supabase || !userId || !brandKitId) return null;

  const [{ data: brandKit }, { data: brandProfile }, { data: references }] = await Promise.all([
    supabase
      .from('brand_kit')
      .select('*')
      .eq('id', brandKitId)
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('brand_profiles')
      .select('*')
      .eq('brand_kit_id', brandKitId)
      .maybeSingle(),
    // brand_design_references table is created by Feature C's migration. Until
    // then this query returns null + an error which we ignore — no kit has refs.
    supabase
      .from('brand_design_references')
      .select('*')
      .eq('brand_kit_id', brandKitId)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (!brandKit) return null;

  return {
    ...brandKit,
    brand_profile: brandProfile || null,
    references: Array.isArray(references) ? references : [],
  };
}

/**
 * Convenience accessor — returns the design_system.tokens object or null.
 */
export function getDesignSystemTokens(brandKit) {
  return brandKit?.production_defaults?.design_system?.tokens || null;
}

export default { getBrandKit, getDesignSystemTokens };
