/**
 * Comic Mode — Comic panel grid compositing and camera path animation.
 *
 * Pipeline: Generate individual panel images → composite into grid → animate camera
 * through panels → apply per-panel effects → join with transitions.
 *
 * Used by: ffmpegProcessor.js (camera animation), Shorts Builder Step 5 (pipeline)
 */

import sharp from 'sharp';

// ─── GRID LAYOUTS — VERTICAL (9:16, under 3 min) ─────────────────────────────

export const COMIC_GRID_VERTICAL = {
  grid_2x2: {
    name: 'Standard 2×2',
    panels: 4,
    desc: 'Equal panels. Default for most pages.',
    output_size: { width: 1080, height: 1920 },
    panel_positions: [
      { id: 'top_left',     x: 20,  y: 80,  w: 520, h: 860 },
      { id: 'top_right',    x: 560, y: 80,  w: 520, h: 860 },
      { id: 'bottom_left',  x: 20,  y: 960, w: 520, h: 860 },
      { id: 'bottom_right', x: 560, y: 960, w: 520, h: 860 },
    ],
  },
  wide_top: {
    name: 'Wide Top + Two Bottom',
    panels: 3,
    desc: 'One wide establishing panel on top, two narrower panels below. Good for opening pages.',
    output_size: { width: 1080, height: 1920 },
    panel_positions: [
      { id: 'top_wide',     x: 20,  y: 80,  w: 1040, h: 500 },
      { id: 'bottom_left',  x: 20,  y: 600, w: 520,  h: 500 },
      { id: 'bottom_right', x: 560, y: 600, w: 520,  h: 500 },
    ],
  },
  wide_bottom: {
    name: 'Two Top + Wide Bottom',
    panels: 3,
    desc: 'Two panels on top, one wide reveal panel below. Good for climax pages.',
    output_size: { width: 1080, height: 1920 },
    panel_positions: [
      { id: 'top_left',     x: 20,  y: 80,  w: 520, h: 500 },
      { id: 'top_right',    x: 560, y: 80,  w: 520, h: 500 },
      { id: 'bottom_wide',  x: 20,  y: 600, w: 1040, h: 500 },
    ],
  },
  single_splash: {
    name: 'Splash Page',
    panels: 1,
    desc: 'One full-bleed image filling the entire frame. For maximum impact moments.',
    output_size: { width: 1080, height: 1920 },
    panel_positions: [
      { id: 'splash', x: 0, y: 0, w: 1080, h: 1920 },
    ],
  },
  vertical_stack: {
    name: 'Vertical Stack (3 panels)',
    panels: 3,
    desc: 'Three horizontal panels stacked vertically. Good for sequential action.',
    output_size: { width: 1080, height: 1920 },
    panel_positions: [
      { id: 'top',    x: 20,  y: 80,   w: 1040, h: 560 },
      { id: 'middle', x: 20,  y: 660,  w: 1040, h: 560 },
      { id: 'bottom', x: 20,  y: 1240, w: 1040, h: 560 },
    ],
  },
};

// ─── GRID LAYOUTS — LANDSCAPE (16:9, over 3 min) ─────────────────────────────

export const COMIC_GRID_LANDSCAPE = {
  grid_2x2: {
    name: 'Standard 2×2',
    panels: 4,
    desc: 'Equal panels. Default for most pages.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'top_left',     x: 20,  y: 20,  w: 930, h: 510 },
      { id: 'top_right',    x: 970, y: 20,  w: 930, h: 510 },
      { id: 'bottom_left',  x: 20,  y: 550, w: 930, h: 510 },
      { id: 'bottom_right', x: 970, y: 550, w: 930, h: 510 },
    ],
  },
  wide_top: {
    name: 'Wide Top + Two Bottom',
    panels: 3,
    desc: 'One wide establishing panel on top, two narrower panels below.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'top_wide',     x: 20,  y: 20,  w: 1880, h: 400 },
      { id: 'bottom_left',  x: 20,  y: 440, w: 930,  h: 620 },
      { id: 'bottom_right', x: 970, y: 440, w: 930,  h: 620 },
    ],
  },
  wide_bottom: {
    name: 'Two Top + Wide Bottom',
    panels: 3,
    desc: 'Two panels on top, one wide reveal panel below.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'top_left',     x: 20,  y: 20,  w: 930,  h: 400 },
      { id: 'top_right',    x: 970, y: 20,  w: 930,  h: 400 },
      { id: 'bottom_wide',  x: 20,  y: 440, w: 1880, h: 620 },
    ],
  },
  single_splash: {
    name: 'Splash Page',
    panels: 1,
    desc: 'One full-bleed image filling the entire frame.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'splash', x: 0, y: 0, w: 1920, h: 1080 },
    ],
  },
  strip_horizontal: {
    name: 'Cinematic Strip (3 panels)',
    panels: 3,
    desc: 'Three panels in a row — landscape-specific. Cinematic sequence.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'left',   x: 20,  y: 100, w: 620, h: 880 },
      { id: 'center', x: 650, y: 100, w: 620, h: 880 },
      { id: 'right',  x: 1280, y: 100, w: 620, h: 880 },
    ],
  },
  vertical_stack: {
    name: 'Vertical Stack (3 panels)',
    panels: 3,
    desc: 'Three panels stacked vertically in landscape frame.',
    output_size: { width: 1920, height: 1080 },
    panel_positions: [
      { id: 'top',    x: 200, y: 20,  w: 1520, h: 330 },
      { id: 'middle', x: 200, y: 365, w: 1520, h: 330 },
      { id: 'bottom', x: 200, y: 710, w: 1520, h: 330 },
    ],
  },
};

