/**
 * Server-side generation helpers for the autonomous article-to-video pipeline.
 * These call external AI APIs directly and handle all polling internally.
 */

import { generateImageV2, animateImageV2 } from './mediaGenerator.js';

const WAVESPEED_BASE = 'https://api.wavespeed.ai/api/v3';
const FAL_BASE = 'https://queue.fal.run';

// ---------------------------------------------------------------------------
// Niche-aware SFX ambient prompts
// ---------------------------------------------------------------------------

const NICHE_SFX_PROMPTS = {
  ai_tech_news: 'subtle digital ambiance, soft electronic hum, futuristic data center atmosphere',
  finance_money: 'soft professional office ambiance, muted urban background, subtle corporate atmosphere',
  motivation: 'gentle inspirational ambiance, soft uplifting tones, warm atmospheric pad',
  horror_creepy: 'eerie ambient tension, low rumble, distant unsettling creaks',
  history_era: 'soft historical ambiance, gentle wind, subtle old-world atmosphere',
  crime_mystery: 'tense investigative ambiance, subtle suspense tones, muted city night sounds',
  science_nature: 'gentle nature ambiance, soft lab environment, subtle wonder tones',
  dating_relationships: 'warm intimate ambiance, soft cafe atmosphere, gentle romantic tones',
  fitness_health: 'energetic gym ambiance, soft motivational pulse, active environment sounds',
  gaming: 'retro digital ambiance, soft arcade tones, electronic game atmosphere',
  conspiracy: 'dark mysterious ambiance, low tension hum, unsettling surveillance tones',
  business_startup: 'modern workspace ambiance, soft startup energy, professional focus tones',
  food_cooking: 'warm kitchen ambiance, gentle sizzle, cozy culinary atmosphere',
  travel: 'ambient world sounds, soft airport atmosphere, gentle exotic tones',
  psychology: 'calm analytical ambiance, soft thoughtful tones, subtle clinical atmosphere',
  space_cosmos: 'deep space ambiance, cosmic hum, vast ethereal atmosphere',
  animals_nature: 'natural wildlife ambiance, gentle forest sounds, outdoor atmosphere',
  sports: 'stadium crowd ambiance, athletic energy, competitive atmosphere tones',
  education: 'soft academic ambiance, quiet library atmosphere, gentle study tones',
  paranormal_ufo: 'eerie otherworldly ambiance, strange frequencies, unsettling extraterrestrial atmosphere',
};

export function buildSfxPrompt(niche) {
  return NICHE_SFX_PROMPTS[niche] || 'subtle cinematic ambiance, gentle atmospheric background';
}

// Default negative prompt for image generation (models that support it)
const DEFAULT_NEGATIVE_PROMPT = 'blurry, distorted, low quality, watermark, text artifacts, extra limbs, deformed, duplicate, cropped';

// FAL video APIs accept '4s', '6s', or '8s' — clamp and format
function falDuration(seconds) {
  const n = Number(seconds) || 5;
  if (n <= 5) return '4s';
  if (n <= 7) return '6s';
  return '8s';
}

