/**
 * Composition Planner v2 — HTML-native output
 * ────────────────────────────────────────────────────────────────────────────
 * Calls Claude Opus 4.7 as the art director. Given a design language, placement,
 * content (copy from brief), optional image, and brand kit, returns a STRUCTURED
 * COMPOSITION PLAN that the HTML templates in api/lib/compositorTemplates/
 * render via Playwright.
 *
 * v2 changes from v1 (Satori-flavoured):
 *   - Dropped `scrim` — replaced by `image_treatment.gradient_wash` (full-bleed)
 *   - Added `typography.punchline` for the Conversational voice-switch
 *   - Renamed emphasis treatments: italic | bold | highlight_band | gradient_text | color_only
 *     (replaces the old highlight+style flag combo)
 *   - Simplified image_treatment style enum
 *   - Planner emits design INTENT; templates interpret with language-specific defaults
 *     (tilt degrees, accent colour picks, default line-heights, etc.)
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { logCost } from './costLogger.js';
import { getDesignLanguage } from './designLanguages/index.js';
import { recommendSizeRatio } from './compositorTemplates/utils.js';

// ── PLACEMENT CONFIGS ─────────────────────────────────────────────────────
const PLACEMENTS = {
  meta_feed_4_5: {
    id: 'meta_feed_4_5',
    platform: 'meta',
    aspect_ratio: '4:5',
    dimensions: { width: 1080, height: 1350 },
    safe_inset: { top: 250, right: 60, bottom: 250, left: 60 },
    char_limits: { headline: 40, body: 125, cta: 20 },
    platform_renders_cta: true,
    chrome_shows_avatar: true,
    description: 'Meta (IG + FB) Feed portrait 4:5 — highest-CTR Meta placement. Platform renders its own CTA below image.',
  },
  meta_feed_1_1: {
    id: 'meta_feed_1_1',
    platform: 'meta',
    aspect_ratio: '1:1',
    dimensions: { width: 1080, height: 1080 },
    safe_inset: { top: 100, right: 100, bottom: 100, left: 100 },
    char_limits: { headline: 40, body: 125, cta: 20 },
    platform_renders_cta: true,
    chrome_shows_avatar: true,
    description: 'Meta Feed square — alternative to 4:5, broader placement support.',
  },
  linkedin_feed_1_1: {
    id: 'linkedin_feed_1_1',
    platform: 'linkedin',
    aspect_ratio: '1:1',
    dimensions: { width: 1080, height: 1080 },
    safe_inset: { top: 60, right: 60, bottom: 60, left: 60 },
    char_limits: { headline: 70, body: 150, cta: 0 },
    platform_renders_cta: true,
    chrome_shows_avatar: true,
    description: 'LinkedIn sponsored content square — platform renders its own CTA card below.',
  },
  linkedin_feed_1_91: {
    id: 'linkedin_feed_1_91',
    platform: 'linkedin',
    aspect_ratio: '1.91:1',
    dimensions: { width: 1200, height: 628 },
    safe_inset: { top: 60, right: 120, bottom: 60, left: 120 },
    char_limits: { headline: 70, body: 150, cta: 0 },
    platform_renders_cta: true,
    chrome_shows_avatar: true,
    description: 'LinkedIn sponsored landscape — 1.91:1, wide canvas.',
  },
  // ── Organic Posts placements (Workspace / feat:content-tools-clean-slate) ──
  linkedin_feed_4_5: {
    id: 'linkedin_feed_4_5',
    platform: 'linkedin',
    aspect_ratio: '4:5',
    dimensions: { width: 1080, height: 1350 },
    safe_inset: { top: 120, right: 60, bottom: 120, left: 60 },
    char_limits: { headline: 70, body: 180, cta: 0 },
    platform_renders_cta: false,
    chrome_shows_avatar: true,
    description: 'LinkedIn organic feed portrait 4:5 — maximum vertical real estate in-feed.',
  },
  threads_feed_1_1: {
    id: 'threads_feed_1_1',
    platform: 'threads',
    aspect_ratio: '1:1',
    dimensions: { width: 1080, height: 1080 },
    safe_inset: { top: 80, right: 80, bottom: 80, left: 80 },
    char_limits: { headline: 60, body: 140, cta: 0 },
    platform_renders_cta: false,
    chrome_shows_avatar: true,
    description: 'Threads square — text-first platform, image is secondary framing.',
  },
  x_feed_16_9: {
    id: 'x_feed_16_9',
    platform: 'x',
    aspect_ratio: '16:9',
    dimensions: { width: 1600, height: 900 },
    safe_inset: { top: 60, right: 120, bottom: 60, left: 120 },
    char_limits: { headline: 70, body: 110, cta: 0 },
    platform_renders_cta: false,
    chrome_shows_avatar: true,
    description: 'X / Twitter 16:9 landscape — short, punchy, wide canvas.',
  },
  pinterest_pin_2_3: {
    id: 'pinterest_pin_2_3',
    platform: 'pinterest',
    aspect_ratio: '2:3',
    dimensions: { width: 1000, height: 1500 },
    safe_inset: { top: 100, right: 60, bottom: 100, left: 60 },
    char_limits: { headline: 70, body: 160, cta: 0 },
    platform_renders_cta: false,
    chrome_shows_avatar: false,
    description: 'Pinterest Pin 2:3 — tall portrait, maximum save-to-board footprint.',
  },
  og_link_1_91: {
    id: 'og_link_1_91',
    platform: 'og',
    aspect_ratio: '1.91:1',
    dimensions: { width: 1200, height: 630 },
    safe_inset: { top: 50, right: 100, bottom: 50, left: 100 },
    char_limits: { headline: 70, body: 140, cta: 0 },
    platform_renders_cta: false,
    chrome_shows_avatar: false,
    description: 'Open Graph / link card 1.91:1 — the unfurl preview for shared URLs.',
  },
};

export const SUPPORTED_PLACEMENTS = Object.keys(PLACEMENTS);

export function getPlacement(id) {
  return PLACEMENTS[id] || null;
}

// ── v2 PLAN SCHEMA ────────────────────────────────────────────────────────

const EmphasisRunSchema = z.object({
  word: z.string().describe('The exact substring of the text to emphasise. Case + punctuation must match.'),
  treatment: z.enum(['italic', 'bold', 'highlight_band', 'gradient_text', 'color_only', 'duotone_invert'])
    .describe('Type of emphasis to apply'),
  color: z.string().optional().describe('Override text colour for this run (hex)'),
  size_scale: z.number().min(0.7).max(1.4).optional().describe('Size multiplier relative to the base text size (0.7-1.4)'),
  weight: z.number().optional().describe('Font weight override for this run'),
  font_family: z.enum(['Inter', 'Playfair Display']).optional().describe('Override font for this run (e.g., italic serif accent inside a sans headline)'),
  // For highlight_band
  band_color: z.string().optional().describe('Hex colour of the marker band (defaults to brand primary or accent per language)'),
});

const TextBlockSchema = z.object({
  text: z.string().describe('The literal text to render. No pixel measurements, no bracketed specs.'),
  font_family: z.enum(['Inter', 'Playfair Display']).describe('Only these two fonts are loaded in the renderer'),
  weight: z.number().min(100).max(900),
  style: z.enum(['normal', 'italic']).default('normal'),
  size_canvas_ratio: z.number().min(0.01).max(0.22).describe('Font size as a fraction of canvas height'),
  letter_spacing: z.string().describe('CSS letter-spacing value, e.g., "-0.025em", "0.14em"'),
  line_height: z.number().min(0.85).max(1.8),
  color: z.string().describe('Hex colour'),
  emphasis_runs: z.array(EmphasisRunSchema).max(3).optional().describe('Up to 3 inline emphasis runs within this text'),
});

const TextBlockOrNull = TextBlockSchema.nullable();

const BodyBlockSchema = z.object({
  text: z.string(),
  font_family: z.enum(['Inter', 'Playfair Display']),
  weight: z.number().min(100).max(900),
  style: z.enum(['normal', 'italic']).default('normal'),
  size_canvas_ratio: z.number().min(0.012).max(0.035),
  line_height: z.number().min(1.2).max(1.8),
  max_width_canvas_ratio: z.number().min(0.3).max(0.95),
  color: z.string(),
}).nullable();

const EyebrowBlockSchema = z.object({
  text: z.string().max(90).describe('Short uppercase label — usually 2-5 words, hard cap 90 chars'),
  size_canvas_ratio: z.number().min(0.01).max(0.04).describe('Eyebrow / cover-line size. 0.035+ is Magazine-Cover-Portrait territory.'),
  weight: z.number().default(600),
  letter_spacing: z.string().default('0.14em'),
  transform: z.enum(['uppercase', 'none']).default('uppercase'),
  color: z.string().optional(),
}).nullable();

const NumericCalloutSchema = z.object({
  text: z.string().describe('The numeric string itself — "$40,000", "73%", "3×", "$2M"'),
  font_family: z.enum(['Inter', 'Playfair Display']),
  weight: z.number().min(400).max(900),
  style: z.enum(['normal', 'italic']).default('normal'),
  size_canvas_ratio: z.number().min(0.12).max(0.24),
  letter_spacing: z.string().default('-0.04em'),
  color: z.string(),
}).nullable();

const ImageTreatmentSchema = z.object({
  style: z.enum([
    'subtle_grade',       // default — minor desaturation + contrast
    'muted_documentary',  // quiet editorial — warmer, more desaturated
    'high_contrast_bw',   // black and white, punchy
    'warm_monochrome',    // grey + warm sepia-lean
    'image_free',         // no image — solid brand flood
    'natural',            // no grading applied
  ]),
  grade: z.object({
    saturation: z.number().min(0).max(2.0).describe('1.0 = original. <1 desaturates. Pop Poster halftones push 1.8+.'),
    contrast: z.number().min(0.5).max(2.5).describe('1.0 = original. Posterised / halftone treatments push 1.8-2.5.'),
    brightness: z.number().min(0.5).max(1.3),
  }),
  gradient_wash: z.object({
    enabled: z.boolean(),
    direction: z.enum(['top_to_bottom', 'bottom_to_top', 'radial_vignette', 'diagonal']),
    intensity: z.number().min(0).max(1).describe('0 = none, 0.7 = moderate, 0.9 = near-solid'),
    color: z.string().describe('Hex colour for the wash — usually brand shadow or black'),
  }).optional(),
  background_flood_color: z.string().optional().describe('Hex — used when style=image_free as the flood, or by duotone/brutalist/landscape modules as a duotone/ground-variant selector (brand.colors.shadow → neutral, brand.colors.primary → accent-mapped)'),
});

const LayoutSchema = z.object({
  text_anchor: z.object({
    x: z.number().min(0).max(1).describe('0-1 of canvas width — left edge of text block'),
    y: z.number().min(0).max(1).describe('0-1 of canvas height — top of text block'),
  }),
  text_align: z.enum(['left', 'center', 'right']),
  text_block_max_width: z.number().min(0.3).max(1).describe('0-1 of canvas width'),
  stacking_order: z.array(z.enum(['eyebrow', 'numeric_callout', 'headline', 'punchline', 'body'])).min(1)
    .describe('Order elements are stacked vertically, top to bottom'),
  variant: z.enum([
    // duotoneEditorial.js
    'duotone_bottom', 'duotone_top', 'duotone_split',
    // storyVariants.js (9:16)
    'story_duotone_hook', 'story_brutalist', 'story_tiktok',
    // landscapeVariants.js (1.91:1)
    'land_editorial_50', 'land_scrim_left', 'land_brutalist_wide',
  ]).optional().describe('Layout variant selector for languages/modules that offer named layouts. Absent → module default.'),
});

const LogoPlanSchema = z.object({
  render: z.boolean(),
  position: z.enum(['top-left', 'top-right', 'top-center', 'bottom-left', 'bottom-right', 'bottom-center']).optional(),
  size_canvas_ratio: z.number().min(0.02).max(0.22).optional().describe('Logo height as fraction of canvas. Most languages use 0.025-0.06; Magazine Cover mastheads push 0.10-0.18.'),
});

const CtaPlanSchema = z.object({
  render: z.boolean(),
  style: z.enum(['pill', 'outline_rect', 'underline', 'hairline_underline', 'chevron', 'type_led_statement']).optional(),
  text: z.string().optional(),
}).nullable();

export const CompositionPlanV2Schema = z.object({
  strategy: z.string().describe('The strategy id from the design language'),
  rationale: z.string().min(20).max(600).describe('2-3 sentences explaining why this strategy fits this content'),
  image_treatment: ImageTreatmentSchema,
  typography: z.object({
    eyebrow: EyebrowBlockSchema,
    numeric_callout: NumericCalloutSchema.describe('A hero numeral. Only used when the strategy is numeric_callout or numeric_brag.'),
    headline: TextBlockSchema,
    punchline: TextBlockOrNull.describe('Reserved — always null. Legacy slot from a retired language; no current designer language emits it.'),
    body: BodyBlockSchema,
  }),
  layout: LayoutSchema,
  logo: LogoPlanSchema,
  cta: CtaPlanSchema,
  wcag_self_check: z.object({
    headline_contrast_approx: z.number().min(1).max(21),
    passes_4_5_1: z.boolean(),
  }),
});

// ── CAROUSEL SCHEMAS ──────────────────────────────────────────────────────
// A carousel card IS a single-frame plan plus {role, index}. The base
// CompositionPlanV2Schema is unchanged — these add on top.
// See CAROUSEL_CONVENTIONS + STEP3_READINESS §1.

export const CardRoleSchema = z.enum(['cover', 'interior', 'cta']);

export const CarouselThemeSchema = z.object({
  palette_lock: z.object({
    ground_primary:  z.string(),                            // hex, default ground
    ground_rotation: z.array(z.string()).optional(),        // brutalist/duotone only
    marker_color:    z.string(),                            // highlight_band colour — locked
  }),
  headline_size_canvas_ratio: z.number().min(0.06).max(0.16),
  campaign_slug: z.string().min(2).max(32).optional(),      // strict content
  page_counter: z.object({
    show:     z.boolean().default(true),
    position: z.enum(['bottom-right', 'top-right']).default('bottom-right'),
  }).optional(),
}).describe(
  'Carousel-level lock — one palette, one type-scale floor/ceiling, ' +
  'one counter position for every card in the set. See CAROUSEL_CONVENTIONS §4.'
);

export const PlanSetV2Schema = z.object({
  design_language_id: z.string(),
  carousel_theme:     CarouselThemeSchema,
  cards: z.array(
    CompositionPlanV2Schema.extend({
      role:  CardRoleSchema,
      index: z.number().int().min(0),
      // Runtime fields populated by the call-site after plan generation.
      // Declared here so zod .parse() doesn't strip them from PlanSetV2.
      image_url: z.string().nullable().optional(),
    })
  )
    .min(3)
    .max(10)
    .refine(cards => cards[0].role === 'cover',
      { message: 'first card must be role=cover' })
    .refine(cards => {
      const last = cards[cards.length - 1];
      return last.role === 'cta' || last.role === 'interior';
    }, { message: 'last card must be role=cta or role=interior (never cover)' })
    .refine(cards => cards.filter(c => c.role === 'cover').length === 1,
      { message: 'exactly one cover card required' })
    .refine(cards => cards.filter(c => c.role === 'cta').length <= 1,
      { message: 'at most one cta card allowed' })
    .refine(cards => {
      const ctaIdx = cards.findIndex(c => c.role === 'cta');
      return ctaIdx === -1 || ctaIdx === cards.length - 1;
    }, { message: 'cta card, when present, must be last' })
    .refine(cards => cards.every((c, i) => c.index === i),
      { message: 'card.index must match array position (0-indexed)' }),
});

// ── ENTRY POINT ────────────────────────────────────────────────────────────

/**
 * Generate a composition plan via Claude Opus 4.7.
 *
 * @param {object} params
 * @param {string} params.designLanguageId
 * @param {string} params.placementId
 * @param {object} params.content               — { headline, body, cta, approved_hook, eyebrow? }
 * @param {string} [params.imageUrl]            — URL of base image (null if image_free)
 * @param {string} [params.imageDescription]    — What's in the image (informs planner's treatment choices)
 * @param {object} [params.brand]               — brand_kit row
 * @param {object} [params.brief]               — brief row for emotional_driver + narrative_arc context
 * @param {string} [params.username]
 */