// ─── GRID HELPER ──────────────────────────────────────────────────────────────

/**
 * Get grid layout by key and format.
 * @param {string} layoutKey - 'grid_2x2', 'wide_top', etc.
 * @param {boolean} isLandscape - true for 16:9, false for 9:16
 * @returns {{ output_size, panel_positions, panels, name, desc }}
 */
export function getGridLayout(layoutKey, isLandscape = false) {
  const grids = isLandscape ? COMIC_GRID_LANDSCAPE : COMIC_GRID_VERTICAL;
  const layout = grids[layoutKey];
  if (!layout) {
    // Fallback to 2x2
    return grids.grid_2x2;
  }
  return layout;
}

/**
 * Get the image generation dimensions for panel images based on format.
 * Panels are generated at a standard size then resized to fit the grid.
 */
export function getPanelImageSize(isLandscape = false) {
  if (isLandscape) {
    return { width: 1024, height: 576 }; // 16:9 panels
  }
  return { width: 1024, height: 1024 }; // Square panels for vertical grids
}

// ─── COMIC BORDER CONFIG ──────────────────────────────────────────────────────

export const COMIC_BORDER_STYLES = {
  solid: {
    name: 'Clean Solid',
    desc: 'Sharp clean borders — modern graphic novel',
    width: 8,
    color: '#0a0a0a',
    radius: 0,
  },
  thick: {
    name: 'Thick Bold',
    desc: 'Heavy bold borders — classic comic book',
    width: 14,
    color: '#000000',
    radius: 0,
  },
  thin: {
    name: 'Thin Elegant',
    desc: 'Thin refined borders — prestige comic',
    width: 4,
    color: '#1a1a1a',
    radius: 0,
  },
  rounded: {
    name: 'Rounded',
    desc: 'Rounded corner panels — softer, modern feel',
    width: 8,
    color: '#0a0a0a',
    radius: 16,
  },
  glow_blue: {
    name: 'Blue Glow',
    desc: 'Neon blue glowing borders — sci-fi, tech',
    width: 6,
    color: '#00aaff',
    radius: 4,
  },
  glow_red: {
    name: 'Red Glow',
    desc: 'Neon red glowing borders — horror, danger',
    width: 6,
    color: '#ff2200',
    radius: 4,
  },
};

// ─── CAMERA PATHS ─────────────────────────────────────────────────────────────

export const COMIC_CAMERA_PATHS = {
  z_pattern: {
    name: 'Z-Pattern (reading order)',
    desc: 'Top-left → Top-right → Bottom-left → Bottom-right',
    getPath: (layout) => layout.panel_positions.map(p => p.id),
    feel: 'Natural reading flow. Best for sequential storytelling.',
  },
  zigzag: {
    name: 'Zig-Zag',
    desc: 'Top-left → Top-right → Bottom-right → Bottom-left (diagonal cross)',
    getPath: (layout) => {
      const ids = layout.panel_positions.map(p => p.id);
      if (ids.length === 4) return [ids[0], ids[1], ids[3], ids[2]]; // Swap bottom pair
      return ids;
    },
    feel: 'Dynamic, unexpected. Good for reveals where panel 3 is the twist.',
  },
  spiral_in: {
    name: 'Spiral Inward',
    desc: 'Clockwise spiral — top-left → top-right → bottom-right → bottom-left',
    getPath: (layout) => {
      const ids = layout.panel_positions.map(p => p.id);
      if (ids.length === 4) return [ids[0], ids[1], ids[3], ids[2]]; // CW spiral
      return ids;
    },
    feel: 'Closing in. Good for horror and conspiracy.',
  },
  focus_reveal: {
    name: 'Focus Reveal',
    desc: 'Starts zoomed out (full grid visible), then zooms into each panel',
    getPath: (layout) => ['overview', ...layout.panel_positions.map(p => p.id)],
    feel: 'Establishes the full page first, then deep-dives.',
    hasOverview: true,
  },
  climax_hold: {
    name: 'Climax Hold',
    desc: 'Panels 1-3 fast, final panel slow with dramatic zoom',
    getPath: (layout) => layout.panel_positions.map((p, i, arr) =>
      i === arr.length - 1 ? `${p.id}_slow` : p.id
    ),
    feel: 'The final panel is the payoff. Rush to it, then let it breathe.',
  },
};

