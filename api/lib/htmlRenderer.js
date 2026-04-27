/**
 * HTML Renderer — Playwright wrapper for rendering HTML/CSS to PNG.
 *
 * This is Layer 3 of the Stitch compositor pipeline:
 *   briefGenerator → compositionPlanner → htmlRenderer
 *
 * Takes fully-assembled HTML (from a template + plan + brand kit) and returns
 * a PNG buffer. The caller is responsible for assembling the HTML — this module
 * only handles the render.
 *
 * Browser lifecycle: a single Chromium instance is kept alive across calls
 * (warm browser pool of 1). Each render gets a fresh browser context — context
 * creation is cheap, browser launch is expensive (~2s). This gives us sub-second
 * subsequent renders while keeping memory usage bounded.
 *
 * Deployment note: requires the Playwright Chromium binary. On Fly.io the
 * Dockerfile should install `@sparticuz/chromium` or use
 * `mcr.microsoft.com/playwright:v1.59.1-jammy` as the base image.
 */

import { chromium } from 'playwright';

// ─── BROWSER POOL ──────────────────────────────────────────────────────────
// One Chromium process, shared across calls. Launched lazily on first use.
// Re-launched if the process dies (e.g., after an OOM).

let _browser = null;
let _browserPromise = null;

async function getBrowser() {
  if (_browser && _browser.isConnected()) return _browser;
  if (_browserPromise) return _browserPromise;

  _browserPromise = chromium.launch({
    headless: true,
    // --no-sandbox and --disable-setuid-sandbox are required for Docker/Fly.
    // --disable-dev-shm-usage avoids crashes from /dev/shm tiny in containers.
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  }).then((browser) => {
    _browser = browser;
    browser.on('disconnected', () => {
      _browser = null;
      _browserPromise = null;
    });
    return browser;
  }).catch((err) => {
    _browserPromise = null;
    throw err;
  });

  return _browserPromise;
}

/**
 * Explicitly close the browser pool. Useful for graceful shutdown or tests.
 * Production code rarely needs to call this — let the pool live for the
 * lifetime of the Node process.
 */
export async function closeBrowser() {
  if (_browser) {
    await _browser.close().catch(() => {});
    _browser = null;
    _browserPromise = null;
  }
}

// ─── RENDER ENTRY POINT ────────────────────────────────────────────────────

/**
 * Render an HTML document to a PNG buffer.
 *
 * @param {object} params
 * @param {string} params.html                — Complete HTML document (include <head> with fonts + <body> with content)
 * @param {number} params.width               — Viewport + screenshot width in px
 * @param {number} params.height              — Viewport + screenshot height in px
 * @param {number} [params.deviceScaleFactor] — 1 (default), 2 for retina output
 * @param {number} [params.waitAfterLoadMs]   — Extra wait after networkidle for fonts/images (default 400ms)
 * @param {number} [params.timeoutMs]         — Overall render timeout (default 30s)
 * @param {boolean} [params.omitBackground]   — Transparent page background (default false — opaque)
 * @returns {Promise<{ pngBuffer: Buffer, width: number, height: number, renderMs: number }>}
 */
export async function render({
  html,
  width,
  height,
  deviceScaleFactor = 1,
  waitAfterLoadMs = 400,
  timeoutMs = 30000,
  omitBackground = false,
}) {
  if (!html) throw new Error('htmlRenderer: html is required');
  if (!width || !height) throw new Error('htmlRenderer: width and height are required');

  const start = Date.now();
  const browser = await getBrowser();

  // Fresh context per render — isolates cookies, cache, and any runtime state.
  // Context creation is ~50ms so this is cheap relative to the render itself.
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
    // Reduce animation noise during screenshot
    reducedMotion: 'reduce',
  });

  let page;
  try {
    page = await context.newPage();

    // setContent waits for the initial load by default. waitUntil: 'networkidle'
    // ensures images and Google Fonts finish loading before we screenshot.
    await page.setContent(html, {
      waitUntil: 'networkidle',
      timeout: timeoutMs,
    });

    // Additional settle time for async font/image painting.
    if (waitAfterLoadMs > 0) {
      await page.waitForTimeout(waitAfterLoadMs);
    }

    const pngBuffer = await page.screenshot({
      type: 'png',
      fullPage: false, // capture just the viewport
      omitBackground,
    });

    return {
      pngBuffer,
      width,
      height,
      renderMs: Date.now() - start,
    };
  } finally {
    // Close page + context, keep browser alive for reuse.
    if (page) await page.close().catch(() => {});
    await context.close().catch(() => {});
  }
}