// ---------------------------------------------------------------------------
// Internal polling utilities
// ---------------------------------------------------------------------------

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function pollWavespeedRequest(requestId, apiKey, maxRetries = 60, delayMs = 3000) {
  const deadline = Date.now() + 300_000; // 5 minute absolute timeout
  for (let i = 0; i < maxRetries; i++) {
    const res = await fetch(`${WAVESPEED_BASE}/predictions/${requestId}/result`, {
      headers: { 'Authorization': `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      if (Date.now() > deadline) throw new Error(`Wavespeed poll timeout after 5 minutes [${requestId}]`);
      await sleep(delayMs);
      continue;
    }

    const data = await res.json();
    const status = data.status || data.data?.status;
    const outputs = data.outputs || data.data?.outputs;

    if (status === 'completed' && outputs?.[0]) return outputs[0];
    if (status === 'failed') throw new Error(`Wavespeed job failed: ${data.error || 'unknown'}`);

    if (Date.now() > deadline) throw new Error(`Wavespeed poll timeout after 5 minutes [${requestId}]`);
    await sleep(delayMs);
  }
  throw new Error('Wavespeed polling timeout');
}

export async function pollFalQueue(requestIdOrUrl, model, falKey, maxRetries = 120, delayMs = 2000) {
  // FAL queue API (verified via curl against live API 2026-03-29):
  //   Status:  GET {base}/{model}/requests/{id}/status   → { status, queue_position, ... }
  //   Result:  GET {base}/{model}/requests/{id}           → model output (images, video, etc.)
  //   NOTE:    /requests/{id}/response returns 405 — do NOT use it despite docs saying otherwise.
  //
  // FAL queue submission returns:
  //   response_url = .../requests/{id}          (use for fetching result)
  //   status_url   = .../requests/{id}/status   (use for polling status)
  //
  // Strategy: poll /status until COMPLETED, then GET the bare /requests/{id} for result.

  let statusUrl, resultUrl;
  if (requestIdOrUrl.startsWith('http')) {
    // Full URL passed — could be response_url or status_url.
    // Normalize: strip /status suffix if present to get the base request URL.
    const base = requestIdOrUrl.replace(/\/status\/?$/, '');
    statusUrl = `${base}/status`;
    resultUrl = base;
  } else {
    // Just a request_id — construct from model path
    const base = `${FAL_BASE}/${model}/requests/${requestIdOrUrl}`;
    statusUrl = `${base}/status`;
    resultUrl = base;
  }

  console.log(`[pollFalQueue] Polling: status=${statusUrl.slice(0, 100)}`);

  // Absolute timeout: derived from poll params, min 5 min, max 10 min
  const computedMs = Math.min(maxRetries * delayMs, 600_000);
  const deadline = Date.now() + Math.max(computedMs, 300_000);
  for (let i = 0; i < maxRetries; i++) {
    const res = await fetch(statusUrl, {
      headers: {
        'Authorization': `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      if (i === 0) { const body = await res.text(); console.warn(`[pollFalQueue] Poll ${i}: HTTP ${res.status} body=${body.slice(0, 200)} url=${statusUrl}`); }
      else if (i % 10 === 0) console.warn(`[pollFalQueue] Poll ${i}: HTTP ${res.status} for ${statusUrl.slice(0, 80)}...`);
      if (Date.now() > deadline) throw new Error(`FAL poll timeout after 5 minutes [${requestIdOrUrl.slice?.(0, 60) || model}]`);
      await sleep(delayMs);
      continue;
    }

    const data = await res.json();
    const status = data.status;
    if (i === 0 || i % 10 === 0) console.log(`[pollFalQueue] Poll ${i}: status=${status || 'none'} queue_pos=${data.queue_position ?? 'n/a'}`);

    if (status === 'COMPLETED') {
      // Fetch the actual result from the bare request URL (retry on transient 5xx)
      for (let attempt = 0; attempt < 3; attempt++) {
        const resultRes = await fetch(resultUrl, {
          headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
        });
        if (resultRes.ok) return resultRes.json();
        if (resultRes.status < 500 || attempt === 2) {
          throw new Error(`FAL result fetch failed: HTTP ${resultRes.status}`);
        }
        console.warn(`[pollFalQueue] Result fetch attempt ${attempt + 1} got ${resultRes.status}, retrying...`);
        await sleep(2000);
      }
    }
    if (status === 'FAILED') throw new Error(`FAL job failed: ${data.error || 'unknown'}`);

    if (Date.now() > deadline) throw new Error(`FAL poll timeout after 5 minutes [${model}]`);
    await sleep(delayMs);
  }
  throw new Error('FAL queue polling timeout');
}

// ---------------------------------------------------------------------------
// Upload a URL's content to Supabase storage
// ---------------------------------------------------------------------------

/**
 * Lightweight image buffer validation (no external dependencies).
 * Throws if the buffer is likely a blank, corrupt, or error image.
 */
function validateImageBuffer(buffer) {
  // Check 1: Minimum size — blank/error images are typically < 5KB
  if (buffer.length < 5120) {
    throw new Error(`Image too small (${buffer.length} bytes) — likely blank or error placeholder`);
  }

  // Check 2: Entropy — sample the second half of the buffer (past headers)
  // and reject if >90% of sampled bytes are the same value (solid color)
  const sampleStart = Math.floor(buffer.length * 0.5);
  const sampleEnd = Math.min(sampleStart + 2048, buffer.length);
  const sample = buffer.slice(sampleStart, sampleEnd);

  if (sample.length >= 256) {
    const freq = new Map();
    for (let i = 0; i < sample.length; i++) {
      freq.set(sample[i], (freq.get(sample[i]) || 0) + 1);
    }
    const maxFreq = Math.max(...freq.values());
    const uniformity = maxFreq / sample.length;
    if (uniformity > 0.90) {
      throw new Error(`Image appears blank — ${(uniformity * 100).toFixed(0)}% uniform pixel data`);
    }
  }
}

export async function uploadUrlToSupabase(url, supabase, folder = 'pipeline') {
  // Round-6 audit (Agent 3 #14): the previous version returned the
  // original FAL CDN URL on upload failure (line 196, 224, 233). FAL CDN
  // URLs expire within 24h (CLAUDE.md gotcha #1) — persisting them into
  // workspace_run_outputs.image_url silently broke every post 24h after
  // creation. Now: throw on upload failure so the caller can mark the
  // row failed; only return null when the upstream fetch genuinely
  // returned no body. Validation errors still re-throw (existing behaviour).
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`uploadUrlToSupabase: source fetch ${response.status} for ${url.slice(0, 200)}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    // Detect extension from content-type first, then fall back to URL extension
    const urlExt = url.split('?')[0].split('.').pop()?.toLowerCase();
    const ext = contentType.includes('mp4') ? 'mp4'
      : contentType.includes('webm') ? 'webm'
      : contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg'
      : contentType.includes('png') ? 'png'
      : contentType.includes('wav') ? 'wav'
      : contentType.includes('flac') ? 'flac'
      : contentType.includes('mpeg') && !contentType.includes('video') ? 'mp3'
      : contentType.includes('video') ? 'mp4'
      : ['mp4', 'webm', 'mov'].includes(urlExt) ? urlExt
      : folder.includes('final') || folder.includes('video') ? 'mp4'
      : 'mp3';

    // Validate image quality before uploading (skip video/audio)
    const isImage = ext === 'jpg' || ext === 'png';
    if (isImage) {
      validateImageBuffer(buffer);
    }

    const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const bucket = ext === 'mp4' || ext === 'webm' ? 'videos' : 'media';

    const { error } = await supabase.storage.from(bucket).upload(fileName, buffer, { contentType, upsert: false });
    if (error) {
      throw new Error(`uploadUrlToSupabase: storage upload failed: ${error.message}`);
    }

    const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(fileName);
    return publicUrl;
  } catch (err) {
    // Re-throw validation errors so withRetry() can catch and retry generation
    if (err.message?.includes('Image too small') || err.message?.includes('Image appears blank')) {
      throw err;
    }
    // Re-throw upload + fetch failures so callers can markFailed instead
    // of silently persisting an expiring CDN URL. Round-6 fix.
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Prompt enhancement for pipeline image generation
// ---------------------------------------------------------------------------

/**
 * Append quality tokens to a pipeline image prompt based on context.
 * Keeps suffix short to avoid diluting the main prompt. Deduplicates.
 *
 * @param {string} prompt - the base visual prompt
 * @param {string} [sceneRole] - 'hook', 'cta', 'solution', 'proof', etc.
 * @param {string} [model] - image model identifier
 * @returns {string} enhanced prompt
 */
export function enhancePromptForPipeline(prompt, sceneRole, model) {
  const lowerPrompt = prompt.toLowerCase();
  const tokens = [];

  if (!lowerPrompt.includes('high quality')) tokens.push('high quality');
  if (!lowerPrompt.includes('detailed')) tokens.push('detailed');

  // Photorealistic models get sharpness tokens
  const photoModels = ['fal_seedream', 'fal_kling_img', 'fal_imagen4'];
  if (photoModels.includes(model)) {
    if (!lowerPrompt.includes('sharp focus')) tokens.push('sharp focus');
    if (!lowerPrompt.includes('professional')) tokens.push('professional photograph');
  }

  // Product showcase scenes get studio tokens
  if (sceneRole === 'solution' || sceneRole === 'proof') {
    if (!lowerPrompt.includes('studio lighting')) tokens.push('studio lighting');
  }

  if (tokens.length === 0) return prompt;
  return `${prompt}, ${tokens.join(', ')}`;
}

// ---------------------------------------------------------------------------
// Smart model routing by scene role (opt-in via model_preferences.smart_routing)
// ---------------------------------------------------------------------------

/**
 * Select the optimal image generation model for a scene based on its role.
 * Only activates when template.model_preferences.smart_routing is truthy.
 *
 * @param {string} sceneRole - 'hook', 'cta', 'point', 'step', 'solution', 'proof', etc.
 * @param {object} modelPrefs - template.model_preferences
 * @param {Array} loraConfigs - resolved LoRA configs
 * @returns {string|undefined} model identifier
 */
export function selectModelForScene(sceneRole, modelPrefs, loraConfigs) {
  if (!modelPrefs?.smart_routing) return modelPrefs?.image_model;

  const hasLoras = loraConfigs?.length > 0;
  const preferred = modelPrefs?.image_model;

  // LoRAs constrain model choice — Wan 2.2 LoRAs need fal_wan22_t2i, all others use fal_flux
  if (hasLoras) {
    const hasWan22 = loraConfigs.some(c => c.transformer);
    return hasWan22 ? 'fal_wan22_t2i' : 'fal_flux';
  }

  switch (sceneRole) {
    case 'hook':
      return preferred || 'fal_seedream';
    case 'cta':
      return 'fal_ideogram';
    case 'solution':
    case 'proof':
      return preferred || 'fal_seedream';
    case 'point':
    case 'step':
    case 'comparison':
      return preferred || 'fal_flux';
    default:
      return preferred;
  }
}

// ---------------------------------------------------------------------------
// Generate a single image from a text prompt
// ---------------------------------------------------------------------------

/**
 * @param {string} prompt
 * @param {string} aspectRatio - '9:16' | '1:1' | '16:9'
 * @param {object} keys - { wavespeedKey, falKey }
 * @param {object} supabase - Supabase client
 * @param {string} [model] - 'wavespeed' | 'fal_seedream' | 'fal_flux' | 'fal_imagen4' | 'fal_kling_img' | 'fal_grok' | 'fal_ideogram'
 * @param {object|object[]} [loraConfig] - Single { triggerWord, loraUrl, scale } or array of them for stacking
 * @returns {Promise<string>} public image URL
 */
export async function generateImage(prompt, aspectRatio, keys, supabase, model, loraConfig = null) {
  const loraConfigs = !loraConfig ? [] : Array.isArray(loraConfig) ? loraConfig : [loraConfig];
  const hasLoras = loraConfigs.length > 0;
  const lorasPayload = loraConfigs.filter(c => c.loraUrl).map(c => {
    const entry = { path: c.loraUrl, scale: c.scale ?? 1.0 };
    if (c.transformer) entry.transformer = c.transformer;
    return entry;
  });

  // Prepend trigger words
  const triggerPrefix = loraConfigs.map(c => c.triggerWord).filter(Boolean).join(', ');
  const finalPrompt = triggerPrefix ? `${triggerPrefix}, ${prompt}` : prompt;

  // Resolve model key (matches original routing logic)
  let modelKey = model;
  if (!modelKey) {
    if (hasLoras) {
      const hasWan22 = loraConfigs.some(c => c.transformer);
      modelKey = hasWan22 ? 'fal_wan22_t2i' : 'fal_flux';
    } else if (keys.wavespeedKey) {
      modelKey = 'wavespeed';
    } else {
      modelKey = 'fal_seedream';
    }
  }

  return generateImageV2(modelKey, finalPrompt, aspectRatio, keys, supabase, {
    loras: lorasPayload,
    originalAspectRatio: aspectRatio,
  });
}

// ---------------------------------------------------------------------------
// Animate an image into a short video clip
// ---------------------------------------------------------------------------

/**
 * @param {string} imageUrl - public URL of the source image
 * @param {string} motionPrompt - description of desired motion
 * @param {string} aspectRatio - '9:16' | '1:1' | '16:9'
 * @param {number} durationSeconds - 3-5
 * @param {object} keys - { wavespeedKey, falKey }
 * @param {object} supabase
 * @param {string} [model] - 'wavespeed_wan' | 'fal_kling' | 'fal_hailuo' | 'fal_veo3' | 'fal_veo2' | 'fal_kling_v3' | 'fal_kling_o3' | 'fal_wan25' | 'fal_wan_pro' | 'fal_pixverse'
 * @returns {Promise<string>} public video URL
 */
export async function animateImage(imageUrl, motionPrompt, aspectRatio, durationSeconds = 5, keys, supabase, model, loraConfigs = []) {
  let modelKey = model;
  if (!modelKey) {
    modelKey = keys.wavespeedKey ? 'wavespeed_wan' : 'fal_kling';
  }

  const lorasPayload = (loraConfigs || []).filter(c => c.loraUrl).map(c => ({
    loraUrl: c.loraUrl,
    scale: Math.min(c.scale ?? 0.7, 0.8),
  }));

  return animateImageV2(modelKey, imageUrl, motionPrompt, aspectRatio, durationSeconds, keys, supabase, {
    loras: lorasPayload,
  });
}

// ---------------------------------------------------------------------------
// Assemble a faceless short: video clips + voiceover + background music
// ---------------------------------------------------------------------------

/**
 * Assembles a faceless short video from scene clips, voiceover, and music.
 * Unlike concatVideos() which mixes video-embedded audio with music, this
 * function discards scene clip audio and mixes voiceover (100%) + music (15%).
 *
 * @param {string[]} videoUrls - Ordered list of scene clip URLs
 * @param {string} voiceoverUrl - Voiceover narration audio URL
 * @param {string|null} musicUrl - Optional background music URL
 * @param {string} falKey
 * @param {object} supabase
 * @param {number[]} [clipDurations] - Actual duration of each clip in seconds
 * @returns {Promise<string>} Public URL of the assembled video
 */
export async function assembleShort(videoUrls, voiceoverUrl, musicUrl, falKey, supabase, clipDurations = [], musicVolume = 0.15, ttsDuration = null, sfxUrl = null, sfxVolume = 0.3, sfxTracks = null, musicEvents = null) {
  if (!falKey) throw new Error('falKey required for short assembly');
  if (!videoUrls?.length) throw new Error('No video clips to assemble');
  // voiceoverUrl is optional — music-only or ambient shorts work without narration

  // Build tracks for fal-ai/ffmpeg-api/compose using actual clip durations
  let runningTimestamp = 0;
  const videoKeyframes = videoUrls.map((url, i) => {
    const durationMs = (clipDurations[i] || 8) * 1000; // default 8s if unknown
    const kf = { url, timestamp: runningTimestamp, duration: durationMs, audio: false };
    runningTimestamp += durationMs;
    return kf;
  });
  // Master duration: TTS duration if provided, otherwise sum of clips
  const totalDurationMs = ttsDuration
    ? Math.ceil(ttsDuration * 1000)
    : runningTimestamp;

  const tracks = [
    { id: 'video', type: 'video', keyframes: videoKeyframes },
  ];

  // Add voiceover track if provided
  if (voiceoverUrl) {
    tracks.push({ id: 'voiceover', type: 'audio', keyframes: [{ url: voiceoverUrl, timestamp: 0, duration: totalDurationMs }] });
  }

  if (musicUrl) {
    // Build music keyframes with volume automation from music events
    const musicKeyframes = [];
    if (musicEvents && musicEvents.length > 0) {
      const sorted = [...musicEvents].sort((a, b) => a.time - b.time);
      let lastEnd = 0;
      for (const event of sorted) {
        const t = Math.round(event.time * 1000);
        if (t > lastEnd) musicKeyframes.push({ url: musicUrl, timestamp: lastEnd, duration: t - lastEnd, volume: musicVolume });
        switch (event.action) {
          case 'dropout':
            musicKeyframes.push({ url: musicUrl, timestamp: t, duration: 1000, volume: 0 });
            lastEnd = t + 1000; break;
          case 'riser':
            musicKeyframes.push({ url: musicUrl, timestamp: t, duration: 2000, volume: Math.min(musicVolume * 1.8, 0.30) });
            lastEnd = t + 2000; break;
          case 'bass_drop':
            musicKeyframes.push({ url: musicUrl, timestamp: t, duration: 300, volume: 0 });
            musicKeyframes.push({ url: musicUrl, timestamp: t + 300, duration: 700, volume: Math.min(musicVolume * 2, 0.35) });
            lastEnd = t + 1000; break;
          case 'duck': case 'texture_change':
            musicKeyframes.push({ url: musicUrl, timestamp: t, duration: 1000, volume: 0.05 });
            lastEnd = t + 1000; break;
          default: lastEnd = t;
        }
      }
      if (lastEnd < totalDurationMs) musicKeyframes.push({ url: musicUrl, timestamp: lastEnd, duration: totalDurationMs - lastEnd, volume: musicVolume });
      console.log(`[assembleShort] Music volume automation: ${musicKeyframes.length} keyframes from ${musicEvents.length} events`);
    } else {
      musicKeyframes.push({ url: musicUrl, timestamp: 0, duration: totalDurationMs, volume: musicVolume });
    }
    tracks.push({ id: 'music', type: 'audio', keyframes: musicKeyframes });
  }

  // Per-beat SFX tracks (new production engine) — each positioned at the correct timestamp
  if (sfxTracks && sfxTracks.length > 0) {
    sfxTracks.forEach((sfx, i) => {
      tracks.push({
        id: `sfx_${i}`,
        type: 'audio',
        keyframes: [{
          url: sfx.url,
          timestamp: (sfx.offset || 0) * 1000,
          duration: (sfx.duration || 4) * 1000,
          volume: sfxVolume,
        }],
      });
    });
    console.log(`[assembleShort] Added ${sfxTracks.length} positioned SFX tracks`);
  } else if (sfxUrl) {
    // Legacy: single SFX track spanning the whole video
    tracks.push({ id: 'sfx', type: 'audio', keyframes: [{ url: sfxUrl, timestamp: 0, duration: totalDurationMs, volume: sfxVolume }] });
  }

  const totalDurationSec = totalDurationMs / 1000;
  console.log(`[assembleShort] Assembling ${videoUrls.length} clips (total ${totalDurationSec}s) + voiceover${musicUrl ? ` + music (vol=${musicVolume})` : ''}${sfxUrl ? ` + sfx (vol=${sfxVolume})` : ''}`);

  const res = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/compose`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks, duration: totalDurationSec }),
  });

  if (!res.ok) throw new Error(`FAL ffmpeg short assembly failed: ${await res.text()}`);
  const queueData = await res.json();

  const output = await pollFalQueue(queueData.response_url, 'fal-ai/ffmpeg-api/compose', falKey, 120, 3000);
  const videoUrl = output?.video_url || output?.video?.url || output?.output_url;
  if (!videoUrl) throw new Error('No video URL from FFmpeg short assembly');

  return await uploadUrlToSupabase(videoUrl, supabase, 'pipeline/finals');
}