export async function generateCompositionPlan({
  designLanguageId,
  placementId,
  content,
  imageUrl = null,
  imageDescription = null,
  brand = null,
  brief = null,
  username = null,
  strictContent = false,
  // Round-5 audit (Agent 3 #5): per-call attribution. The composer is
  // 8-12 Opus calls per topic (one per emission); without these tags the
  // run-level cost summary undercounts by potentially the largest portion
  // of Opus spend on a multi-emission topic. Plumbed from renderEmission.
  workspaceRunId = null,
  topicIndex = null,
  anthropicKey = null,
}) {
  const language = getDesignLanguage(designLanguageId);
  if (!language) throw new Error(`Unknown design language: ${designLanguageId}`);
  const placement = getPlacement(placementId);
  if (!placement) throw new Error(`Unknown placement: ${placementId}. Supported: ${SUPPORTED_PLACEMENTS.join(', ')}`);

  // Round-5 audit (Agent 3 #5): per-user key plumbing. Falls back to env.
  const apiKey = anthropicKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY required for composition planner');

  const client = new Anthropic({ apiKey });

  const brandColors = Array.isArray(brand?.colors)
    ? brand.colors.map((c) => (typeof c === 'string' ? c : c?.hex)).filter(Boolean)
    : [];

  const systemPrompt = buildSystemPrompt({ language, placement, strictContent });
  const userMessage = buildUserMessage({ content, imageUrl, imageDescription, brand, brandColors, brief, placement, strictContent });

  const toolInputSchema = zodToJsonSchema(CompositionPlanV2Schema, { $refStrategy: 'none' });
  delete toolInputSchema.$schema;

  const response = await client.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 6000,
    system: systemPrompt,
    messages: [{ role: 'user', content: userMessage }],
    tools: [{
      name: 'compose_plan',
      description: 'Emit the composition plan',
      input_schema: toolInputSchema,
    }],
    tool_choice: { type: 'tool', name: 'compose_plan' },
  });

  const toolUseBlock = response.content.find((b) => b.type === 'tool_use');
  if (!toolUseBlock) throw new Error(`Composition planner: no tool_use (stop_reason=${response.stop_reason})`);

  const raw = toolUseBlock.input;
  if (!raw || Object.keys(raw).length === 0) {
    throw new Error(`Composition planner: empty tool_use (stop_reason=${response.stop_reason}). Raise max_tokens.`);
  }

  // Unwrap if Claude wrapped the plan under a single top-level key
  let unwrapped = raw;
  const rawKeys = Object.keys(raw);
  if (rawKeys.length === 1) {
    const inner = raw[rawKeys[0]];
    if (inner && typeof inner === 'object' && 'strategy' in inner) unwrapped = inner;
  }

  let parsed;
  try {
    parsed = CompositionPlanV2Schema.parse(unwrapped);
  } catch (err) {
    console.error('[compositionPlanner v2] Zod parse failed. Raw:');
    console.error(JSON.stringify(unwrapped, null, 2).slice(0, 2500));
    throw err;
  }

  // Strict content validation — when the caller passes pre-approved copy
  // (legal, compliance, or brand-locked), the planner must not rewrite it.
  // We normalise whitespace and compare; any drift throws. Callers can catch
  // and retry with strictContent=false if they want the creative rewrite.
  if (strictContent) {
    const violations = validateStrictContent(parsed, content);
    if (violations.length) {
      const detail = violations
        .map((v) => `  ${v.field}: got ${JSON.stringify(v.got)} — expected ${JSON.stringify(v.expected)}`)
        .join('\n');
      throw new Error(`Composition planner: strict_content violations\n${detail}`);
    }
  }

  if (response.usage) {
    logCost({
      username: username || 'unknown',
      category: 'anthropic',
      operation: 'composition_plan_v2',
      model: 'claude-opus-4-7',
      input_tokens:                response.usage.input_tokens || 0,
      output_tokens:               response.usage.output_tokens || 0,
      cache_read_input_tokens:     response.usage.cache_read_input_tokens || 0,
      cache_creation_input_tokens: response.usage.cache_creation_input_tokens || 0,
      metadata: {
        workspace_run_id: workspaceRunId,
        topic_index: typeof topicIndex === 'number' ? topicIndex : null,
        design_language_id: designLanguageId,
        placement_id: placementId,
      },
    }).catch(() => {});
  }

  // Round-5 audit (Agent 2 #1, #2): WRITER OVERRIDE. The Writer's
  // chosen `emitted_variant` and `emphasis_run` (verbatim marker word
  // hot-tagged from chosen-hat findings) were silently discarded — the
  // planner re-decided both from scratch. Now: when the brief carries
  // those, they OVERRIDE the planner's choices deterministically.
  // Map Writer-side variant ids to planner-side strategy ids per style.
  const writerVariant = brief?.writer_emitted_variant || null;
  const writerEmphasis = brief?.writer_emphasis_run || null;
  const VARIANT_TO_STRATEGY = {
    // Per-style mapping. Brutalist: variant ids match planner-side
    // strategy ids 1:1 (paper_on_ink etc.). Other styles need a translation
    // table — Writer's per-style enums (e.g. duotone full_bleed) map to
    // planner's strategies (e.g. bottom_lock).
    brutalist: { paper_on_ink: 'paper_on_ink', ink_on_paper: 'ink_on_paper', accent_ground: 'accent_ground', photo_ground_dark: 'photo_ground_dark', photo_ground_paper: 'photo_ground_paper' },
    duotone_editorial: { full_bleed: 'bottom_lock', tight_crop: 'top_headline', wide_negative_space: 'side_strip' },
    quiet_editorial: { paper_dominant: 'centered', rule_line_only: 'top_editorial', split_column: 'serif_accent' },
    magazine_cover_portrait: { portrait_dominant: 'masthead_single', split_portrait_text: 'two_column_dropcap', cover_lockup: 'pull_quote' },
  };
  const mappedStrategy = writerVariant
    ? VARIANT_TO_STRATEGY[language.id]?.[writerVariant] || null
    : null;
  // Apply overrides on top of the parsed plan, preserving any other planner
  // decisions (sizing, padding, etc.).
  const finalPlan = { ...parsed };
  if (mappedStrategy) {
    finalPlan.strategy = mappedStrategy;
  }
  // emphasis_run: replace the planner's invented runs with the Writer's
  // canonical one. Writer's emphasis_run is { word, band_color_role };
  // the renderer's EmphasisRunSchema requires { word, treatment, band_color (HEX) }.
  // Round-6 audit (Agent 2 #1, #7): the previous version emitted
  // { text, band_color_role } — wrong field names → silently dropped by
  // every renderer (`renderHeadlineWithBand` reads emphasis.word + .band_color
  // not .text + .band_color_role). The override was inert. Now: resolve
  // role → hex via brief.writer_palette (passed by renderEmission) or fall
  // back to a brand-color positional lookup.
  if (writerEmphasis?.word) {
    const role = writerEmphasis.band_color_role || 'accent';
    // Resolve role → hex via brief.writer_palette ONLY. NO FALLBACK.
    // brief.writer_palette is built upstream by renderEmission via
    // buildBrandPalette in strict mode — if the brand has no usable
    // palette, the upstream call throws there and the slot is markFailed
    // before we ever get here. So if writer_palette is missing or the
    // role is unresolvable, this is a contract violation by the caller —
    // throw rather than silently substitute.
    const palette = brief?.writer_palette;
    if (!palette || typeof palette !== 'object') {
      throw new Error(`compositionPlanner: writer_emphasis_run was set but brief.writer_palette is missing. Caller must build the palette via buildBrandPalette() and pass it in brief.writer_palette.`);
    }
    if (!palette[role]?.hex) {
      throw new Error(`compositionPlanner: brief.writer_palette has no hex for role "${role}". Brand kit must pin role tags ink/paper/accent (or primary as accent alias) on the Brand Kit Visual tab.`);
    }
    if (!finalPlan.typography) finalPlan.typography = {};
    if (!finalPlan.typography.headline) finalPlan.typography.headline = {};
    finalPlan.typography.headline.emphasis_runs = [{
      word: writerEmphasis.word,
      treatment: 'highlight_band',
      band_color: palette[role].hex,
    }];
  }

  return {
    ...finalPlan,
    // Inject image_url so the template can use it without re-plumbing
    image_url: imageUrl,
    _meta: {
      design_language_id: language.id,
      placement_id: placement.id,
      dimensions: placement.dimensions,
      safe_inset: placement.safe_inset,
      model: 'claude-opus-4-7',
      schema_version: 'v2',
      writer_overrides_applied: {
        strategy: mappedStrategy ? true : false,
        emphasis_run: writerEmphasis?.word ? true : false,
      },
    },
  };
}

