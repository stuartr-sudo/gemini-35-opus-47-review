/**
 * Kinetic Mode — Animated stills with FFmpeg transforms, dense SFX, overlay effects.
 * Replaces I2V video generation with code-driven animation on static images.
 *
 * Used by: Shorts Builder Step 5 (generation pipeline), productionEngine.js (schema/prompts)
 */

// ─── OUTPUT FORMAT RESOLUTION ─────────────────────────────────────────────────

/**
 * Duration determines format: under 180s = vertical, over 180s = landscape.
 * Video mode is always vertical regardless of duration.
 */
export const MODE_DURATION_RANGES = {
  video: {
    min: 60, max: 75,
    word_range: [180, 195],
    aspect: '9:16',
    description: 'Standard Shorts (60-75s). Always vertical.',
    presets: [{ label: '60s', value: 60 }, { label: '75s', value: 75 }],
  },
  kinetic: {
    min: 60, max: 300,
    word_range: [180, 750],
    aspect: 'auto', // 9:16 under 180s, 16:9 over 180s
    description: 'Animated stills (1-5 min). Under 3min = vertical, over 3min = landscape.',
    presets: [
      { label: '1 min', value: 60 },
      { label: '2 min', value: 120 },
      { label: '3 min', value: 180 },
      { label: '5 min', value: 300 },
    ],
  },
  comic: {
    min: 90, max: 300,
    word_range: [225, 750],
    aspect: 'auto',
    description: 'Comic panel animation (1.5-5 min). Under 3min = vertical, over 3min = landscape.',
    presets: [
      { label: '1.5 min', value: 90 },
      { label: '2 min', value: 120 },
      { label: '3 min', value: 180 },
      { label: '5 min', value: 300 },
    ],
  },
};

/**
 * Resolve output format based on visual mode and target duration.
 * Returns aspect ratio, resolution, and platform target.
 */
export function resolveOutputFormat(visualMode, targetDurationSeconds) {
  if (visualMode === 'video') {
    return { aspect: '9:16', width: 1080, height: 1920, platform: 'shorts', isLandscape: false };
  }

  if (targetDurationSeconds <= 180) {
    return { aspect: '9:16', width: 1080, height: 1920, platform: 'shorts', isLandscape: false };
  }

  // Over 3 min = landscape primary, with optional vertical derivative
  return {
    aspect: '16:9',
    width: 1920,
    height: 1080,
    platform: 'youtube_longform',
    isLandscape: true,
    canDeriveVertical: true, // A 9:16 crop-and-pan version can be produced
  };
}

/**
 * Calculate target word count from duration (at ~2.5 words/sec speaking pace).
 */
export function targetWordCount(targetDurationSeconds) {
  return Math.round(targetDurationSeconds * 2.5);
}

/**
 * Calculate expected image count for Kinetic mode (1 per 3-5s).
 */
export function estimateImageCount(targetDurationSeconds) {
  const min = Math.ceil(targetDurationSeconds / 5);
  const max = Math.ceil(targetDurationSeconds / 3);
  return { min, max, typical: Math.round((min + max) / 2) };
}

// ─── LANDSCAPE-TO-VERTICAL CROP-AND-PAN ───────────────────────────────────────

export const LANDSCAPE_TO_VERTICAL = {
  source: { width: 1920, height: 1080 },
  crop_window: { width: 608, height: 1080 }, // 9:16 ratio at full height
  max_pan_distance: 1312, // 1920 - 608 = pixels of horizontal travel

  pan_strategies: {
    left_to_right: {
      name: 'Left to Right',
      desc: 'Start at x=0, end at x=1312. Reveals the scene progressively.',
      start_x: 0,
      end_x: 1312,
    },
    right_to_left: {
      name: 'Right to Left',
      desc: 'Start at x=1312, end at x=0. Reverse reveal.',
      start_x: 1312,
      end_x: 0,
    },
    center_hold: {
      name: 'Center Hold',
      desc: 'Stay centered at x=656. Minimal movement, subject in middle.',
      start_x: 656,
      end_x: 656,
    },
    center_to_right: {
      name: 'Center to Right',
      desc: 'Start centered, drift right toward a focal point.',
      start_x: 656,
      end_x: 1312,
    },
    center_to_left: {
      name: 'Center to Left',
      desc: 'Start centered, drift left toward a focal point.',
      start_x: 656,
      end_x: 0,
    },
  },
};