// ─── PANEL-TO-PANEL TRANSITIONS ───────────────────────────────────────────────

export const COMIC_PANEL_TRANSITIONS = {
  // ── Motion-based ──
  pan_slide: {
    name: 'Pan Slide',
    desc: 'Camera pans from one panel to the next — smooth, cinematic',
    xfade: 'smoothleft',
    duration: 0.4,
  },
  whip_to_next: {
    name: 'Whip to Next',
    desc: 'Fast whip across the border into the next panel — high energy',
    xfade: 'hblur',
    duration: 0.2,
  },
  zoom_out_in: {
    name: 'Zoom Out/In',
    desc: 'Zoom out to show the full grid briefly, then zoom into next panel',
    xfade: 'zoomin',
    duration: 0.5,
  },

  // ── Effect-based ──
  flash_transition: {
    name: 'Flash Transition',
    desc: 'White/red flash on the border line, cut to next panel',
    xfade: 'fadewhite',
    duration: 0.15,
  },
  ink_spread: {
    name: 'Ink Spread',
    desc: 'Dark ink bleeds from the panel edges before revealing the next panel',
    xfade: 'fadeblack',
    duration: 0.3,
  },
  page_tear: {
    name: 'Page Tear',
    desc: 'The current panel tears away revealing the next — dramatic, horror',
    xfade: 'wipeleft',
    duration: 0.3,
  },

  // ── Comic-specific ──
  action_line_burst: {
    name: 'Action Line Burst',
    desc: 'Manga-style action/speed lines radiate from the center between panels',
    xfade: 'radial',
    duration: 0.25,
  },
  panel_crack: {
    name: 'Panel Crack',
    desc: 'The border between panels cracks/shatters before transitioning',
    xfade: 'pixelize',
    duration: 0.3,
  },
  hard_cut: {
    name: 'Hard Cut',
    desc: 'Instant switch between panels — most powerful sparingly',
    xfade: null,
    duration: 0,
  },
};

// ─── COMIC VISUAL STYLE MODIFIERS ─────────────────────────────────────────────

export const COMIC_STYLE_MODIFIERS = {
  noir_comic: {
    name: 'Noir Comic',
    prompt: 'High contrast black and white ink style, heavy shadows, thick outlines, noir graphic novel aesthetic, chiaroscuro lighting',
    niches: ['crime_mystery', 'conspiracy', 'history_era'],
  },
  horror_manga: {
    name: 'Horror Manga',
    prompt: 'Japanese horror manga style, fine detailed linework, unsettling expressions, body horror, stark black and white with heavy inking',
    niches: ['horror_creepy', 'paranormal_ufo'],
  },
  dark_graphic_novel: {
    name: 'Dark Graphic Novel',
    prompt: 'Painted graphic novel style, muted desaturated palette, realistic proportions with dramatic lighting, cinematic composition, prestige comic quality',
    niches: ['crime_mystery', 'psychology', 'history_era'],
  },
  retro_pulp: {
    name: 'Retro Pulp',
    prompt: 'Vintage pulp comic book style, bold saturated colors, halftone dot patterns, dramatic poses, 1950s-60s aesthetic, newsprint texture',
    niches: ['conspiracy', 'space_cosmos', 'history_era'],
  },
  modern_cinematic: {
    name: 'Modern Cinematic',
    prompt: 'Hyper-realistic comic art, cinematic color grading applied to illustrated panels, movie-storyboard quality, dramatic depth of field',
    niches: ['ai_tech_news', 'business_startup', 'sports'],
  },
  watercolor_dark: {
    name: 'Dark Watercolor',
    prompt: 'Dark watercolor illustration style, bleeding edges, atmospheric washes, unsettling beauty, wet on wet technique',
    niches: ['paranormal_ufo', 'psychology', 'animals_nature'],
  },
};