/**
 * Render many HTML documents in parallel. Uses a concurrency cap to avoid
 * spawning too many pages at once (each page costs ~50MB of RAM).
 *
 * Useful for: carousel slides (render 8 at once), multi-placement variations
 * of an ad (render 3 platforms at once).
 *
 * @param {Array} jobs — Array of render param objects (same shape as render())
 * @param {number} [concurrency=4] — Max pages running simultaneously
 * @returns {Promise<Array<{ pngBuffer, width, height, renderMs } | { error }>>}
 */
export async function renderBatch(jobs, concurrency = 4) {
  const results = new Array(jobs.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= jobs.length) return;
      try {
        results[idx] = await render(jobs[idx]);
      } catch (err) {
        results[idx] = { error: err.message };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

// ─── UTILITY: font + CSS variable block builder ────────────────────────────
// Convenience helper for templates — returns the <head> fragment for a brand
// kit. Templates compose this with their own styles.

/**
 * Build a <head> CSS block with Google Fonts + brand CSS custom properties.
 *
 * @param {object} brandKit — { colors: [{role, hex}] | [hex], fonts: [{family, url?, weight, style}] }
 * @param {object} [options]
 * @param {Array<string>} [options.googleFonts] — Extra Google Fonts families to load (e.g. ["Inter:wght@400..900", "Playfair Display:ital,wght@0,700;1,700"])
 * @returns {string} HTML <head> fragment
 */
export function buildHeadFragment(brandKit = {}, options = {}) {
  // Default font load matches the Claude Code design tool's
  // `Social Post Templates.html` so canonical templates render with
  // the exact typefaces the design canvas was authored against.
  // Inter + Playfair Display kept loaded as fallbacks for legacy templates
  // that haven't been updated to Archivo/Fraunces.
  const googleFonts = options.googleFonts || [
    'Archivo:wght@400;500;600;700;800;900',
    'Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,700;0,9..144,900;1,9..144,400;1,9..144,700',
    'JetBrains+Mono:wght@400;500;700',
    'Inter:wght@400;500;600;700;800;900',
    'Playfair+Display:ital,wght@0,400;0,700;1,400;1,700',
  ];

  const googleFontsLink = googleFonts.length
    ? `<link rel="preconnect" href="https://fonts.googleapis.com">
       <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
       <link href="https://fonts.googleapis.com/css2?${googleFonts.map((f) => `family=${f}`).join('&')}&display=swap" rel="stylesheet">`
    : '';

  // Normalise brand colours — array of {role, hex} OR array of hex strings
  const colorEntries = (brandKit.colors || [])
    .map((c, i) => {
      const hex = typeof c === 'string' ? c : c?.hex;
      const role = typeof c === 'string' ? `color-${i}` : (c?.role || `color-${i}`);
      return hex ? `--brand-${role}: ${hex};` : null;
    })
    .filter(Boolean);

  // @font-face for custom brand fonts (URL-based). Google Fonts loaded above.
  const customFontFaces = (brandKit.fonts || [])
    .filter((f) => f.url)
    .map((f) => `
      @font-face {
        font-family: '${f.family}';
        src: url('${f.url}') format('${f.format || 'woff2'}');
        font-weight: ${f.weight || 400};
        font-style: ${f.style || 'normal'};
        font-display: swap;
      }`)
    .join('\n');

  return `
${googleFontsLink}
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { margin: 0; padding: 0; }
  :root {
    ${colorEntries.join('\n    ')}
  }
  ${customFontFaces}
</style>`;
}

export default { render, renderBatch, closeBrowser, buildHeadFragment };
