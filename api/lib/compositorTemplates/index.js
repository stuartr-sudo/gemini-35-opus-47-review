/**
 * Compositor template dispatcher.
 *
 * Looks up a language template by id, builds the HTML, and hands it to
 * htmlRenderer.render() to produce the final PNG.
 *
 * This is the entry point tools use once they have:
 *   1. A plan (from compositionPlanner.generatePlan, or hand-constructed)
 *   2. A brand kit
 *   3. The resolved content (headline, body, cta, etc.)
 *   4. A placement (dimensions + safe zones)
 *
 * Four designer languages are registered. The 11 pre-designer single-frame
 * languages (modernist/conversational/luxury/newspaper/swiss/neo-brutalist/
 * fashion/retro-futurist/handdrawn/pop/techie) were stripped in Apr 2026 —
 * see docs/architecture/CAROUSEL_REBUILD_PLAN.md §2.
 */

import { render, renderBatch } from '../htmlRenderer.js';
import { PlanSetV2Schema } from '../compositionPlanner.js';
import { renderCarousel } from './carousel/index.js';
import brutalist from './brutalist.js';
import quietEditorial from './quietEditorial.js';
import duotoneEditorial from './duotoneEditorial.js';
import magazineCoverPortrait from './magazineCoverPortrait.js';
import renderStoryVariant from './storyVariants.js';
import renderLandscapeVariant from './landscapeVariants.js';

const TEMPLATES = {
  brutalist,
  quiet_editorial: quietEditorial,
  duotone_editorial: duotoneEditorial,
  magazine_cover_portrait: magazineCoverPortrait,
};

export const SUPPORTED_DESIGN_LANGUAGES = Object.keys(TEMPLATES);

/**
 * Build the HTML for a given design language without rendering. Useful for
 * testing or for piping to a different rendering backend.
 */
export function buildHtml({ designLanguageId, plan, brand, content, placement }) {
  // plan.layout.variant — when set to a story_* or land_* value, route to the
  // aspect-ratio-native module instead of the language template. Variant-gated
  // (not aspect-ratio-sniffed) so existing plans without variant set keep
  // rendering through their language template unchanged.
  const variantId = plan?.layout?.variant;
  if (typeof variantId === 'string') {
    if (variantId.startsWith('story_')) {
      return renderStoryVariant({ plan, brand, content, placement });
    }
    if (variantId.startsWith('land_')) {
      return renderLandscapeVariant({ plan, brand, content, placement });
    }
    // duotone_* variants stay routed through duotoneEditorial via designLanguageId.
  }

  const template = TEMPLATES[designLanguageId];
  if (!template) {
    throw new Error(`Unknown design language: ${designLanguageId}. Supported: ${SUPPORTED_DESIGN_LANGUAGES.join(', ')}`);
  }
  return template({ plan, brand, content, placement });
}

/**
 * Render a composition — the end-to-end call tools use.
 *
 * @returns {Promise<{ pngBuffer: Buffer, width: number, height: number, renderMs: number, html: string }>}
 */
export async function renderComposition({ designLanguageId, plan, brand, content, placement }) {
  const html = buildHtml({ designLanguageId, plan, brand, content, placement });
  const { width, height } = placement.dimensions;
  const result = await render({ html, width, height });
  return { ...result, html };
}

/**
 * Render a carousel (PlanSetV2 → array of PNG frames).
 *
 * Counterpart to renderComposition for plan-sets. Read STEP3_READINESS §4
 * for the decision to keep this as a separate export rather than overloading
 * renderComposition — return shapes differ, and consumers know at call time
 * whether they have a plan or a plan-set.
 */
export async function renderCarouselComposition({ planSet, brand, placement, concurrency = 4 }) {
  const parsed = PlanSetV2Schema.parse(planSet);

  const htmls = await renderCarousel({ planSet: parsed, brand, placement });

  const { width, height } = placement.dimensions;
  const results = await renderBatch(
    htmls.map((html) => ({ html, width, height })),
    concurrency
  );

  return {
    frames: results.map((r, i) => ({
      pngBuffer: r?.pngBuffer,
      html: htmls[i],
      index: i,
      role: parsed.cards[i].role,
      ...(r?.error ? { error: r.error } : {}),
    })),
  };
}

export { renderCarousel } from './carousel/index.js';

export default { buildHtml, renderComposition, renderCarouselComposition, SUPPORTED_DESIGN_LANGUAGES };