/**
 * Get suggested comic style for a niche.
 */
export function suggestComicStyle(niche) {
  for (const [key, style] of Object.entries(COMIC_STYLE_MODIFIERS)) {
    if (style.niches.includes(niche)) return key;
  }
  return 'dark_graphic_novel'; // Safe default
}

// ─── GRID COMPOSITOR ──────────────────────────────────────────────────────────

/**
 * Composite panel images into a comic grid page using Sharp.
 *
 * @param {Buffer[]} panelImageBuffers - Array of image buffers (one per panel)
 * @param {string} layoutKey - Grid layout key ('grid_2x2', 'wide_top', etc.)
 * @param {object} options
 * @param {boolean} options.isLandscape - true for 16:9, false for 9:16
 * @param {string} options.borderStyle - Border style key from COMIC_BORDER_STYLES
 * @param {string} options.background - Background color (default '#111111')
 * @returns {Promise<Buffer>} PNG buffer of the composited grid
 */
export async function compositeComicPage(panelImageBuffers, layoutKey, options = {}) {
  const {
    isLandscape = false,
    borderStyle = 'solid',
    background = '#111111',
  } = options;

  const layout = getGridLayout(layoutKey, isLandscape);
  const border = COMIC_BORDER_STYLES[borderStyle] || COMIC_BORDER_STYLES.solid;
  const { output_size, panel_positions } = layout;

  // Create base canvas
  const canvas = sharp({
    create: {
      width: output_size.width,
      height: output_size.height,
      channels: 4,
      background: background,
    },
  });

  // Build overlays — resize each panel image to fit its grid position
  const overlays = [];
  const panelCount = Math.min(panelImageBuffers.length, panel_positions.length);

  for (let i = 0; i < panelCount; i++) {
    const pos = panel_positions[i];
    const innerW = pos.w - (border.width * 2);
    const innerH = pos.h - (border.width * 2);

    if (innerW <= 0 || innerH <= 0) continue;

    // Resize panel image to fit within the border
    const resized = await sharp(panelImageBuffers[i])
      .resize(innerW, innerH, { fit: 'cover', position: 'center' })
      .png()
      .toBuffer();

    overlays.push({
      input: resized,
      left: pos.x + border.width,
      top: pos.y + border.width,
    });
  }

  // Draw borders as colored rectangles behind the panels
  // Sharp doesn't have a drawRect — we create border overlays as colored buffers
  for (let i = 0; i < panelCount; i++) {
    const pos = panel_positions[i];

    // Create a solid-color border rectangle
    const borderBuf = await sharp({
      create: {
        width: pos.w,
        height: pos.h,
        channels: 4,
        background: border.color,
      },
    }).png().toBuffer();

    // Insert border BEFORE the panel image (panel goes on top)
    overlays.unshift({
      input: borderBuf,
      left: pos.x,
      top: pos.y,
    });
  }

  return canvas.composite(overlays).png().toBuffer();
}

/**
 * Download an image from URL and return as Buffer.
 */
export async function downloadImageBuffer(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to download image: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// ─── PAGE STRUCTURE HELPERS ───────────────────────────────────────────────────

/**
 * Suggest grid layouts for a sequence of comic pages based on beat types.
 * Returns an array of layout keys.
 */
export function suggestPageLayouts(beatTypes) {
  const layouts = [];

  for (let i = 0; i < beatTypes.length; i++) {
    const beat = beatTypes[i];

    switch (beat) {
      case 'hook':
        layouts.push('wide_top'); // Striking establishing visual
        break;
      case 'context':
        layouts.push('grid_2x2'); // Multiple context details
        break;
      case 'escalation_1':
      case 'escalation_2':
        layouts.push('grid_2x2'); // Evidence stacking
        break;
      case 'escalation_3':
        layouts.push('vertical_stack'); // Sequential action
        break;
      case 'escalation_4':
        layouts.push('grid_2x2');
        break;
      case 'climax':
        layouts.push('wide_bottom'); // Big reveal panel at bottom
        break;
      case 'kicker':
        layouts.push('single_splash'); // Full impact
        break;
      case 're_hook':
        layouts.push('wide_top'); // New thread introduction
        break;
      default:
        layouts.push('grid_2x2');
    }
  }

  return layouts;
}

/**
 * Calculate how many panel images are needed for a page layout.
 */
export function getPanelCount(layoutKey) {
  const layout = COMIC_GRID_VERTICAL[layoutKey] || COMIC_GRID_LANDSCAPE[layoutKey];
  return layout ? layout.panels : 4;
}