// ─── ANIMATION EFFECTS ────────────────────────────────────────────────────────

/**
 * Each image gets ONE primary animation effect via FFmpeg zoompan.
 * The `buildFilter` function returns the FFmpeg filter string.
 *
 * Parameters for buildFilter:
 *   width, height — output dimensions
 *   duration — clip duration in seconds
 *   fps — frames per second (default 30)
 */
export const KINETIC_ANIMATIONS = {
  // ── Zoom effects ──
  slow_push_in: {
    name: 'Slow Push-In',
    desc: 'Gentle 5-8% zoom toward center over the clip duration',
    when: 'Default for most narrative beats. Creates subtle forward motion.',
    category: 'zoom',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const zoomStep = 0.08 / totalFrames;
      return `zoompan=z='min(zoom+${zoomStep.toFixed(6)},1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  slow_pull_out: {
    name: 'Slow Pull-Out',
    desc: 'Gentle 5-8% zoom out from center over the clip duration',
    when: 'Reveals and establishing shots. Shows context emerging.',
    category: 'zoom',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const zoomStep = 0.08 / totalFrames;
      return `zoompan=z='if(eq(on,1),1.08,max(zoom-${zoomStep.toFixed(6)},1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  dramatic_push: {
    name: 'Dramatic Push-In',
    desc: 'Aggressive 15-20% zoom toward a focal point',
    when: 'Climax reveals, key evidence, the moment of horror.',
    category: 'zoom',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const zoomStep = 0.20 / totalFrames;
      return `zoompan=z='min(zoom+${zoomStep.toFixed(6)},1.20)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  punch_zoom: {
    name: 'Punch Zoom',
    desc: 'Fast 10% zoom in over 0.3s then holds — impact feel',
    when: 'On SFX impact hits, shocking reveals, number reveals.',
    category: 'zoom',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const punchFrames = Math.round(0.3 * fps);
      const zoomStep = 0.10 / punchFrames;
      return `zoompan=z='if(lt(on,${punchFrames}),min(zoom+${zoomStep.toFixed(6)},1.10),1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },

  // ── Pan/Drift effects ──
  drift_left: {
    name: 'Drift Left',
    desc: 'Slow horizontal pan left, 3-5% of frame width',
    when: 'Scanning across a scene, reading a document, tracking motion.',
    category: 'pan',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const panPixels = Math.round(w * 0.05);
      return `zoompan=z=1.06:x='iw/2-(iw/zoom/2)+${panPixels}-${panPixels}*on/${totalFrames}':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  drift_right: {
    name: 'Drift Right',
    desc: 'Slow horizontal pan right, 3-5% of frame width',
    when: 'Same as drift left, opposite direction for variety.',
    category: 'pan',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const panPixels = Math.round(w * 0.05);
      return `zoompan=z=1.06:x='iw/2-(iw/zoom/2)-${panPixels}+${panPixels}*2*on/${totalFrames}':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  drift_up: {
    name: 'Drift Up',
    desc: 'Slow vertical pan upward',
    when: 'Revealing height, ascending motion, building tension.',
    category: 'pan',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const panPixels = Math.round(h * 0.04);
      return `zoompan=z=1.06:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)+${panPixels}-${panPixels}*2*on/${totalFrames}':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  drift_down: {
    name: 'Drift Down',
    desc: 'Slow vertical pan downward',
    when: 'Descending into something, revealing what\'s below, gravity/weight.',
    category: 'pan',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const panPixels = Math.round(h * 0.04);
      return `zoompan=z=1.06:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)-${panPixels}+${panPixels}*2*on/${totalFrames}':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },

  // ── Shake/Rumble effects ──
  subtle_shake: {
    name: 'Subtle Shake',
    desc: 'Very slight handheld-style random movement, 1-2px',
    when: 'Found footage feel, tension, documentary realism.',
    category: 'shake',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      return `zoompan=z=1.04:x='iw/2-(iw/zoom/2)+2*sin(on*0.7)':y='ih/2-(ih/zoom/2)+2*cos(on*0.5)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  impact_shake: {
    name: 'Impact Shake',
    desc: 'Sharp 5-8px shake for 0.3s then settles — earthquake/hit feel',
    when: 'Timed to bass drops, impact SFX, shocking revelations.',
    category: 'shake',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const shakeFrames = Math.round(0.3 * fps);
      // Exponential decay: amplitude * e^(-decay * frame)
      return `zoompan=z=1.04:x='iw/2-(iw/zoom/2)+8*sin(on*2.5)*if(lt(on,${shakeFrames}),1,0)*exp(-0.3*on)':y='ih/2-(ih/zoom/2)+6*cos(on*3.1)*if(lt(on,${shakeFrames}),1,0)*exp(-0.3*on)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
  rumble: {
    name: 'Rumble',
    desc: 'Low-frequency continuous vibration, 2-3px',
    when: 'Sustained tension, horror dread, mechanical/industrial scenes.',
    category: 'shake',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      return `zoompan=z=1.04:x='iw/2-(iw/zoom/2)+3*sin(on*0.3)*cos(on*0.17)':y='ih/2-(ih/zoom/2)+2*sin(on*0.23)*cos(on*0.4)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },

  // ── Static/Hold effects ──
  dead_still: {
    name: 'Dead Still',
    desc: 'No movement at all — perfectly static',
    when: 'Maximum dread in horror. The ABSENCE of motion is unsettling. Use sparingly.',
    category: 'static',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      return `zoompan=z=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },

  // ── Combination effects ──
  push_with_shake: {
    name: 'Push-In with Shake',
    desc: 'Slow zoom combined with subtle handheld shake',
    when: 'High-tension moments combining forward movement with instability.',
    category: 'combo',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      const zoomStep = 0.08 / totalFrames;
      return `zoompan=z='min(zoom+${zoomStep.toFixed(6)},1.08)':x='iw/2-(iw/zoom/2)+2*sin(on*0.7)':y='ih/2-(ih/zoom/2)+2*cos(on*0.5)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`;
    },
  },
};

// ─── OVERLAY EFFECTS ──────────────────────────────────────────────────────────

/**
 * Overlay effects applied on TOP of animation via FFmpeg filters.
 * Phase 1: Filter-based (no external assets needed).
 * Phase 2: Asset-based overlays (light leaks, fog, rain — need pre-made video clips).
 *
 * `buildFilter` returns the FFmpeg -vf filter string to chain AFTER the zoompan filter.
 */
export const KINETIC_OVERLAYS = {
  // ── Grain and texture (filter-based) ──
  film_grain_light: {
    name: 'Light Film Grain',
    desc: 'Subtle 35mm film grain overlay at 15% opacity',
    type: 'filter',
    buildFilter: () => 'noise=c0s=12:c0f=t+u',
  },
  film_grain_heavy: {
    name: 'Heavy Film Grain',
    desc: 'Heavy analog grain at 30% opacity — VHS/found footage feel',
    type: 'filter',
    buildFilter: () => 'noise=c0s=30:c0f=t+u',
  },
  scanlines: {
    name: 'CRT Scanlines',
    desc: 'CRT monitor scanline overlay',
    type: 'filter',
    // Darken every other line for scanline effect
    buildFilter: (w, h) => `drawbox=x=0:y=0:w=${w}:h=1:t=fill:color=black@0.2:enable='mod(n,2)'`,
  },

  // ── Color shifts (filter-based) ──
  desaturation_pulse: {
    name: 'Desaturation Pulse',
    desc: 'Color briefly drains and returns — shock/dissociation',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      const midFrame = Math.round(dur * fps / 2);
      return `hue=s='1-0.8*exp(-pow((n-${midFrame}),2)/200)'`;
    },
  },
  warm_to_cold: {
    name: 'Warm to Cold',
    desc: 'Gradual color temperature shift from amber to blue over the clip',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      return `colorbalance=rs='0.1-0.2*n/${totalFrames}':gs='0.05-0.1*n/${totalFrames}':bs='-0.1+0.2*n/${totalFrames}'`;
    },
  },
  cold_to_warm: {
    name: 'Cold to Warm',
    desc: 'Gradual color temperature shift from blue to amber',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      return `colorbalance=rs='-0.1+0.2*n/${totalFrames}':gs='-0.05+0.1*n/${totalFrames}':bs='0.1-0.2*n/${totalFrames}'`;
    },
  },
  vignette_tighten: {
    name: 'Vignette Tighten',
    desc: 'Vignette edges slowly close in — claustrophobia/focus',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      const totalFrames = dur * fps;
      // Angle decreases from PI/4 to PI/8 over duration
      return `vignette=angle='PI/4-PI/8*n/${totalFrames}'`;
    },
  },
  vignette_pulse: {
    name: 'Vignette Pulse',
    desc: 'Vignette breathes in and out subtly — heartbeat feel',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      return `vignette=angle='PI/5+PI/20*sin(n*0.15)'`;
    },
  },
  vignette_static: {
    name: 'Static Vignette',
    desc: 'Constant vignette — subtle edge darkening',
    type: 'filter',
    buildFilter: () => 'vignette=angle=PI/5',
  },

  // ── Flash effects (filter-based) ──
  flash_white: {
    name: 'White Flash',
    desc: 'Brief 2-3 frame white flash — simulates camera flash or lightning',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      // Flash at the start: 3 frames of white overlay fading out
      return `colorlevels=rimax=1:gimax=1:bimax=1:enable='lt(n,3)'`;
    },
  },
  flash_red: {
    name: 'Red Flash',
    desc: 'Brief red flash — danger, horror, emergency',
    type: 'filter',
    buildFilter: (w, h, dur, fps = 30) => {
      return `colorbalance=rs=1:gs=-1:bs=-1:enable='lt(n,3)'`;
    },
  },

  // ── Atmosphere (asset-based — Phase 2, placeholders for now) ──
  light_leak_warm: {
    name: 'Warm Light Leak',
    desc: 'Warm amber light leak bleeding in from edge — nostalgia/warmth',
    type: 'asset',
    assetPath: null, // Will be populated when overlay assets are generated
  },
  light_leak_cold: {
    name: 'Cold Light Leak',
    desc: 'Cold blue/cyan light leak — clinical/unsettling',
    type: 'asset',
    assetPath: null,
  },
  fog_drift: {
    name: 'Fog Drift',
    desc: 'Animated fog/mist layer drifting across the bottom third',
    type: 'asset',
    assetPath: null,
  },
  dust_particles: {
    name: 'Dust Particles',
    desc: 'Floating dust particles in a light beam',
    type: 'asset',
    assetPath: null,
  },
  rain_overlay: {
    name: 'Rain Overlay',
    desc: 'Rain streaking down the frame at 20% opacity',
    type: 'asset',
    assetPath: null,
  },
  smoke_drift: {
    name: 'Smoke Drift',
    desc: 'Thin smoke layer drifting left to right',
    type: 'asset',
    assetPath: null,
  },
  vhs_tracking: {
    name: 'VHS Tracking',
    desc: 'VHS tracking line artifacts scrolling vertically',
    type: 'asset',
    assetPath: null,
  },
};

