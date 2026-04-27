/**
 * Design System primitives for the Fichtean Writer.
 *
 * Brand tokens (palette, typography, spacing, icon style) get serialized into
 * a compact ≤500-character summary that's injected into every engine's system
 * prompt — sitting alongside the audience framing section.
 *
 * The full HTML design book is NOT injected here — it's a document for users,
 * too verbose for an LLM prompt. Only the tokens summary flows downstream.
 *
 * The image-generation side (Cohesive Prompt Builder) gets its own version
 * via `buildDesignSystemImagePrompt()` — that one biases prompt language
 * toward the palette + typography + style.
 *
 * Token shape produced by Feature B's /api/brand/design-system endpoint:
 *   {
 *     typography: { families: [{ role, family, weight }], scale: [px, ...] },
 *     colors:     { tokens: [{ role, hex, label }] },     // role: primary | accent | scrim | text | bg | ...
 *     spacing:    { base_unit_px: 8, scale_multipliers: [1, 2, 3, ...] },
 *     icon_style: { style: 'line' | 'filled' | 'duotone', weight: 1.5, corner_radius: 4 },
 *     components: [{ name, html_snippet, usage }]
 *   }
 */

const MAX_PROMPT_CHARS = 500;

/**
 * Compact ≤500-char summary for engine system prompts.
 * Returns '' when tokens are null/empty so the section is a no-op.
 */
export function buildDesignSystemSection(tokens) {
  if (!tokens || typeof tokens !== 'object') return '';

  const palette = (tokens.colors?.tokens || [])
    .map(t => `${t.role}=${t.hex}`)
    .join(', ');

  const fonts = (tokens.typography?.families || [])
    .map(f => `${f.role}=${f.family}`)
    .join(', ');

  const iconStyle = tokens.icon_style
    ? `${tokens.icon_style.style}/${tokens.icon_style.weight ?? 1.5}/r${tokens.icon_style.corner_radius ?? 4}`
    : '';

  const spacing = tokens.spacing?.base_unit_px
    ? `${tokens.spacing.base_unit_px}px-grid`
    : '';

  const parts = [
    palette && `palette: ${palette}`,
    fonts && `fonts: ${fonts}`,
    iconStyle && `icons: ${iconStyle}`,
    spacing && `spacing: ${spacing}`,
  ].filter(Boolean);

  if (parts.length === 0) return '';

  const section = `═══ BRAND DESIGN TOKENS (respect these in every visual choice) ═══
${parts.join(' · ')}
Use the palette names when describing UI elements (e.g. "primary CTA in 'accent' color, eyebrow in 'primary'"). Match the typography roles. Honor the spacing grid in any layout suggestions.`;

  // Hard cap — truncation should never happen with realistic palettes (≤8 colors,
  // ≤4 fonts) but guard anyway. Truncating mid-line is fine for prompts.
  return section.length > MAX_PROMPT_CHARS
    ? section.slice(0, MAX_PROMPT_CHARS - 3) + '...'
    : section;
}

/**
 * Image-generation flavor — biases the AI image prompt toward the brand
 * palette + style without locking the photographic content. Returns a short
 * descriptor that the Cohesive Prompt Builder appends to the prompt.
 */
export function buildDesignSystemImagePrompt(tokens) {
  if (!tokens || typeof tokens !== 'object') return '';

  const primary = tokens.colors?.tokens?.find(t => t.role === 'primary')?.hex;
  const accent = tokens.colors?.tokens?.find(t => t.role === 'accent')?.hex;
  const scrim = tokens.colors?.tokens?.find(t => t.role === 'scrim')?.hex;
  const moodHints = [primary, accent, scrim].filter(Boolean);

  if (moodHints.length === 0) return '';

  return `Color grade should resonate with brand palette: ${moodHints.join(', ')}. Avoid colors that clash with this palette in dominant areas.`;
}

/**
 * Used by the design-system-generation endpoint to validate Claude's output.
 * Re-exported here so tests + endpoint share one source of truth.
 */
export const COLOR_ROLES = ['primary', 'accent', 'scrim', 'text', 'bg', 'muted', 'success', 'warning', 'error'];
export const FONT_ROLES = ['display', 'body', 'mono'];
export const ICON_STYLES = ['line', 'filled', 'duotone'];

export default { buildDesignSystemSection, buildDesignSystemImagePrompt, COLOR_ROLES, FONT_ROLES, ICON_STYLES };
