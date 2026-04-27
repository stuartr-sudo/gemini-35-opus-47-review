-- Multi-Brand Cockpit Phase 1: bridge brand_kit to Writer's per-tenant data via username slug.
-- Drops the one-brand-per-user constraint so a user can manage multiple brands.

-- 1. Add the username column (nullable initially so existing rows can stay until backfill)
ALTER TABLE public.brand_kit
  ADD COLUMN IF NOT EXISTS username TEXT;

-- 2. Drop the UNIQUE(user_id) constraint that prevented multiple brand_kits per user.
--    The constraint name is auto-generated as `brand_kit_user_id_key` by Postgres.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'brand_kit_user_id_key'
      AND conrelid = 'public.brand_kit'::regclass
  ) THEN
    ALTER TABLE public.brand_kit DROP CONSTRAINT brand_kit_user_id_key;
  END IF;
END $$;

-- 3. Replace with composite uniqueness: (user_id, username) must be unique.
--    Using a partial index so NULL usernames don't block multiple rows during backfill.
CREATE UNIQUE INDEX IF NOT EXISTS idx_brand_kit_user_id_username
  ON public.brand_kit (user_id, username)
  WHERE username IS NOT NULL;

-- 4. Index on username alone for cross-tenant lookups (used by topical map queries)
CREATE INDEX IF NOT EXISTS idx_brand_kit_username
  ON public.brand_kit (username)
  WHERE username IS NOT NULL;

NOTIFY pgrst, 'reload schema';

-- 5. Document the column purpose for future maintainers.
COMMENT ON COLUMN public.brand_kit.username
  IS 'Brand slug bridging Stitch brand_kit to the Writer''s per-tenant data (cluster_articles, brand_guidelines, etc.). Unique per user_id when set. NULL during the Phase 1 transition window; backfilled by scripts/backfill-brand-kit-username.js. Future migration will enforce NOT NULL after backfill is complete.';