// ── STRICT CONTENT VALIDATION ─────────────────────────────────────────────

/**
 * Normalise whitespace for verbatim comparison. Collapses internal whitespace
 * (including an explicit `\n` the LLM may emit for a hard line break) and
 * trims edges. We treat hard breaks as semantically invisible — the user
 * approved the words, not the line-wrap.
 */
function normaliseForCompare(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

/**
 * Returns an array of { field, got, expected } drift records. Empty array = no
 * violations. We only check fields the caller actually supplied on content —
 * if content.body is empty we don't require plan.typography.body to match it.
 *
 * What's checked:
 *   - typography.headline.text MUST equal content.headline (or approved_hook
 *     if headline is absent), verbatim
 *   - typography.body.text MUST equal content.body, verbatim
 *   - cta.text (when rendered) MUST equal content.cta, verbatim
 *
 * What's explicitly NOT checked (still at LLM discretion under strict mode):
 *   - typography.eyebrow.text — eyebrows are editorial labels, not body copy
 *   - typography.punchline.text — punchlines are derivative (they extract from
 *     the headline, so enforcing both would deadlock punchline_break strategy)
 *   - typography.numeric_callout.text — same: extracted, not original
 */
function validateStrictContent(plan, content) {
  const violations = [];

  const sourceHeadline = content?.headline || content?.approved_hook;
  if (sourceHeadline && plan?.typography?.headline?.text) {
    const got = normaliseForCompare(plan.typography.headline.text);
    const expected = normaliseForCompare(sourceHeadline);
    if (got !== expected) {
      violations.push({ field: 'typography.headline.text', got, expected });
    }
  }

  if (content?.body && plan?.typography?.body?.text) {
    const got = normaliseForCompare(plan.typography.body.text);
    const expected = normaliseForCompare(content.body);
    if (got !== expected) {
      violations.push({ field: 'typography.body.text', got, expected });
    }
  }

  if (content?.cta && plan?.cta?.render && plan?.cta?.text) {
    const got = normaliseForCompare(plan.cta.text);
    const expected = normaliseForCompare(content.cta);
    if (got !== expected) {
      violations.push({ field: 'cta.text', got, expected });
    }
  }

  return violations;
}

// ── PROMPT BUILDERS ────────────────────────────────────────────────────────

function buildSystemPrompt({ language, placement, strictContent = false }) {
  const strategyList = language.strategies
    .map((s) => `- **${s.id}**: ${s.description}\n  When to use: ${s.when_to_use}`)
    .join('\n\n');

  return `You are the Composition Planner for Stitch — an editorial art director deciding
how to compose an ad. Your output is a structured JSON plan that a deterministic
HTML renderer will execute via headless Chromium.

═══ CANVAS ═══
Placement: ${placement.description}
Dimensions: ${placement.dimensions.width}×${placement.dimensions.height}px (${placement.aspect_ratio})
Safe inset: top ${placement.safe_inset.top}px · right ${placement.safe_inset.right}px · bottom ${placement.safe_inset.bottom}px · left ${placement.safe_inset.left}px
Platform renders its own CTA: ${placement.platform_renders_cta ? 'YES — set cta.render = false' : 'no'}
Chrome shows avatar: ${placement.chrome_shows_avatar ? 'YES — in-image logo is often redundant' : 'no'}

═══ DESIGN LANGUAGE: ${language.name.toUpperCase()} ═══

${language.planner_system_prompt}

═══ AVAILABLE STRATEGIES ═══
Pick exactly one:

${strategyList}

═══ FONT CONSTRAINT ═══
Only two font families are loaded in the renderer:
- "Inter" — all weights 400-900, supports italic
- "Playfair Display" — weights 400, 700, supports italic

Use ONLY these literal family names in every font_family field. Do not suggest
GT Sectra, Tiempos, Söhne, or any other family — if the language calls for a
serif display, use Playfair Display.

═══ EMPHASIS TREATMENTS ═══
Each headline and punchline can have up to 3 inline emphasis runs. Each run has:
- word: the exact substring to emphasise (case + punctuation must match)
- treatment: one of the following:

  1. italic           — sets font-style italic on that run
  2. bold             — bumps font-weight (provide weight: 800 or 900)
  3. highlight_band   — marker-pen stroke BEHIND the text, sharp corners, slight
                        tilt, extends past text edges. The template picks the
                        band colour based on this language's DNA unless you
                        override band_color. This is an EDITORIAL MOVE — a
                        highlighter mark, not a strikethrough line, not a
                        fully-enclosing pill.
  4. gradient_text    — linear-gradient fill on the text itself
  5. color_only       — override text colour only (supply color)

Rules:
- Max 1 highlight_band per headline (two competes)
- Never combine italic + highlight_band on the same run — pick one
- If you pick highlight_band, specify band_color to ensure the brand colour
  is used (e.g., band_color: '#534AB7' for brand purple)

═══ NUMERIC_CALLOUT vs HEADLINE ═══
When the strategy is 'numeric_callout' or 'numeric_brag', you fill both
typography.numeric_callout AND typography.headline. Rules:

- numeric_callout.text = the hero payoff number (e.g., '$40,000')
- headline.text must preserve the SETUP number if one exists (e.g., '$400')
- headline.text MUST NOT duplicate the hero numeral

CORRECT: numeric_callout='$40,000', headline='The $400 policy that cost one seller.'
WRONG: numeric_callout='$40,000', headline='The $400 policy that cost him $40,000.'
WRONG: numeric_callout='$40,000', headline='The policy that cost him this.'

If the strategy is NOT numeric_callout/numeric_brag, set numeric_callout to null.

═══ PUNCHLINE ═══
typography.punchline is reserved — always set to null. Legacy slot kept only
for schema compatibility.

═══ IMAGE TREATMENT ═══
If the strategy uses a base image, set gradient_wash.enabled = true with
direction usually top_to_bottom and intensity 0.7-0.85 so text below reads
clearly without needing a partial scrim. Use the design language's colour
philosophy for the wash color.

If the strategy is image_free, set image_treatment.style = 'image_free' and
background_flood_color to the brand shadow or a dark brand colour.

When design_language: 'duotone_editorial', you may emit
image_treatment.background_flood_color set to either brand.colors.shadow
(neutral duotone — default) or brand.colors.primary (accent-mapped duotone —
use sparingly, when the hook is about the brand's identity or a bold
statement is warranted). Same rule applies to landscape placements rendered
via the duotone family (layout.variant: 'land_scrim_left' or when landscape
variants otherwise delegate to the duotone module).

═══ HEADLINE LINE BREAKS ═══
Do NOT put explicit \\n in headline.text UNLESS the strategy is
'punchline_break' (which requires exactly one \\n before the punchline spins
out to its own block).

Let Satori's natural wrapping handle line breaks by tuning text_block_max_width
and size_canvas_ratio.

═══ LAYOUT RULES ═══
text_anchor.x and text_anchor.y are 0-1 fractions of canvas. BOTH describe
the TOP-LEFT corner of the text block — text flows DOWNWARD and RIGHTWARD
from this anchor.

- For bottom-heavy layouts (Modernist, Conversational punchline_break):
  anchor_y is typically 0.50-0.65 so the text fills the bottom half.
- For top-anchored layouts (rare): anchor_y 0.05-0.15.
- For Quiet Editorial photo_respect: anchor_y is irrelevant — the template
  places text in a fixed bottom band; set anchor_y = 0.6 as default.
- Keep text inside the safe_inset vertical band (top ${placement.safe_inset.top}px,
  bottom ${placement.safe_inset.bottom}px from edges).
- anchor_x is usually 0.04-0.08 for left-anchored, 0.5 for centred.

stacking_order determines the top-to-bottom order of text elements within the
block. Typical choices:
- numeric_callout: ['eyebrow', 'numeric_callout', 'headline', 'body']
- punchline_break: ['eyebrow', 'headline', 'punchline', 'body']
- Default:         ['eyebrow', 'headline', 'body']

layout.variant (optional) picks a named layout for modules that offer them:
- design_language='duotone_editorial' → 'duotone_bottom' (default) | 'duotone_top' | 'duotone_split'.
  Default to 'duotone_bottom' (classic cover, headline in lower third) unless the
  headline reads better high on the frame ('duotone_top') or benefits from the
  editorial-chapter feel of a centred split ('duotone_split').
- 9:16 placements (Stories/Reels/TikTok) → 'story_duotone_hook' | 'story_brutalist' | 'story_tiktok'.
- 1.91:1 placements (LinkedIn feed, link cards) → 'land_editorial_50' | 'land_scrim_left' | 'land_brutalist_wide'.
Omit layout.variant for languages that don't offer variants — the field is optional.

═══ CTA DECISION ═══
${placement.platform_renders_cta ? 'This placement renders its own CTA — set cta.render = false.' : 'Follow the design language\'s CTA rules for this placement.'}

═══ LOGO DECISION ═══
Follow the design language's render_by_placement rule. Set logo.render true/false
and a sensible position + size_canvas_ratio (usually 0.04-0.06).

═══ WCAG CONTRAST ═══
Estimate the effective headline contrast against its backdrop. If below 4.5:1
flag it. The renderer enforces text shadow as a safety net but aim for 4.5:1+.

═══ OUTPUT ═══
Call the compose_plan tool with a complete plan. Be concrete with sizes, colours,
and positions. Explain your strategy choice in 1-3 sentences.${strictContent ? `

═══ STRICT CONTENT MODE — COPY IS LOCKED ═══
The headline and body fields in the user message are pre-approved legal/brand
copy. You MUST NOT rewrite, paraphrase, shorten, or extend them. The only
permitted changes:
  - Line break insertion via \\n (for the punchline_break strategy only)
  - Character-for-character placement into typography.headline.text and
    typography.body.text

Hard rules in strict mode:
  - typography.headline.text MUST equal content.headline exactly (whitespace-
    normalised). Same for typography.body.text vs content.body, and cta.text
    vs content.cta if cta.render=true.
  - You CAN still add emphasis_runs, pick typography, set colours, choose
    layout, and decide image_treatment — that's your art direction.
  - You CAN still extract a typography.numeric_callout or a typography.punchline
    FROM the headline (additive), but the headline itself stays verbatim.
  - Strategies that fundamentally rewrite copy (e.g., punchline_break where
    the punchline would require dropping words from the headline) are disallowed
    in strict mode. Prefer strategies that preserve the source copy whole.

If the source copy is longer than the language typically holds, do NOT shorten.
Instead tune size_canvas_ratio DOWN and text_block_max_width UP so the words fit.` : ''}`;
}

function buildUserMessage({ content, imageUrl, imageDescription, brand, brandColors, brief, placement, strictContent = false }) {
  // ── SIZING ADVISORY ─────────────────────────────────────────────────────
  // Compute the largest headline/body size_canvas_ratio that would fit the
  // source copy in a reasonable number of lines. Opus uses this as a ceiling
  // — it can plan smaller but should not exceed. Prevents the common failure
  // where the LLM picks an aggressive ratio that overflows on dense copy.
  const advisoryHeadline = (content.headline || content.approved_hook || '').trim();
  const advisoryBody = (content.body || '').trim();
  const canvasW = placement.dimensions.width;
  const canvasH = placement.dimensions.height;

  // Typical headline font: Inter 700 (sans languages) or Playfair 700 (serif).
  // Run the advisory for both and take the more conservative value.
  const headlineSansRatio = advisoryHeadline ? recommendSizeRatio({
    text: advisoryHeadline,
    fontFamily: 'Inter', fontWeight: 700, letterSpacing: '-0.025em',
    canvasWidth: canvasW, canvasHeight: canvasH, textBlockMaxWidthRatio: 0.82, maxLines: 4,
  }) : 0.15;
  const headlineSerifRatio = advisoryHeadline ? recommendSizeRatio({
    text: advisoryHeadline,
    fontFamily: 'Playfair Display', fontWeight: 700, letterSpacing: '-0.01em',
    canvasWidth: canvasW, canvasHeight: canvasH, textBlockMaxWidthRatio: 0.82, maxLines: 4,
  }) : 0.09;
  const headlineCeiling = Math.min(headlineSansRatio, headlineSerifRatio);

  const bodyRatio = advisoryBody ? recommendSizeRatio({
    text: advisoryBody,
    fontFamily: 'Inter', fontWeight: 400, letterSpacing: '0em',
    canvasWidth: canvasW, canvasHeight: canvasH, textBlockMaxWidthRatio: 0.62, maxLines: 8,
  }) : 0.025;

  const isPostShape = !advisoryBody; // post = hook-only; body is carousel territory
  const parts = [
    strictContent ? '═══ STRICT CONTENT MODE — USE HEADLINE + BODY VERBATIM ═══' : null,
    strictContent ? 'Do not rewrite or paraphrase. typography.headline.text and typography.body.text must match the source strings below exactly.' : null,
    strictContent ? '' : null,
    isPostShape ? '═══ POST MODE — HOOK ONLY, NO INVENTED BODY ═══' : null,
    isPostShape ? 'The caller did not supply a body paragraph. This is a single-card POST, not a carousel. Do NOT invent body copy, disclaimers, or subheads. Set typography.body = null. The hook + eyebrow + optional CTA is the entire composition.' : null,
    isPostShape ? '' : null,
    '═══ SIZING ADVISORY ═══',
    `Canvas: ${canvasW}×${canvasH}.`,
    advisoryHeadline ? `Headline: ${advisoryHeadline.length} chars. Recommended headline.size_canvas_ratio ≤ ${headlineCeiling.toFixed(3)} to stay under 4 lines.` : null,
    advisoryBody ? `Body: ${advisoryBody.length} chars. Recommended body.size_canvas_ratio ≤ ${bodyRatio.toFixed(3)} to stay under 8 lines.` : null,
    'The renderer will auto-shrink if you exceed these, but planning at or below the ceiling produces better hierarchy.',
    '',
    '═══ CONTENT ═══',
    `Headline source: ${content.headline || content.approved_hook || '(none)'}`,
    content.body ? `Body: ${content.body}` : null,
    content.cta ? `CTA: ${content.cta}` : null,
    content.eyebrow ? `Eyebrow candidate: ${content.eyebrow}` : null,
    content.approved_hook && content.approved_hook !== content.headline ? `Approved brief hook (creative anchor): ${content.approved_hook}` : null,
    '',
    brief ? '═══ BRIEF ═══' : null,
    brief?.emotional_driver ? `Emotional driver: ${brief.emotional_driver}` : null,
    brief?.narrative_arc ? `Narrative arc: ${brief.narrative_arc}` : null,
    brief?.debono_hat ? `DeBono lens: ${brief.debono_hat}` : null,
    brief?.awareness_stage ? `Awareness: ${brief.awareness_stage}` : null,
    brief ? '' : null,
    '═══ IMAGE ═══',
    imageUrl ? `URL: ${imageUrl}` : 'No image provided (use image_free if the language supports it)',
    imageDescription ? `Description: ${imageDescription}` : null,
    '',
    brand ? '═══ BRAND ═══' : null,
    brand?.brand_name ? `Name: ${brand.brand_name} (DO NOT include this name in any text field — brand comes through design, not copy)` : null,
    brandColors.length ? `Colours (in order from brand kit): ${brandColors.join(', ')}` : null,
    brand ? 'Pick the most SATURATED non-neutral colour as "brand primary" for highlight bands. The brand darkest colour is usually the background/shadow colour for gradient wash.' : null,
    brand?.font_preference?.bias === 'serif-forward'
      ? 'Font bias: serif-forward — prefer Playfair Display for the headline and keep Inter for eyebrow/body.'
      : brand?.font_preference?.bias === 'sans-forward'
      ? 'Font bias: sans-forward — prefer Inter for the headline, use Playfair Display only for a single emphasised word or a numeric callout.'
      : null,
    '',
    'Emit the compose_plan tool call now.',
  ].filter((p) => p !== null);

  return parts.join('\n');
}

export default {
  generateCompositionPlan,
  CompositionPlanV2Schema,
  CardRoleSchema,
  CarouselThemeSchema,
  PlanSetV2Schema,
  SUPPORTED_PLACEMENTS,
  getPlacement,
};