/**
 * Get only the filter-based overlays (available in Phase 1).
 */
export function getAvailableOverlays() {
  return Object.entries(KINETIC_OVERLAYS)
    .filter(([, v]) => v.type === 'filter')
    .reduce((acc, [k, v]) => ({ ...acc, [k]: v }), {});
}

// ─── TRANSITIONS ──────────────────────────────────────────────────────────────

/**
 * Transitions between animated clips.
 * Maps to FFmpeg xfade transitions where possible.
 */
export const KINETIC_TRANSITIONS = {
  // ── High energy ──
  whip_blur: {
    name: 'Whip Blur',
    desc: 'Directional motion blur simulating a fast camera whip (0.15s)',
    duration: 0.15,
    xfade: 'hblur',
    energy: 'high',
  },
  zoom_burst: {
    name: 'Zoom Burst',
    desc: 'Rapid zoom-in to center of outgoing image, cut to zoom-out of incoming (0.2s)',
    duration: 0.2,
    xfade: 'zoomin',
    energy: 'high',
  },
  flash_cut: {
    name: 'Flash Cut',
    desc: 'White flash for 2 frames, hard cut on the other side',
    duration: 0.1,
    xfade: 'fadewhite',
    energy: 'high',
  },
  glitch_heavy: {
    name: 'Heavy Glitch',
    desc: 'Digital glitch artifacts for 4-6 frames — RGB split, offset, noise burst',
    duration: 0.2,
    xfade: 'pixelize', // Best approximation; true glitch needs custom filter
    energy: 'high',
  },
  slide_push: {
    name: 'Slide Push',
    desc: 'Outgoing image slides off-screen as incoming pushes in from the opposite side (0.3s)',
    duration: 0.3,
    xfade: 'slideleft',
    energy: 'high',
  },

  // ── Medium energy ──
  hard_cut: {
    name: 'Hard Cut',
    desc: 'Instant switch — no effect. Most powerful when preceded by a softer transition.',
    duration: 0,
    xfade: null, // No xfade — simple concatenation
    energy: 'medium',
  },
  cross_dissolve: {
    name: 'Cross Dissolve',
    desc: 'Standard 0.3s blend between images',
    duration: 0.3,
    xfade: 'dissolve',
    energy: 'medium',
  },
  fade_through_black: {
    name: 'Fade Through Black',
    desc: 'Fade to black (0.2s) then fade up (0.2s) — chapter break feel',
    duration: 0.4,
    xfade: 'fadeblack',
    energy: 'medium',
  },
  match_dissolve: {
    name: 'Match Dissolve',
    desc: 'Cross dissolve where the composition of both images aligns (prepare in prompts)',
    duration: 0.4,
    xfade: 'dissolve',
    energy: 'medium',
  },

  // ── Low energy / dread ──
  slow_fade: {
    name: 'Slow Fade',
    desc: 'Very slow 0.8-1s fade between images — eerie, dreamlike',
    duration: 1.0,
    xfade: 'fade',
    energy: 'low',
  },
  iris_close: {
    name: 'Iris Close',
    desc: 'Circular wipe closing to black from edges, reopening on next image',
    duration: 0.6,
    xfade: 'circleclose',
    energy: 'low',
  },
  curtain_wipe: {
    name: 'Curtain Wipe',
    desc: 'Vertical split wipe — half the frame changes while the other holds momentarily',
    duration: 0.5,
    xfade: 'vertclose',
    energy: 'low',
  },
};