// ---------------------------------------------------------------------------
// Assemble carousel video (no voiceover required)
// ---------------------------------------------------------------------------

/**
 * Stitches carousel slide videos into a single video.
 * Unlike assembleShort(), voiceover is not required.
 */
export async function assembleCarouselVideo(videoUrls, falKey, supabase, clipDurations = [], musicUrl = null, musicVolume = 0.15) {
  if (!falKey) throw new Error('falKey required for carousel assembly');
  if (!videoUrls?.length) throw new Error('No video clips to assemble');

  let runningTimestamp = 0;
  const videoKeyframes = videoUrls.map((url, i) => {
    const durationMs = (clipDurations[i] || 5) * 1000;
    const kf = { url, timestamp: runningTimestamp, duration: durationMs, audio: true };
    runningTimestamp += durationMs;
    return kf;
  });
  const totalDurationMs = runningTimestamp;

  const tracks = [
    { id: 'video', type: 'video', keyframes: videoKeyframes },
  ];

  if (musicUrl) {
    tracks.push({ id: 'music', type: 'audio', keyframes: [{ url: musicUrl, timestamp: 0, duration: totalDurationMs, volume: musicVolume }] });
  }

  const totalDurationSec = totalDurationMs / 1000;
  console.log(`[assembleCarouselVideo] Assembling ${videoUrls.length} clips (total ${totalDurationSec}s)${musicUrl ? ` + music` : ''}`);

  const res = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/compose`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks, duration: totalDurationSec }),
  });

  if (!res.ok) throw new Error(`FAL ffmpeg carousel assembly failed: ${await res.text()}`);
  const queueData = await res.json();

  const output = await pollFalQueue(queueData.response_url, 'fal-ai/ffmpeg-api/compose', falKey, 120, 3000);
  const videoUrl = output?.video_url || output?.video?.url || output?.output_url;
  if (!videoUrl) throw new Error('No video URL from FFmpeg carousel assembly');

  return await uploadUrlToSupabase(videoUrl, supabase, 'pipeline/finals');
}

// ---------------------------------------------------------------------------
// Assemble a slideshow from static images (no AI video generation)
// ---------------------------------------------------------------------------

export async function assembleCarouselSlideshow(imageUrls, falKey, supabase, slideDuration = 3, audioUrl = null, musicUrl = null) {
  if (!falKey) throw new Error('falKey required for slideshow assembly');
  if (!imageUrls?.length) throw new Error('No images for slideshow');

  let runningTimestamp = 0;
  const videoKeyframes = imageUrls.map((url) => {
    const durationMs = slideDuration * 1000;
    const kf = { url, timestamp: runningTimestamp, duration: durationMs };
    runningTimestamp += durationMs;
    return kf;
  });
  const totalDurationSec = runningTimestamp / 1000;
  const totalDurationMs = runningTimestamp;

  const tracks = [
    { id: 'images', type: 'image', keyframes: videoKeyframes },
  ];

  // Add voiceover audio track if provided
  if (audioUrl) {
    tracks.push({ id: 'voiceover', type: 'audio', keyframes: [{ url: audioUrl, timestamp: 0, duration: totalDurationMs }] });
    console.log(`[assembleCarouselSlideshow] Adding voiceover audio track`);
  }

  // Add background music track if provided (reduced volume when voiceover is present)
  if (musicUrl) {
    const musicVolume = audioUrl ? 0.15 : 0.5;
    tracks.push({ id: 'music', type: 'audio', keyframes: [{ url: musicUrl, timestamp: 0, duration: totalDurationMs, volume: musicVolume }] });
    console.log(`[assembleCarouselSlideshow] Adding music track (volume=${musicVolume})`);
  }

  const audioInfo = [audioUrl && 'voiceover', musicUrl && 'music'].filter(Boolean).join(' + ');
  console.log(`[assembleCarouselSlideshow] Assembling ${imageUrls.length} images (${slideDuration}s each, total ${totalDurationSec}s)${audioInfo ? ` + ${audioInfo}` : ''}`);

  const res = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/compose`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks, duration: totalDurationSec }),
  });

  if (!res.ok) throw new Error(`FAL ffmpeg slideshow assembly failed: ${await res.text()}`);
  const queueData = await res.json();

  const output = await pollFalQueue(queueData.response_url, 'fal-ai/ffmpeg-api/compose', falKey, 120, 3000);
  const videoUrl = output?.video_url || output?.video?.url || output?.output_url;
  if (!videoUrl) throw new Error('No video URL from FFmpeg slideshow assembly');

  return await uploadUrlToSupabase(videoUrl, supabase, 'pipeline/finals');
}

