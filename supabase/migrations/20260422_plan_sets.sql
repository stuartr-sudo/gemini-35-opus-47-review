-- Carousel rebuild Phase B.1 — plan_sets + plan_set_cards + Studio FK rename.
--
-- Replaces the legacy `carousels` / `carousel_slides` tables (dropped in Phase E).
-- The new tables back the compositor-pipeline carousel subsystem (4 designer
-- languages × 3 roles = 12 templates). See docs/architecture/CAROUSEL_REBUILD_PLAN.md.
--
-- Atomic with the Studio FK rename: `content_plan_items.carousel_id` → `plan_set_id`.
-- Studio publishing code (Phase B.5) is updated in a follow-up commit.
--
-- Pre-step: null any dangling content_plan_items.carousel_id values. Today there
-- is no FK enforcing them; 4 rows currently point at carousels that will be
-- wiped in Phase E. Without this NULL-out, the new FK to plan_sets(id) would
-- fail at CREATE time because plan_sets is empty.

CREATE TABLE plan_sets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_kit_id        uuid REFERENCES brand_kit(id) ON DELETE SET NULL,
  design_language_id  text NOT NULL,
  name                text NOT NULL,
  placement_id        text NOT NULL DEFAULT 'meta_feed_1_1',
  carousel_theme      jsonb NOT NULL DEFAULT '{}'::jsonb,
  platform            text NOT NULL DEFAULT 'linkedin',
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready','published')),
  published_url       text,
  published_id        text,
  published_at        timestamptz,
  publish_attempts    int NOT NULL DEFAULT 0,
  last_error          text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plan_sets_user_idx ON plan_sets(user_id);
CREATE INDEX plan_sets_status_idx ON plan_sets(status);

COMMENT ON TABLE  plan_sets IS 'Compositor-pipeline carousel deck. One row per user-authored deck; cards live in plan_set_cards.';
COMMENT ON COLUMN plan_sets.design_language_id IS 'One of: brutalist | quiet_editorial | duotone_editorial | magazine_cover_portrait.';
COMMENT ON COLUMN plan_sets.carousel_theme IS 'Matches CarouselThemeSchema (palette_lock, headline_size_canvas_ratio, campaign_slug, page_counter config, etc.).';
COMMENT ON COLUMN plan_sets.status IS 'draft = still editing; ready = publish worker may dispatch; published = already sent to platform.';

CREATE TABLE plan_set_cards (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_set_id         uuid NOT NULL REFERENCES plan_sets(id) ON DELETE CASCADE,
  index               int NOT NULL,
  role                text NOT NULL CHECK (role IN ('cover','interior','cta')),
  content             jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan                jsonb,
  rendered_image_url  text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE(plan_set_id, index)
);
CREATE INDEX plan_set_cards_plan_set_idx ON plan_set_cards(plan_set_id);

COMMENT ON COLUMN plan_set_cards.content IS '{ headline, body, cta } — editor-authored card content.';
COMMENT ON COLUMN plan_set_cards.plan    IS 'Full CompositionPlanV2 returned by Opus for this card.';
COMMENT ON COLUMN plan_set_cards.role    IS 'cover | interior | cta — picks the language×role template.';

-- Null out dangling carousel references before the rename (see header).
UPDATE content_plan_items
  SET carousel_id = NULL
  WHERE carousel_id IS NOT NULL;

-- Rename Studio FK column and attach a proper FK constraint to plan_sets.
ALTER TABLE content_plan_items
  DROP CONSTRAINT IF EXISTS content_plan_items_carousel_id_fkey;

ALTER TABLE content_plan_items
  RENAME COLUMN carousel_id TO plan_set_id;

ALTER TABLE content_plan_items
  ADD CONSTRAINT content_plan_items_plan_set_id_fkey
  FOREIGN KEY (plan_set_id) REFERENCES plan_sets(id) ON DELETE SET NULL;

COMMENT ON COLUMN content_plan_items.plan_set_id IS
  'FK to plan_sets(id). Renamed from carousel_id in Apr 2026 carousel rebuild; see docs/architecture/CAROUSEL_REBUILD_PLAN.md.';