/**
 * Select appropriate transition based on beat context.
 */
export function selectTransition(fromBeatType, toBeatType, energy = 'medium') {
  // High energy transitions for escalation → climax
  if (toBeatType === 'climax' || fromBeatType === 'escalation_2') {
    const high = Object.entries(KINETIC_TRANSITIONS).filter(([, t]) => t.energy === 'high');
    return high[Math.floor(Math.random() * high.length)][0];
  }
  // Low energy for hook → context, kicker endings
  if (fromBeatType === 'hook' || toBeatType === 'kicker') {
    const low = Object.entries(KINETIC_TRANSITIONS).filter(([, t]) => t.energy === 'low' || t.energy === 'medium');
    return low[Math.floor(Math.random() * low.length)][0];
  }
  // Medium energy for everything else
  const medium = Object.entries(KINETIC_TRANSITIONS).filter(([, t]) => t.energy === energy);
  return medium[Math.floor(Math.random() * medium.length)][0];
}

// ─── SFX TYPES (NARRATIVE SFX) ───────────────────────────────────────────────

/**
 * Extended SFX catalog for Kinetic and Comic modes.
 * In video mode, SFX is ~1-2 per beat. In Kinetic/Comic, SFX is ~1-2 per SENTENCE.
 * The sound does 80% of the "alive" feeling.
 */
