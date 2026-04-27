/**
 * api/lib/compositorTemplates/carousel/index.js
 *
 * Carousel orchestrator — routes a PlanSetV2 to the correct per-role per-language
 * template. Returns an array of HTML strings, one per card, in order.
 *
 * Contract (per CAROUSEL_CONVENTIONS §6):
 *   renderCarousel({ designLanguageId, planSet, brand, placement }) → Promise<string[]>
 *
 * Each card template receives three additional params over single-frame:
 *   - carouselTheme    (planSet.carousel_theme)
 *   - cardIndex        (0-indexed card position — redundant with cardPlan.index, defensive)
 *   - totalCards       (planSet.cards.length)
 *
 * Registry shape:
 *   CAROUSEL_TEMPLATES[designLanguageId][role] → renderFn
 *
 * Adding a new language is: (1) write cover/interior/cta files, (2) add them
 * to the registry below. No other wiring needed.
 *
 * Fail-fast: unknown language → throw. Unknown role on a known language → throw.
 * Cover-only carousel (no CTA) is fine — the orchestrator just calls
 * cover+interior templates; the validator at PlanSetV2Schema guarantees
 * shape invariants (exactly one cover, ≤1 cta, 3–10 cards total).
 */

// Files are shipped flat (e.g. `brutalist-coverCard.js`) to stay consistent
// with the existing compositorTemplates/ folder convention. If you prefer a
// nested layout (`carousel/brutalist/coverCard.js`), move the files and
// update these imports — nothing else in this file cares.

// ── brutalist ───────────────────────────────────────────────────────────
import renderBrutalistCover    from './brutalist-coverCard.js';
import renderBrutalistInterior from './brutalist-interiorCard.js';
import renderBrutalistCta      from './brutalist-ctaCard.js';

// ── quietEditorial ──────────────────────────────────────────────────────
import renderQuietCover    from './quietEditorial-coverCard.js';
import renderQuietInterior from './quietEditorial-interiorCard.js';
import renderQuietCta      from './quietEditorial-ctaCard.js';

// ── duotoneEditorial ────────────────────────────────────────────────────
import renderDuotoneCover    from './duotoneEditorial-coverCard.js';
import renderDuotoneInterior from './duotoneEditorial-interiorCard.js';
import renderDuotoneCta      from './duotoneEditorial-ctaCard.js';

// ── magazineCoverPortrait ───────────────────────────────────────────────
import renderMagazineCover    from './magazineCoverPortrait-coverCard.js';
import renderMagazineInterior from './magazineCoverPortrait-interiorCard.js';
import renderMagazineCta      from './magazineCoverPortrait-ctaCard.js';

// Registry keys use camelCase internally, but the existing compositor router
// keys languages in snake_case (`magazine_cover_portrait`, `quiet_editorial`).
// Both forms resolve to the same template set — pick the convention that
// matches your planner output. See README §Naming conventions.
export const CAROUSEL_TEMPLATES = {
  brutalist: {
    cover:    renderBrutalistCover,
    interior: renderBrutalistInterior,
    cta:      renderBrutalistCta,
  },
  quietEditorial: {
    cover:    renderQuietCover,
    interior: renderQuietInterior,
    cta:      renderQuietCta,
  },
  duotoneEditorial: {
    cover:    renderDuotoneCover,
    interior: renderDuotoneInterior,
    cta:      renderDuotoneCta,
  },
  magazineCoverPortrait: {
    cover:    renderMagazineCover,
    interior: renderMagazineInterior,
    cta:      renderMagazineCta,
  },
};

// Snake_case aliases for compatibility with existing router keys. Safe to
// delete if you standardise on camelCase.
CAROUSEL_TEMPLATES.quiet_editorial         = CAROUSEL_TEMPLATES.quietEditorial;
CAROUSEL_TEMPLATES.duotone_editorial       = CAROUSEL_TEMPLATES.duotoneEditorial;
CAROUSEL_TEMPLATES.magazine_cover_portrait = CAROUSEL_TEMPLATES.magazineCoverPortrait;

/**
 * Render a carousel (PlanSetV2 → HTML[]).
 *
 * @param {object} args
 * @param {string} args.designLanguageId   Key into CAROUSEL_TEMPLATES
 * @param {object} args.planSet            Validated PlanSetV2 — { design_language_id, carousel_theme, cards[] }
 * @param {object} args.brand              Brand object (colors, logo_url, brand_name)
 * @param {object} args.placement          Placement object (dimensions, safe_inset, ...)
 * @returns {Promise<string[]>}            HTML strings, one per card, in order.
 */
export async function renderCarousel({ designLanguageId, planSet, brand, placement }) {
  const templates = CAROUSEL_TEMPLATES[designLanguageId];
  if (!templates) {
    throw new Error(`[renderCarousel] No carousel templates for language: ${designLanguageId}`);
  }

  if (!planSet?.cards?.length) {
    throw new Error('[renderCarousel] planSet.cards must be a non-empty array');
  }

  const totalCards = planSet.cards.length;
  const carouselTheme = planSet.carousel_theme;

  return Promise.all(
    planSet.cards.map(async (cardPlan, i) => {
      const role = cardPlan.role;
      const roleTemplate = templates[role];
      if (!roleTemplate) {
        throw new Error(
          `[renderCarousel] No "${role}" template for language "${designLanguageId}" ` +
          `(card ${i})`
        );
      }

      const cardContent = {
        headline: cardPlan.content?.headline ?? '',
        body:     cardPlan.content?.body || '',
        cta:      cardPlan.content?.cta || null,
      };

      return roleTemplate({
        plan: cardPlan,
        brand,
        content: cardContent,
        placement,
        carouselTheme,
        cardIndex: i,
        totalCards,
      });
    })
  );
}

export default renderCarousel;
