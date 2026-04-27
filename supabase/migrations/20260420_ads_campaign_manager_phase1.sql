-- supabase/migrations/20260420_ads_campaign_manager_phase1.sql

-- 1. Wipe existing test data
DROP TABLE IF EXISTS ad_variations CASCADE;
DROP TABLE IF EXISTS ad_campaigns CASCADE;

-- 2. Rebuild ad_campaigns
CREATE TABLE ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  brand_profile_id UUID NOT NULL REFERENCES brand_profiles(id),
  name TEXT NOT NULL,
  objective TEXT NOT NULL CHECK (objective IN ('traffic', 'conversions', 'awareness', 'leads')),
  product_description TEXT NOT NULL,
  landing_url TEXT,
  platforms TEXT[] NOT NULL,
  writing_style TEXT NOT NULL DEFAULT 'default',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'brief_pending', 'brief_approved', 'generating', 'active', 'archived'
  )),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'studio', 'intelligence')),
  studio_plan_item_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ad_campaigns_user ON ad_campaigns(user_id);
CREATE INDEX idx_ad_campaigns_brand_profile ON ad_campaigns(brand_profile_id);
CREATE INDEX idx_ad_campaigns_status ON ad_campaigns(status);
CREATE INDEX idx_ad_campaigns_studio_item ON ad_campaigns(studio_plan_item_id) WHERE studio_plan_item_id IS NOT NULL;

ALTER TABLE ad_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users access own ad campaigns" ON ad_campaigns
  FOR ALL USING (auth.uid() = user_id);

-- 3. Create ad_creative_briefs
CREATE TABLE ad_creative_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  brand_profile_id UUID NOT NULL REFERENCES brand_profiles(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  awareness_stage TEXT NOT NULL CHECK (awareness_stage IN (
    'unaware', 'problem_aware', 'solution_aware', 'product_aware', 'most_aware'
  )),
  debono_hat TEXT NOT NULL CHECK (debono_hat IN (
    'white', 'red', 'black', 'yellow', 'green', 'blue'
  )),
  emotional_driver TEXT NOT NULL CHECK (emotional_driver IN (
    'fear', 'identity', 'curiosity', 'injustice', 'wonder'
  )),
  narrative_arc TEXT NOT NULL CHECK (narrative_arc IN (
    'revelation', 'escalation', 'transformation', 'accumulation', 'inversion'
  )),
  content_angle_id TEXT,
  hook_candidates JSONB NOT NULL,
  approved_hook_index INTEGER NOT NULL DEFAULT 0,
  evidence_snapshot JSONB NOT NULL,
  brand_context_snapshot JSONB NOT NULL,
  creative_direction TEXT,
  confidence TEXT NOT NULL DEFAULT 'high' CHECK (confidence IN ('high', 'medium')),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_ad_creative_briefs_campaign ON ad_creative_briefs(campaign_id);

ALTER TABLE ad_creative_briefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users access briefs via campaign" ON ad_creative_briefs
  FOR ALL USING (
    campaign_id IN (SELECT id FROM ad_campaigns WHERE user_id = auth.uid())
  );

-- 4. Rebuild ad_variations
CREATE TABLE ad_variations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  brief_id UUID NOT NULL REFERENCES ad_creative_briefs(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('linkedin', 'google', 'meta')),
  variation_number INTEGER NOT NULL,
  copy_data JSONB NOT NULL,
  base_image_url TEXT,
  base_image_prompt TEXT,
  composed_image_url TEXT,
  style_template_id TEXT NOT NULL,
  style_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  lock_copy BOOLEAN NOT NULL DEFAULT false,
  lock_base_image BOOLEAN NOT NULL DEFAULT false,
  lock_composition BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected', 'published')),
  publication_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  utm_params JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ad_variations_campaign ON ad_variations(campaign_id);
CREATE INDEX idx_ad_variations_brief ON ad_variations(brief_id);
CREATE INDEX idx_ad_variations_platform ON ad_variations(campaign_id, platform);

ALTER TABLE ad_variations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users access variations via campaign" ON ad_variations
  FOR ALL USING (
    campaign_id IN (SELECT id FROM ad_campaigns WHERE user_id = auth.uid())
  );

-- 5. Extend content_plan_items to accept 'ads' tool
ALTER TABLE content_plan_items DROP CONSTRAINT IF EXISTS content_plan_items_tool_check;
ALTER TABLE content_plan_items ADD CONSTRAINT content_plan_items_tool_check
  CHECK (tool IN ('linkedin', 'shorts', 'carousel', 'email', 'podcast', 'ads'));