export const KINETIC_SFX_TYPES = {
  // ── Impact / Punctuation ──
  impact_heavy: {
    prompt: 'Deep powerful bass boom impact, cinematic, dramatic reveal',
    duration: 2,
    category: 'impact',
  },
  impact_light: {
    prompt: 'Subtle soft thud knock impact, gentle punctuation',
    duration: 1.5,
    category: 'impact',
  },
  whoosh: {
    prompt: 'Smooth air whoosh movement, cinematic transition sweep',
    duration: 1.5,
    category: 'impact',
  },
  snap: {
    prompt: 'Sharp snap click, crisp punctuation sound',
    duration: 1,
    category: 'impact',
  },

  // ── Texture / Atmosphere ──
  low_drone: {
    prompt: 'Deep sustained bass drone tone, dark tension building, ominous rumble',
    duration: 5,
    category: 'atmosphere',
  },
  static_crackle: {
    prompt: 'Electrical radio static crackle, mystery conspiracy, electronic interference',
    duration: 3,
    category: 'atmosphere',
  },
  wind_ambient: {
    prompt: 'Gentle soft wind breeze outdoor ambiance, isolated vast space',
    duration: 5,
    category: 'atmosphere',
  },
  room_tone: {
    prompt: 'Interior room ambient hum, indoor space, subtle background presence',
    duration: 5,
    category: 'atmosphere',
  },
  rain_light: {
    prompt: 'Soft gentle rain falling, melancholy reflection, light rainfall',
    duration: 5,
    category: 'atmosphere',
  },

  // ── Narrative / Mimetic ──
  typewriter_burst: {
    prompt: 'Rapid typewriter keys typing burst, mechanical keyboard clicking fast',
    duration: 3,
    category: 'narrative',
  },
  typewriter_single: {
    prompt: 'Single typewriter key strike, deliberate keystroke, mechanical click',
    duration: 1,
    category: 'narrative',
  },
  pen_scratch: {
    prompt: 'Pen writing scratching on paper, handwriting, fountain pen',
    duration: 2,
    category: 'narrative',
  },
  page_turn: {
    prompt: 'Paper page turning, book pages flipping, document rustle',
    duration: 1.5,
    category: 'narrative',
  },
  camera_shutter: {
    prompt: 'Camera shutter click, photograph taken, DSLR capture',
    duration: 1,
    category: 'narrative',
  },
  phone_ring: {
    prompt: 'Phone ringing tone, telephone call notification, vintage ring',
    duration: 3,
    category: 'narrative',
  },
  door_creak: {
    prompt: 'Door opening slowly creaking, old wooden door, eerie entrance',
    duration: 2.5,
    category: 'narrative',
  },
  glass_break: {
    prompt: 'Glass shattering breaking, window smash, disruption impact',
    duration: 2,
    category: 'narrative',
  },
  heartbeat: {
    prompt: 'Human heartbeat pulsing, rhythmic heart beating, tension building',
    duration: 4,
    category: 'narrative',
  },
  clock_tick: {
    prompt: 'Clock ticking steadily, countdown urgency, time pressure metronome',
    duration: 4,
    category: 'narrative',
  },
  cash_register: {
    prompt: 'Cash register ding, money transaction, financial register sound',
    duration: 1.5,
    category: 'narrative',
  },
  gavel: {
    prompt: 'Judge gavel strike bang, courtroom authority, verdict slam',
    duration: 1.5,
    category: 'narrative',
  },
  rapid_page_flip: {
    prompt: 'Rapid pages flipping through book, fast document shuffling',
    duration: 2,
    category: 'narrative',
  },
  paper_crumple: {
    prompt: 'Paper crumpling crushing, document being crushed, frustration',
    duration: 1.5,
    category: 'narrative',
  },
  footsteps_slow: {
    prompt: 'Slow deliberate footsteps approaching, echoing hallway, tension',
    duration: 3,
    category: 'narrative',
  },
  metal_clang: {
    prompt: 'Metal clanging impact, prison door, heavy machinery',
    duration: 1.5,
    category: 'narrative',
  },
  water_drip: {
    prompt: 'Water dripping steadily, cave drip, isolated drop echoing',
    duration: 3,
    category: 'narrative',
  },

  // ── Musical stings ──
  tension_riser: {
    prompt: 'Ascending pitch sweep riser, building tension, cinematic crescendo',
    duration: 3,
    category: 'sting',
  },
  bass_drop: {
    prompt: 'Deep sub-bass impact drop, heavy bass hit, cinematic reveal moment',
    duration: 2,
    category: 'sting',
  },
  dissonant_stab: {
    prompt: 'Sharp discordant chord stab, horror shock, unsettling dissonance',
    duration: 2,
    category: 'sting',
  },
  resolve_chord: {
    prompt: 'Warm resolving major chord, peaceful conclusion, gentle resolution',
    duration: 3,
    category: 'sting',
  },
  silence_drop: {
    prompt: null, // Not generated — this is the ABSENCE of sound
    duration: 1,
    category: 'sting',
    isSilence: true,
  },
};