// ---------------------------------------------------------------------------
// Extract the first frame from a video clip
// ---------------------------------------------------------------------------

/**
 * Extracts the first frame of a video clip via the fal.ai FFMPEG API.
 * Returns a publicly accessible image URL.
 *
 * @param {string} videoUrl - public URL of the source video
 * @param {string} falKey
 * @returns {Promise<string>} image URL of the extracted frame
 */
export async function extractFirstFrame(videoUrl, falKey) {
  if (!falKey) throw new Error('falKey required for frame extraction');

  console.log('[extractFirstFrame] Extracting first frame...');
  const body = { video_url: videoUrl, frame_type: 'first' };
  const submitRes = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/extract-frame`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!submitRes.ok) throw new Error(`extractFirstFrame submit failed: ${submitRes.status}`);
  const queueData = await submitRes.json();

  // Some FAL endpoints return the result directly; others require polling
  if (queueData.images?.[0]?.url) return queueData.images[0].url;

  const result = await pollFalQueue(queueData.response_url || queueData.request_id, 'fal-ai/ffmpeg-api/extract-frame', falKey, 30, 2000);
  const imageUrl = result?.images?.[0]?.url || result?.image?.url;
  if (!imageUrl) throw new Error('extractFirstFrame returned no image URL');
  console.log('[extractFirstFrame] Done:', imageUrl);
  return imageUrl;
}

// ---------------------------------------------------------------------------
// Generate background music
// ---------------------------------------------------------------------------

/**
 * Build a rich music prompt from a framework's music config or mood label.
 * ElevenLabs handles detailed descriptions well — give it genre, instruments, feel.
 *
 * @param {object|string} musicConfig - framework.music object or a mood string
 * @param {string} [category] - framework category ('story' | 'fast_paced')
 * @returns {string} Rich music prompt
 */
export function buildMusicPrompt(musicConfig, category = 'story') {
  // If it's a full music config object (from expanded framework)
  if (musicConfig && typeof musicConfig === 'object' && musicConfig.moodProgression) {
    return `${musicConfig.moodProgression}. Instrumental only, no vocals.`;
  }

  // String mood label — expand it
  const mood = typeof musicConfig === 'string' ? musicConfig : '';
  if (!mood) return 'Cinematic background music with soft dynamics, instrumental only';

  const paceHint = category === 'fast_paced'
    ? 'driving rhythm, energetic pace, punchy transitions'
    : 'flowing dynamics, natural builds and releases, smooth transitions';

  return `${mood}. Instrumental only, no vocals. ${paceHint}. Suitable as background music under narration.`;
}

/**
 * @param {string} moodPrompt - e.g. 'upbeat energetic background music'
 * @param {number} durationSeconds
 * @param {object} keys - { falKey }
 * @param {object} supabase
 * @param {string} [model] - 'elevenlabs' | 'minimax' | 'fal_lyria2' | 'suno'
 * @returns {Promise<string>} public audio URL
 */
export async function generateMusic(moodPrompt, durationSeconds = 30, keys, supabase, model = 'elevenlabs') {
  if (!keys.falKey) return null; // music is optional — don't block pipeline

  const clampedDuration = Math.max(5, Math.min(150, durationSeconds));

  try {
    // --- ElevenLabs Music (duration-aware via music_length_ms) ---
    if (model === 'elevenlabs') {
      const musicLengthMs = Math.max(3000, Math.min(600000, Math.round(clampedDuration * 1000)));
      console.log(`[generateMusic] ElevenLabs Music: ${musicLengthMs}ms, prompt: ${moodPrompt.slice(0, 80)}...`);
      const res = await fetch(`${FAL_BASE}/fal-ai/elevenlabs/music`, {
        method: 'POST',
        headers: { 'Authorization': `Key ${keys.falKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: moodPrompt.slice(0, 300),
          music_length_ms: musicLengthMs,
          force_instrumental: true,
          output_format: 'mp3_44100_128',
        }),
      });
      if (!res.ok) {
        console.warn('[pipelineHelpers] ElevenLabs Music gen failed, skipping:', await res.text());
        return null;
      }
      const queueData = await res.json();
      if (!queueData.request_id && !queueData.response_url) return null;
      const output = await pollFalQueue(
        queueData.response_url || queueData.request_id,
        'fal-ai/elevenlabs/music',
        keys.falKey,
        180,
        4000
      );
      const audioUrl = output?.audio?.url;
      if (!audioUrl) return null;
      return await uploadUrlToSupabase(audioUrl, supabase, 'pipeline/audio');
    }

    // --- MiniMax Music V2 ---
    if (model === 'minimax') {
      const res = await fetch(`${FAL_BASE}/fal-ai/minimax-music/v2`, {
        method: 'POST',
        headers: { 'Authorization': `Key ${keys.falKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: moodPrompt.slice(0, 300),
          lyrics_prompt: '[Instrumental]',
        }),
      });
      if (!res.ok) { console.warn('[pipelineHelpers] MiniMax Music gen failed, skipping:', await res.text()); return null; }
      const queueData = await res.json();
      if (!queueData.request_id) return null;
      const output = await pollFalQueue(queueData.response_url || queueData.request_id, 'fal-ai/minimax-music/v2', keys.falKey, 120, 3000);
      const audioUrl = output?.audio?.url;
      if (!audioUrl) return null;
      return await uploadUrlToSupabase(audioUrl, supabase, 'pipeline/audio');
    }

    // --- Lyria 2 (Google) via FAL (default) ---
    if (model === 'fal_lyria2') {
      const res = await fetch(`${FAL_BASE}/fal-ai/lyria2`, {
        method: 'POST',
        headers: { 'Authorization': `Key ${keys.falKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `[Instrumental] ${moodPrompt.slice(0, 280)}`, duration: clampedDuration }),
      });
      if (!res.ok) { console.warn('[pipelineHelpers] Lyria 2 Music gen failed, skipping:', await res.text()); return null; }
      const queueData = await res.json();
      if (!queueData.request_id) return null;
      const output = await pollFalQueue(queueData.response_url || queueData.request_id, 'fal-ai/lyria2', keys.falKey, 120, 3000);
      const audioUrl = output?.audio?.url;
      if (!audioUrl) return null;
      return await uploadUrlToSupabase(audioUrl, supabase, 'pipeline/audio');
    }

    // --- Suno V4 via FAL ---
    if (model === 'suno') {
      const sunoDuration = Math.max(10, Math.min(240, clampedDuration));
      console.log(`[generateMusic] Suno V4: ${sunoDuration}s, prompt: ${moodPrompt.slice(0, 80)}...`);
      const res = await fetch(`${FAL_BASE}/fal-ai/suno/v4`, {
        method: 'POST',
        headers: { 'Authorization': `Key ${keys.falKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `[Instrumental] ${moodPrompt.slice(0, 280)}`,
          duration: sunoDuration,
          make_instrumental: true,
        }),
      });
      if (!res.ok) {
        console.warn('[pipelineHelpers] Suno Music gen failed, falling back to ElevenLabs:', await res.text());
        return generateMusic(moodPrompt, durationSeconds, keys, supabase, 'elevenlabs');
      }
      const queueData = await res.json();
      if (!queueData.request_id) {
        console.warn('[pipelineHelpers] Suno returned no request_id, falling back to ElevenLabs');
        return generateMusic(moodPrompt, durationSeconds, keys, supabase, 'elevenlabs');
      }
      const output = await pollFalQueue(queueData.response_url || queueData.request_id, 'fal-ai/suno/v4', keys.falKey, 180, 3000);
      const audioUrl = output?.audio?.url || output?.audio_url || output?.output?.url;
      if (!audioUrl) {
        console.warn('[pipelineHelpers] Suno returned no audio URL, falling back to ElevenLabs');
        return generateMusic(moodPrompt, durationSeconds, keys, supabase, 'elevenlabs');
      }
      return await uploadUrlToSupabase(audioUrl, supabase, 'pipeline/audio');
    }

    // No other music models — Lyria 2, MiniMax, ElevenLabs, and Suno are supported
    console.warn('[pipelineHelpers] Unknown music model, skipping');
    return null;
  } catch (err) {
    console.warn('[pipelineHelpers] Music poll failed, skipping:', err.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sound effect generation (ElevenLabs SFX V2 via FAL)
// ---------------------------------------------------------------------------

export async function generateSoundEffect(prompt, durationSeconds, falKey, supabase) {
  const clampedDuration = Math.max(1, Math.min(22, durationSeconds));

  console.log(`[generateSoundEffect] Generating SFX: "${prompt.slice(0, 80)}..." (${clampedDuration}s)`);

  const res = await fetch(`${FAL_BASE}/fal-ai/elevenlabs/sound-effects/v2`, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: prompt.slice(0, 300),
      duration_seconds: clampedDuration,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`SFX submit failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const queueData = await res.json();
  const requestIdOrUrl = queueData.response_url || queueData.request_id;
  if (!requestIdOrUrl) throw new Error('SFX submit returned no request_id');

  const result = await pollFalQueue(requestIdOrUrl, 'fal-ai/elevenlabs/sound-effects/v2', falKey, 30, 3000);

  const audioUrl = result?.audio?.url || result?.output?.url || result?.url;
  if (!audioUrl) throw new Error('SFX result has no audio URL');

  const permanentUrl = await uploadUrlToSupabase(audioUrl, supabase, 'pipeline/audio');
  console.log(`[generateSoundEffect] SFX uploaded: ${permanentUrl}`);
  return permanentUrl;
}

// ---------------------------------------------------------------------------
// Extract the last frame from a video clip (for scene-to-scene continuity)
// ---------------------------------------------------------------------------

/**
 * Extracts the last frame of a video clip via the fal.ai FFMPEG API.
 * Returns a publicly accessible image URL used as the seed image for the next scene.
 *
 * @param {string} videoUrl - public URL of the source video
 * @param {number} durationSeconds - known clip duration (used to target last frame)
 * @param {string} falKey
 * @returns {Promise<string>} image URL of the extracted frame
 */
export async function extractLastFrame(videoUrl, durationSeconds, falKey) {
  if (!falKey) throw new Error('falKey required for frame extraction');

  console.log(`[extractLastFrame] Extracting last frame via fal-ai/ffmpeg-api/extract-frame`);

  const res = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/extract-frame`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ video_url: videoUrl, frame_type: 'last' }),
  });

  if (!res.ok) throw new Error(`FAL extract-frame failed: ${await res.text()}`);
  const queueData = await res.json();

  // Some FAL endpoints return the result directly; others require polling
  if (queueData.images?.[0]?.url) return queueData.images[0].url;

  const output = await pollFalQueue(queueData.response_url || queueData.request_id, 'fal-ai/ffmpeg-api/extract-frame', falKey, 30, 2000);
  const imageUrl = output?.images?.[0]?.url;
  if (!imageUrl) throw new Error('No image URL from frame extraction');
  return imageUrl;
}

// ---------------------------------------------------------------------------
// Analyze a frame for visual continuity (lighting, color, composition)
// ---------------------------------------------------------------------------

/**
 * Sends a frame image to GPT-4o-mini vision and returns a dense visual description
 * covering lighting, color temperature, subject position, background, camera angle.
 * This description is appended to the next scene's motion prompt so the animator
 * knows which visual elements to preserve.
 *
 * @param {string} imageUrl - publicly accessible image URL
 * @param {object} openai - OpenAI client instance
 * @returns {Promise<string>} visual description (≤120 words)
 */
export async function analyzeFrameContinuity(imageUrl, openai, characterReferences = null) {
  let characterContext = '';
  if (characterReferences && characterReferences.length > 0) {
    characterContext = `\n\nThe following characters are defined for this video. When you see them in the frame, confirm they match their reference description or note any discrepancies:\n${characterReferences.map(c => `- ${c.role} (${c.id}): ${c.description}`).join('\n')}`;
  }

  const response = await openai.chat.completions.create({
    model: 'gpt-4.1-mini-2025-04-14',
    messages: [{
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: imageUrl } },
        {
          type: 'text',
          text: `Describe this image frame for AI video continuity. In under 120 words, cover:

1. PEOPLE: When describing people visible in the frame, be SPECIFIC about their physical attributes in this order: approximate age, build, skin tone, hair (color, length, style), clothing (specific items and colors), and any distinguishing features (glasses, jewelry, scars). This description will be used to maintain character consistency in subsequent scenes.

2. ENVIRONMENT: Background setting, key objects, spatial layout.

3. LIGHTING: Direction, quality, color temperature and palette.

4. CAMERA: Angle, depth of field, framing.

Use specific visual terms suitable for AI image and video generation prompts.${characterContext}`,
        },
      ],
    }],
    max_tokens: 250,
  });
  return response.choices[0].message.content.trim();
}

// ---------------------------------------------------------------------------
// Concatenate video clips into a single final video (with optional audio mix)
// ---------------------------------------------------------------------------

/**
 * Concatenates multiple video clips into one MP4 using the fal-ai/ffmpeg-api.
 * Optionally mixes in a background audio track (music) at reduced volume.
 *
 * The resulting video is uploaded to Supabase and its public URL is returned.
 * If fewer than 2 clips are provided, the single clip URL is returned as-is
 * (nothing to concatenate).
 *
 * @param {string[]} videoUrls   - ordered list of public video clip URLs
 * @param {string|null} audioUrl - optional background music URL to mix in
 * @param {string} falKey
 * @param {object} supabase
 * @returns {Promise<string>} public URL of the final concatenated video
 */
export async function concatVideos(videoUrls, audioUrl, falKey, supabase) {
  if (!falKey) throw new Error('falKey required for video concatenation');
  if (!videoUrls?.length) throw new Error('No video clips to concatenate');

  // Single clip — no concat needed
  if (videoUrls.length === 1 && !audioUrl) return videoUrls[0];

  // Build tracks for fal-ai/ffmpeg-api/compose
  const CLIP_DURATION_MS = 10_000;
  const videoKeyframes = videoUrls.map((url, i) => ({
    url,
    timestamp: i * CLIP_DURATION_MS,
    duration: CLIP_DURATION_MS,
  }));
  const totalDurationMs = videoUrls.length * CLIP_DURATION_MS;

  const tracks = [
    { id: 'video', type: 'video', keyframes: videoKeyframes },
  ];

  if (audioUrl) {
    tracks.push({ id: 'audio', type: 'audio', keyframes: [{ url: audioUrl, timestamp: 0, duration: totalDurationMs }] });
  }

  const res = await fetch(`${FAL_BASE}/fal-ai/ffmpeg-api/compose`, {
    method: 'POST',
    headers: { 'Authorization': `Key ${falKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks }),
  });

  if (!res.ok) throw new Error(`FAL ffmpeg concat failed: ${await res.text()}`);
  const queueData = await res.json();

  const output = await pollFalQueue(queueData.response_url, 'fal-ai/ffmpeg-api/compose', falKey, 120, 3000);
  const videoUrl = output?.video_url || output?.video?.url || output?.output_url;
  if (!videoUrl) throw new Error('No video URL from FFmpeg concat');

  return await uploadUrlToSupabase(videoUrl, supabase, 'pipeline/finals');
}

// ---------------------------------------------------------------------------
// Scrape article content
// ---------------------------------------------------------------------------

/**
 * @param {string} url
 * @param {string} firecrawlKey
 * @returns {Promise<string>} markdown content
 */
export async function scrapeArticle(url, firecrawlKey) {
  if (!firecrawlKey) {
    // Simple fallback: fetch raw HTML, strip tags
    const res = await fetch(url, { headers: { 'User-Agent': 'Stitch-Bot/1.0' } });
    if (!res.ok) throw new Error(`Failed to fetch article: ${res.status}`);
    const html = await res.text();
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 6000);
  }

  const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${firecrawlKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown'] }),
  });

  if (!res.ok) throw new Error(`Firecrawl failed: ${await res.text()}`);
  const data = await res.json();
  return data.data?.markdown || data.markdown || '';
}
