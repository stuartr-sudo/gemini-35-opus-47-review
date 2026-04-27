/**
 * postImageGenerator — generates the background hero image for a social post
 * via Nano Banana 2 (FAL), uploads to Supabase, returns a stable URL.
 *
 * The output is a single 1024×1024 (square) source image. Downstream renderers
 * crop/scale it per placement during composition.
 *
 * Returns null on any failure.
 */

import { uploadUrlToSupabase } from './pipelineHelpers.js';
import { logCost } from './costLogger.js';

const FAL_MODEL = 'fal-ai/nano-banana-2';
const POLL_INTERVAL_MS = 2000;
// Round-7 audit Agent 2 R7-18: bumped 30 → 60 (= 120s ceiling at 2s
// poll interval). Nano-banana-2 typically completes in 5-15s but tail
// latencies up to 90s exist; previous 60s ceiling produced ~5-10% fail
// rate on 10+ FAL calls (significant on a 2-topic E2E with 10 calls).
const MAX_POLLS = 60;

/**
 * @param {object} params
 * @param {string} params.prompt    — Image generation prompt from postsProductionEngine
 * @param {string} params.falKey    — FAL API key
 * @param {object} params.supabase  — Supabase client (service role)
 * @param {string} [params.username] — for cost logging
 * @param {string} [params.imageSize='square_hd'] — FAL size preset
 * @returns {Promise<string|null>} Public Supabase URL of the uploaded image, or null
 */
export async function generatePostBackgroundImage({
  prompt,
  falKey,
  supabase,
  username,
  imageSize = 'square_hd',
}) {
  if (!prompt) return null;
  if (!falKey) return null;

  // Submit to FAL queue
  const submitRes = await fetch(`https://queue.fal.run/${FAL_MODEL}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      image_size: imageSize,
      num_images: 1,
    }),
  });

  if (!submitRes.ok) {
    console.warn('[postImageGenerator] FAL submit failed:', submitRes.status);
    return null;
  }

  const submitData = await submitRes.json();

  // Sync result returned immediately — handle the rare case
  if (submitData.images?.[0]?.url) {
    const falUrl = submitData.images[0].url;
    // Round-6 audit (Agent 3 #14): drop .catch(() => falUrl) fallback —
    // FAL CDN URLs expire 24h. Throwing here lets the caller markFailed
    // and the post becomes a needs_review row instead of a 24h time bomb.
    const stored = await uploadUrlToSupabase(falUrl, supabase, 'posts');
    if (username) {
      logCost({ username, category: 'fal', operation: 'post_bg_image', model: 'nano-banana-2', metadata: { image_count: 1 } }).catch(() => {});
    }
    return stored;
  }

  const requestId = submitData.request_id;
  if (!requestId) {
    console.warn('[postImageGenerator] no request_id returned by FAL');
    return null;
  }

  // Poll for completion
  let falUrl = null;
  for (let i = 0; i < MAX_POLLS; i++) {
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
    const statusRes = await fetch(
      `https://queue.fal.run/${FAL_MODEL}/requests/${requestId}/status`,
      { headers: { Authorization: `Key ${falKey}` } },
    );
    const statusData = await statusRes.json();
    if (statusData.status === 'COMPLETED') {
      const resultRes = await fetch(
        `https://queue.fal.run/${FAL_MODEL}/requests/${requestId}`,
        { headers: { Authorization: `Key ${falKey}` } },
      );
      const resultData = await resultRes.json();
      falUrl = resultData.images?.[0]?.url || null;
      break;
    }
    if (statusData.status === 'FAILED') {
      console.warn('[postImageGenerator] FAL job failed');
      return null;
    }
  }

  if (!falUrl) {
    console.warn('[postImageGenerator] FAL polling timed out');
    return null;
  }

  if (username) {
    logCost({ username, category: 'fal', operation: 'post_bg_image', model: 'nano-banana-2', metadata: { image_count: 1 } }).catch(() => {});
  }

  // Upload to Supabase (FAL CDN expires in 24h). Round-6 audit (Agent 3
  // #14): no .catch fallback — let the caller fail the row visibly.
  const stored = await uploadUrlToSupabase(falUrl, supabase, 'posts');
  return stored;
}

export default { generatePostBackgroundImage };