/**
 * Typewriter SFX variants for text overlay animations.
 */
export const TYPEWRITER_SFX_VARIANTS = {
  mechanical: {
    prompt: 'Mechanical typewriter heavy deliberate key strikes, vintage clicking, ink ribbon',
    when: 'Legal documents, official records, vintage settings.',
  },
  electric: {
    prompt: 'Electric typewriter lighter faster rhythmic typing, modern document',
    when: 'Modern documents, emails, digital text.',
  },
  terminal: {
    prompt: 'Computer terminal green screen typing, retro computer keyboard, data entry',
    when: 'Tech, hacking, data, conspiracy.',
  },
  telegraph: {
    prompt: 'Morse code telegraph tapping, historical communication, dot dash rhythm',
    when: 'Historical, wartime, communication content.',
  },
  single_key: {
    prompt: 'Single deliberate keystroke emphasizing one word, mechanical key press',
    when: 'Emphasising a single word or final point.',
  },
};

// ─── BEAT-TO-ANIMATION MAPPING ────────────────────────────────────────────────

/**
 * Suggest an animation effect based on beat type and emotional context.
 * The production engine can override this, but it provides sensible defaults.
 */
export function suggestAnimation(beatType, isFirstInBeat = true) {
  const map = {
    hook: ['dramatic_push', 'punch_zoom'],
    context: ['slow_push_in', 'drift_left', 'drift_right'],
    escalation_1: ['slow_push_in', 'drift_right', 'push_with_shake'],
    escalation_2: ['drift_left', 'subtle_shake', 'push_with_shake'],
    escalation_3: ['rumble', 'push_with_shake', 'dramatic_push'],
    escalation_4: ['impact_shake', 'rumble', 'dramatic_push'],
    climax: ['dramatic_push', 'impact_shake', 'dead_still'],
    kicker: ['slow_pull_out', 'dead_still', 'slow_push_in'],
    re_hook: ['punch_zoom', 'dramatic_push'],
    buffer: ['slow_pull_out', 'drift_down'],
  };

  const options = map[beatType] || map.context;
  return options[Math.floor(Math.random() * options.length)];
}

/**
 * Suggest overlay effects based on niche.
 */
export function suggestOverlays(niche) {
  const nicheOverlays = {
    horror_creepy: ['film_grain_heavy', 'vignette_tighten', 'desaturation_pulse'],
    crime_mystery: ['film_grain_light', 'vignette_static', 'cold_to_warm'],
    conspiracy: ['film_grain_heavy', 'scanlines', 'vignette_tighten'],
    paranormal_ufo: ['film_grain_heavy', 'vignette_pulse', 'desaturation_pulse'],
    history_era: ['film_grain_light', 'warm_to_cold', 'vignette_static'],
    science_nature: ['vignette_static', 'cold_to_warm'],
    ai_tech_news: ['scanlines', 'vignette_static'],
    finance_money: ['vignette_static'],
    motivation: ['warm_to_cold', 'vignette_static'],
    gaming: ['scanlines', 'film_grain_light'],
    space_cosmos: ['vignette_tighten', 'cold_to_warm'],
  };

  return nicheOverlays[niche] || ['vignette_static', 'film_grain_light'];
}

// ─── EXPANDED FICHTEAN CURVE FOR LONGER CONTENT ───────────────────────────────

/**
 * Expanded beat structure for Kinetic/Comic modes (2-5 min content).
 * The standard 6-7 beat Fichtean Curve is extended with additional escalation beats.
 */
export const EXPANDED_BEAT_TYPES = {
  standard: {
    // 60-75s (standard Shorts)
    beats: ['hook', 'context', 'escalation_1', 'escalation_2', 'climax', 'kicker'],
    maxBeats: 7, // +optional buffer
  },
  medium: {
    // 2-3 min
    beats: ['hook', 'context', 'escalation_1', 'escalation_2', 'escalation_3', 'climax', 'kicker'],
    maxBeats: 8,
  },
  long: {
    // 3-5 min
    beats: ['hook', 'context', 'escalation_1', 'escalation_2', 're_hook', 'escalation_3', 'escalation_4', 'climax', 'kicker'],
    maxBeats: 12,
  },
};

/**
 * Get the appropriate beat structure for a given duration.
 */
export function getBeatStructure(targetDurationSeconds) {
  if (targetDurationSeconds <= 90) return EXPANDED_BEAT_TYPES.standard;
  if (targetDurationSeconds <= 180) return EXPANDED_BEAT_TYPES.medium;
  return EXPANDED_BEAT_TYPES.long;
}
