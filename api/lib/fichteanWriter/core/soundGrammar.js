/**
 * Sound Grammar — the canonical reference for music, SFX, and silence across
 * every Stitch format that produces sound.
 *
 * Consolidates what was scattered across:
 *   - productionEngine.js (inline SFX + music rules)
 *   - kineticMode.js KINETIC_SFX_TYPES (the 31-entry SFX catalog)
 *   - nicheBlueprints.js SFX_BY_MOOD, AUDIO_TRANSITIONS, per-niche palettes
 *   - pipelineHelpers.js assembleShort() mixing logic
 *
 * The writer needs to think in THREE layers + one weapon:
 *
 *   LAYER 1 — VOICE        (voiceover, TTS). Always the top of the mix.
 *   LAYER 2 — SFX          (sound effects). Punctuation, atmosphere, literal.
 *   LAYER 3 — MUSIC        (background score). Emotional spine, dynamic range.
 *   THE WEAPON — SILENCE   (dropouts). Louder than any sound.
 *
 * The mix hierarchy is absolute: voice > SFX > music. The writer specifies
 * HOW these layers interact via three schema fields per beat:
 *   - sfx_cues       (string descriptors, video mode: 1-2 per beat)
 *   - kinetic_sfx    (typed objects with triggers, kinetic/comic: 1-2 per sentence)
 *   - music_event    (dropout / riser / bass_drop / texture_change / sfx_bridge)
 *
 * Plus the global music object at the package level: style + bpm_range +
 * energy_curve + key_moments (timestamp + event pairs).
 *
 * This module teaches the writer:
 *   - The three layers and their rules (silence as a fourth layer).
 *   - SFX taxonomy and placement triggers (on_word / on_image_enter /
 *     on_text_overlay / sustained + [BEAT] alignment).
 *   - Music architecture: choice of style, BPM, energy-curve shape, the
 *     five music events and when each applies.
 *   - Anti-fatigue rules (SFX variety, music dynamic range).
 *   - Emotional driver → sound palette mapping.
 *   - Failure modes specific to sound design in short-form AI video.
 *
 * The builders at the bottom produce injection-ready prompt sections at
 * three tiers:
 *   'full'    — every section (Shorts, Series, Autopsy)
 *   'compact' — layers + mix hierarchy + [BEAT] alignment + music events
 *               (Carousel slideshow with voiceover, Podcasts with music_direction)
 *   (no 'micro' — ads/posts/emails have no sound channel)
 */

// ─── SECTION 1 — THE THREE LAYERS + THE WEAPON ───────────────────────────────

export const SOUND_LAYERS = {
  voice: {
    name: 'VOICE — Layer 1 (always top of the mix)',
    role: 'The spine. The narrative. Everything else serves this layer. Voice clarity is non-negotiable — if the viewer can\'t cleanly hear a revelation, the piece has failed.',
    volume_guidance: '0 dB reference. Voice sits at the front. Every other layer ducks around it.',
    rules: [
      'Music and SFX must NEVER overpower voice. If voice clarity is at risk, the other layer is WRONG, not the voice.',
      'When the viewer is hearing a KEY revelation (climax sentences), drop music volume or cut entirely.',
      '[BEAT] pause markers in voice are moments OTHER layers can breathe — but an SFX hit or music event in those pauses must not drown the next voice line.',
      'Voice is the only layer that should NEVER compete with itself. One voice at a time. No overlapping narration.',
    ],
  },
  sfx: {
    name: 'SFX — Layer 2',
    role: 'Punctuation, atmosphere, literal sound. Makes the image FEEL alive. Does ~80% of the "produced" feeling — not the music, which is largely background texture.',
    volume_guidance: 'Roughly -3 to -6 dB relative to voice. Impact hits can spike briefly to -1 dB; atmosphere drones sit at -10 dB or lower.',
    categories_at_a_glance: ['Impact / Punctuation', 'Atmosphere / Texture', 'Narrative / Literal (tied to on-screen content)', 'Transition / Bridge (between beats)', 'Typewriter / Text (tied to overlays)'],
    density_by_mode: {
      video: '1-2 SFX cues per beat. Sparse. Each one earns its place.',
      kinetic: '1-2 per SENTENCE. Dense. The sound drives the motion.',
      comic: '1-2 per sentence + impact hits on panel transitions.',
    },
  },
  music: {
    name: 'MUSIC — Layer 3',
    role: 'The emotional spine of the piece. Not the star. The viewer should FEEL the music without consciously noticing it most of the time.',
    volume_guidance: 'Usually -12 to -18 dB below voice during speech. Can rise to -6 dB in pure-music moments (intro, outro, music drops).',
    rules: [
      'Music energy curve must match the Fichtean arc — it cannot be flat.',
      'Dynamic range is essential. No single-volume tracks. The viewer needs to FEEL the build → dropout → release.',
      'Music ALWAYS ducks for voice. Always instrumental — never lyrics (lyrics compete for the viewer\'s language processing).',
      'The most important music decision is not STYLE but EVENTS (see MUSIC_EVENTS below).',
    ],
  },
  silence: {
    name: 'SILENCE — The Weapon (use sparingly; always intentionally)',
    role: 'A dropout — all music and most SFX falls away, leaving voice alone or near-alone — is the single strongest sonic tool in short-form. More attention-captivating than any hit, any riser, any drop.',
    when_to_use: [
      'Immediately before the climax reveal. Music cuts. 0.5-1 second of voice-only. Then the reveal lands. Then music rebuilds.',
      'Before the kicker\'s final line. The quietest moment before the quotable sentence.',
      'During a [BEAT] pause if the surrounding music is dense — let the pause be actual pause, not musical continuation.',
      'After a shock (e.g., the injustice fact or horror reveal) — let the viewer sit in it for 1-2 seconds before resuming.',
    ],
    how_to_specify: 'In music.key_moments add a timestamp + "music cuts to silence for Xs" note. In the beat\'s music_event field use "dropout".',
    failure_mode: 'Never using silence at all. A piece where music plays wall-to-wall at constant volume feels flat regardless of how good the script is.',
  },
};

// ─── SECTION 2 — SFX TAXONOMY ────────────────────────────────────────────────

/**
 * SFX fall into five functional categories. The writer chooses TYPE (what it
 * does) then PALETTE (what it sounds like). Palette is constrained by niche
 * blueprint and emotional driver — see nicheBlueprints.js SFX_BY_MOOD and
 * each niche\'s sfx_palette for controlled vocabulary.
 */
export const SFX_CATEGORIES = {
  impact_punctuation: {
    name: 'Impact / Punctuation',
    role: 'Lands a moment. A word, an image, a cut. The sonic equivalent of a period or an exclamation mark.',
    examples: ['impact_heavy', 'impact_light', 'snap', 'bass_drop', 'thud', 'stinger'],
    placement: 'On specific words in voiceover (trigger: on_word, with trigger_word set), on image cuts, on text overlay appears, on kicker final word.',
    rhythm_rule: 'Impact SFX frequently lands on [BEAT] markers or the word immediately after. "[BEAT] The glitch was real." — the impact hits on "glitch".',
  },
  atmosphere_texture: {
    name: 'Atmosphere / Texture (sustained)',
    role: 'Sets the sonic world. Background presence. Like mood lighting for audio.',
    examples: ['low_drone', 'static_crackle', 'wind_ambient', 'room_tone', 'rain_light', 'heartbeat'],
    placement: 'sustained trigger, often spanning multiple sentences or an entire beat. Usually one atmosphere track runs under the whole piece; additional textures layer in for specific beats.',
    rhythm_rule: 'Atmosphere doesn\'t punctuate — it pervades. Starts early, fades with the moment, doesn\'t compete with voice.',
  },
  narrative_literal: {
    name: 'Narrative / Literal (tied to on-screen content)',
    role: 'Diegetic sound that matches what the viewer sees or what the voiceover describes. "Police radio chatter" when a police radio appears. "Door creaking" when a door opens.',
    examples: ['door_creak', 'phone_ring', 'cash_register', 'clock_tick', 'camera_shutter', 'fire_crackling', 'footsteps_on_gravel'],
    placement: 'on_word (trigger_word matches the VO reference) or on_image_enter (fires when the visual appears).',
    rhythm_rule: 'Literal SFX MUST match what the viewer perceives. A phone_ring cue without a phone in the visual feels wrong. Follow the voice or the image — never the vibe.',
  },
  transition_bridge: {
    name: 'Transition / Bridge',
    role: 'Connects one beat to the next. Signals a shift. The sonic handoff.',
    examples: ['whoosh', 'riser', 'sfx_bridge', 'texture_change'],
    placement: 'At the END of one beat into the START of the next. Often overlaps with visual transitions (whip_pan + whoosh is a classic pairing).',
    rhythm_rule: 'A whoosh on a hard_cut transition is wasted — hard cuts want snap or impact_light. A whoosh wants a visual motion (whip_pan, zoom_through) to ride with.',
  },
  typewriter_text: {
    name: 'Typewriter / Text (Kinetic-mode only)',
    role: 'Tied to on-screen text overlays appearing. The sonic marker of a text reveal.',
    examples: ['typewriter_burst', 'keyboard_clack', 'text_pop'],
    placement: 'on_text_overlay trigger. Fires when the text overlay appears in the beat.',
    rhythm_rule: 'Density scales with text density. A piece with 3 text overlays has 3 typewriter hits. A piece with none has none.',
  },
};

/**
 * Reference to the existing KINETIC_SFX_TYPES catalog in kineticMode.js.
 * The writer uses keys from that catalog for the kinetic_sfx.sfx_type field.
 * Categories above group those keys by narrative function.
 */
export const SFX_CATALOG_REFERENCE = 'Controlled vocabulary for sfx_type lives in api/lib/kineticMode.js KINETIC_SFX_TYPES (~31 entries across impact, atmosphere, texture, typewriter). The writer should pick from that catalog when populating kinetic_sfx[].sfx_type. In video mode, sfx_cues accepts free-form descriptors (ElevenLabs SFX v2 handles prompt input), but staying in the catalog\'s language produces more consistent library reuse.';

// ─── SECTION 3 — MUSIC ARCHITECTURE ──────────────────────────────────────────

export const MUSIC_ARCHITECTURE = {
  fields: {
    style: 'Genre descriptor. Not just "cinematic." Specific: "Dark ambient with dissonant strings, no drums, unsettling key changes." The more specific the style, the closer the generated track matches intent.',
    bpm_range: 'Narrow window, e.g. "90-110". A 5-minute piece with "60-140" is unworkable — the music generator picks one point but the energy curve implies variance. Use "none/freeform" for ambient / drone tracks without tempo.',
    energy_curve: 'How intensity changes. Describe the SHAPE: "Starts minimal (pad + subtle pulse), builds through escalation, silence for 1s at climax reveal, crescendo on kicker." The curve should mirror the Fichtean arc.',
    key_moments: 'Array of timestamp + event pairs. e.g. "22s: riser into bass_drop at 24s", "41s: dropout for 1.5s, voice alone", "58s: crescendo + crash". These are the instructions to the music generator about WHERE events happen.',
  },
  always_instrumental: 'Music is ALWAYS instrumental. Never lyrics. Lyrics compete for the viewer\'s language processing and destroy voice clarity. In the music.style field always include "instrumental" as a keyword. generateMusic() enforces this with lyrics_prompt: "[Instrumental]".',
  style_matching: 'Style is determined by niche (see nicheBlueprints.js per-niche music field) + emotional driver + mood_atmosphere override. The writer should not invent music style without reference to these inputs.',
  emotional_driver_mapping: {
    fear: 'Dark ambient, low drones, dissonant strings, sparse piano. No steady beat — rhythmic ambiguity creates unease. BPM: none or 60-80.',
    identity: 'Confident minimal beats, lo-fi or trap with subtle bass. BPM: 85-100. Dynamic range so the pivot moment can drop.',
    curiosity: 'Building electronic, ambient synth pads, subtle pulsing bass. BPM: 90-110. Builds steadily from minimal to moderate; dropout before reveal.',
    injustice: 'Cinematic with weight — orchestral strings or dark trap with a crushing drop. BPM: 70-90 (emotional) OR 130-140 (intense). Silence before the system-reveal moment.',
    wonder: 'Orchestral / cinematic. Strings and piano for emotional lift. BPM: 80-100. Builds from atmospheric to sweeping — the music is allowed to BE the wonder alongside the voice.',
  },
};

// ─── SECTION 4 — THE FIVE MUSIC EVENTS ───────────────────────────────────────

/**
 * The music_event field on each beat is the writer\'s explicit instruction to
 * the music generator (via assembleShort\'s volume automation). These five
 * events cover ~95% of short-form music choreography.
 */
export const MUSIC_EVENTS = {
  dropout: {
    name: 'dropout',
    description: 'All music cuts to silence for 0.5-1.5 seconds. Voiceover continues alone.',
    when: 'Before major reveals. Before the climax. Before the kicker\'s final line. When silence will amplify the next voice moment.',
    pairs_with: 'Often followed by bass_drop or crescendo on the word AFTER the dropout ends.',
    failure_mode: 'Dropout without something to drop INTO. If the next line doesn\'t earn the silence, the dropout feels awkward.',
  },
  riser: {
    name: 'riser',
    description: 'Ascending pitch sweep (synth or white noise). 1-2 seconds building to a peak.',
    when: 'Building to a climax. Transitioning to an escalation with significantly higher stakes.',
    pairs_with: 'Riser into bass_drop is the canonical "build and release" pattern. Riser into dropout is a reverse pattern — build, then cut, then voice-only.',
    failure_mode: 'Riser that doesn\'t resolve. The ear expects a resolution; missing it feels unfinished.',
  },
  bass_drop: {
    name: 'bass_drop',
    description: 'Low-frequency impact hit that coincides with the visual payoff. The sonic exclamation mark.',
    when: 'At the reveal moment. At the climax peak. On a key frame change.',
    pairs_with: 'Usually the target of a riser. Often coincides with a visual cut (match_cut, scale_shift, zoom_burst).',
    failure_mode: 'Bass drop every beat — fatigues the viewer. Limit to 1, maybe 2 per piece. The climax gets one.',
  },
  texture_change: {
    name: 'texture_change',
    description: 'Music shifts instrument or rhythm. Same key/tempo but different energy. The viewer feels a pivot without knowing why.',
    when: 'Between sections. Moving from context into escalation. Marking an internal structural pivot without the heaviness of a dropout.',
    pairs_with: 'Often paired with a visual transition (cross_dissolve or slow_fade) for a gentle handoff.',
    failure_mode: 'Constant texture changes — every beat shifts and the viewer loses the throughline. Max 1-2 texture changes per piece.',
  },
  sfx_bridge: {
    name: 'sfx_bridge',
    description: 'A single SFX (usually a whoosh or impact) carries the transition between beats. Music continues underneath but the SFX is the audible "cut."',
    when: 'Between quick escalation beats where full music events are too heavy. Within a montage or fast-cutting section.',
    pairs_with: 'Whip_pan or whip_blur visual transitions.',
    failure_mode: 'sfx_bridge on every beat transition — the whooshes stack and lose meaning. Use for 2-3 transitions max per piece.',
  },
};

// ─── SECTION 5 — TEMPORAL ALIGNMENT ──────────────────────────────────────────

/**
 * Where SFX and music events land in time is as important as WHAT they are.
 * Five alignment points matter.
 */
export const TEMPORAL_ALIGNMENT = {
  on_word: {
    trigger: 'on_word',
    description: 'SFX fires when a specific word is spoken in voiceover. Requires trigger_word to be set.',
    example: 'trigger_word: "exploded" + sfx_type: "impact_heavy" — the impact lands exactly when the word lands.',
    best_for: 'Narrative/literal SFX that punctuate specific nouns or verbs in the script.',
  },
  on_image_enter: {
    trigger: 'on_image_enter',
    description: 'SFX fires when the visual for this beat appears (cut or transition in).',
    example: 'A new scene begins → whoosh + impact_light fire on the image enter.',
    best_for: 'Transitions, image reveals, beats where the visual IS the event.',
  },
  on_text_overlay: {
    trigger: 'on_text_overlay',
    description: 'SFX fires when a text overlay appears on screen. Kinetic mode primarily.',
    example: 'Text overlay "1945." appears → typewriter_burst fires.',
    best_for: 'Kinetic-mode text reveals, on-screen statistics, date stamps.',
  },
  sustained: {
    trigger: 'sustained',
    description: 'SFX plays continuously for a specified duration_seconds. Atmospheric.',
    example: 'low_drone sustained for 8 seconds across the escalation beat — ambient tension underneath voice.',
    best_for: 'Atmosphere SFX, room tone, drones. Never for impact SFX.',
  },
  on_beat_marker: {
    trigger: '(implicit — writer places SFX on the [BEAT] pause boundary)',
    description: 'Not a formal trigger in the schema, but the writer should know: SFX often lands on the [BEAT] pause or on the first word after it. The [BEAT] is silence; the SFX hits in or immediately after that silence.',
    example: '"Then February 2026 — Mojang confirmed it. [BEAT] The glitch was real." — impact_heavy fires on the word "glitch", which is the first word after the [BEAT] pause. The silence amplifies the impact.',
    best_for: 'Climax reveals, kicker landings, any moment where the BEAT rhythm drives the sonic rhythm.',
  },
};

// ─── SECTION 6 — DENSITY & DYNAMIC RANGE ─────────────────────────────────────

export const DENSITY_RULES = {
  video_mode: {
    sfx_per_beat: '1-2 cues',
    total_sfx_per_piece: '~6-14 (video mode Shorts)',
    music_events_per_piece: '2-4 (usually: texture_change at context→escalation, riser into climax, dropout before peak, crescendo on kicker)',
    principle: 'Sparse. Every SFX earns its place. The SOUND does not carry the piece — the WRITING does. Music provides continuity; SFX provides punctuation.',
  },
  kinetic_mode: {
    sfx_per_sentence: '1-2 cues (typed kinetic_sfx objects with trigger)',
    total_sfx_per_piece: '20-40 (kinetic Shorts, 60-180s)',
    music_events_per_piece: '3-6 (more aggressive — kinetic is SOUND-driven)',
    principle: 'Dense. Kinetic mode REPLACES video motion with sonic motion. The SFX density is the aliveness. Sparse SFX + static images = dead.',
  },
  comic_mode: {
    sfx_per_sentence: '1-2 cues + impact hits on every panel_transition',
    total_sfx_per_piece: 'Similar to kinetic. Panel transitions add ~10-20 additional impact hits.',
    principle: 'Dense like kinetic, with additional panel-transition punctuation. Each page grid should feel like a set of punches.',
  },
  dynamic_range_rule: 'The music energy curve should have a PEAK-TO-VALLEY ratio of at least 2:1 across the piece. If the opening is 0.3 intensity, the peak should be ≥0.6. Flat curves feel amateur regardless of style choice.',
};

// ─── SECTION 7 — [BEAT] MARKERS + SOUND ──────────────────────────────────────

export const BEAT_AND_SOUND = {
  principle: 'The [BEAT] pause markers in voiceover are moments for SOUND to breathe. Three valid moves at a [BEAT]:',
  moves: {
    silence: {
      name: 'Silence (the pause is empty)',
      description: 'Music continues quietly underneath, no SFX. The voice is absent. The pause IS the silence.',
      when: 'Between climax revelations where each needs its own landing. Before a kicker to create stillness.',
    },
    impact: {
      name: 'Impact (an SFX lands in or just after the pause)',
      description: 'The [BEAT] provides the silence that amplifies the impact. impact_heavy on the first word after the pause, or a stinger in the pause itself.',
      when: 'Climax revelations that need visceral punctuation. Example: "[BEAT] The glitch was real." — impact hits on "glitch".',
    },
    music_event: {
      name: 'Music event (dropout or bass_drop in the pause)',
      description: 'The music does something in the [BEAT] itself. A dropout starts at the [BEAT]; a bass drop lands on the first word after.',
      when: 'Major structural moments. The [BEAT] before the climax peak. The [BEAT] before the kicker.',
    },
  },
  failure_mode: 'Every [BEAT] gets an impact SFX — the markers lose rhythmic meaning and the piece sounds like drums. Vary: some [BEAT] pauses stay silent, others get impact, the most important ones get dropouts.',
};

// ─── SECTION 8 — ANTI-FATIGUE RULES ──────────────────────────────────────────

export const ANTI_FATIGUE = {
  sfx_variety: {
    rule: 'No two consecutive SFX should be the same type.',
    failure: 'Three beats in a row with whoosh transitions → the viewer hears the pattern and tunes out.',
    fix: 'Rotate: whoosh → impact_light → snap → sfx_bridge. Each transition sonically distinct.',
  },
  music_dynamic_range: {
    rule: 'The music energy curve must vary by at least 2:1 peak-to-valley across the piece.',
    failure: 'Music at constant intensity 0.6 from beat 1 to beat 7 — feels flat regardless of style.',
    fix: 'Minimal opening (0.3) → build (0.5) → peak (0.8) → dropout (0.0) → resolution (0.4).',
  },
  silence_frequency: {
    rule: 'At least ONE moment of true silence (music dropout + no SFX) per piece, placed before the most important moment.',
    failure: 'Wall-to-wall music from cold open to end card — no breath, no landing moment.',
    fix: 'Plan the silence BEFORE writing other music events. Silence is the landmark; everything else orbits it.',
  },
  climax_restraint: {
    rule: 'The climax is where SFX density can peak — but music should BACK OFF, not pile on.',
    failure: 'Climax = loud music + loud SFX + loud voice. The voice loses clarity; the revelation fails to land.',
    fix: 'Climax = dropout or quiet music + surgical SFX (one impact on the peak word) + clear voice. Less is more.',
  },
  transition_rationing: {
    rule: 'No more than 1-2 bass_drops per piece. No more than 1-2 risers. Other sonic transitions (whooshes, stingers, texture_changes) carry the rest.',
    failure: 'Bass drop every beat transition → the drops mean nothing.',
    fix: 'Save bass_drop for the single biggest moment. Typically the climax peak.',
  },
};

// ─── SECTION 9 — EMOTIONAL DRIVER → SOUND PALETTE ────────────────────────────

/**
 * Each emotional driver has a coherent sound aesthetic. These map onto
 * nicheBlueprints.js SFX_BY_MOOD categories and per-niche palettes, giving
 * the writer a consistent sonic vocabulary that matches the emotional arc.
 */
export const DRIVER_SOUND_PALETTE = {
  fear: {
    sfx_mood: 'dark_serious / mysterious — deep bass hits, low drones, metallic scrapes, heartbeat, reversed reverb, distant ticks.',
    music: 'Dark ambient. Dissonant strings. Sparse piano. NO steady beat — rhythmic ambiguity creates unease. BPM: none or 60-80.',
    silence_strategy: 'Frequent. Fear deepens in silence more than in sound. Long dropouts before reveals.',
    driver_specific: 'Deceleration rhythm — SFX gaps widen as the piece compresses. The last SFX before the climax is often 3-4 seconds before the reveal, leaving voice + silence only.',
  },
  identity: {
    sfx_mood: 'upbeat_energetic (pivot moment) + tech_modern (before) — whooshes, bright hits, UI sounds, snap/clap accents.',
    music: 'Confident minimal beats. Lo-fi or trap with subtle bass. Dynamic range for the pivot. BPM: 85-100.',
    silence_strategy: 'One key dropout at the PIVOT moment (the "which type are you?" beat). Silence IS the fork in the road.',
    driver_specific: 'Pivot rhythm in music — first half one texture, second half a parallel but distinct texture. A/B structure for the audio itself.',
  },
  curiosity: {
    sfx_mood: 'tech_modern — glitches, data streams, notification pings, digital whooshes, UI clicks.',
    music: 'Building electronic. Ambient synth pads. Subtle pulsing bass. Builds steadily. BPM: 90-110.',
    silence_strategy: 'Dropout just before the reveal. The information gap widens across the piece; silence is how the gap becomes audible.',
    driver_specific: 'Acceleration rhythm — SFX density INCREASES across the piece. Hooks sparse, climax dense.',
  },
  injustice: {
    sfx_mood: 'dark_serious — police radio chatter, camera shutters, gavel, door opening, heartbeat accelerating.',
    music: 'Cinematic with weight. Orchestral strings OR dark trap with a crushing drop. BPM: 70-90 emotional OR 130-140 intense.',
    silence_strategy: 'One dramatic dropout before the system-reveal moment (the "and that\'s how it works" beat).',
    driver_specific: 'Accumulation rhythm — music BUILDS in layers. First violin, then violin + cello, then full strings, then full strings + percussion. The build IS the moral weight.',
  },
  wonder: {
    sfx_mood: 'inspirational / epic_grand — warm swells, gentle risers, soft piano hits, shimmering, orchestra hits.',
    music: 'Orchestral / cinematic. Strings and piano for emotional lift. Builds from atmospheric to sweeping. BPM: 80-100.',
    silence_strategy: 'Sparingly. Wonder often benefits from CONTINUOUS musical presence — the awe is earned through sustained beauty.',
    driver_specific: 'Breathing rhythm — music swells and retreats. Long holds on single notes or chords. Let the awe land.',
  },
};

// ─── SECTION 10 — FAILURE MODES ──────────────────────────────────────────────

export const SOUND_FAILURE_MODES = [
  {
    name: 'Wall-to-wall music at constant volume',
    symptom: 'The piece feels flat regardless of script quality.',
    cause: 'No dropouts, no dynamic range, no silence.',
    fix: 'Plan at least one silence moment. Use the music_event field. Shape the energy_curve.',
  },
  {
    name: 'Music lyrics competing with voice',
    symptom: 'Viewer struggles to follow the narrative.',
    cause: 'Lyrics use the same language-processing brain regions as voice.',
    fix: 'Music is ALWAYS instrumental. Hard rule — enforced by generateMusic().',
  },
  {
    name: 'SFX in every [BEAT] pause',
    symptom: 'The piece sounds like drums. [BEAT] markers lose meaning.',
    cause: 'Writer treating [BEAT] as a mandatory SFX trigger.',
    fix: 'Vary. Some [BEAT] stays silent. Some gets impact. Only the most important gets dropout + impact.',
  },
  {
    name: 'Same SFX type repeated back-to-back',
    symptom: 'Viewer notices the pattern, tunes out.',
    cause: 'Default to "whoosh" for every transition.',
    fix: 'Rotate categories: impact → atmosphere → transition → narrative. Each distinct.',
  },
  {
    name: 'Climax overloaded with sound',
    symptom: 'The revelation fails to land; the viewer hears noise.',
    cause: 'Writer treats climax as "maximum sound" — loud music + multiple SFX + urgent voice.',
    fix: 'Climax is a SUBTRACTION moment. Music drops. SFX becomes surgical (1 impact on the key word). Voice gets clarity. Less is more.',
  },
  {
    name: 'Literal SFX disconnected from content',
    symptom: 'Phone ring SFX but no phone in visual or voice reference.',
    cause: 'Writer chose SFX by vibe, not by content match.',
    fix: 'Every literal SFX must correspond to a specific word in voice or object in visual.',
  },
  {
    name: 'Bass drop every transition',
    symptom: 'The drops lose meaning; nothing feels climactic.',
    cause: 'Over-using the most expensive sonic tool.',
    fix: 'Maximum 1-2 bass drops per piece. Save for the single biggest moment.',
  },
  {
    name: 'Music energy curve not specified',
    symptom: 'Generated music is single-intensity; feels like a loop.',
    cause: 'Writer wrote "cinematic energetic" and left energy_curve blank.',
    fix: 'Energy curve is the MOST IMPORTANT music field. Describe the SHAPE (minimal → build → peak → dropout → resolution).',
  },
  {
    name: 'Flat SFX density across modes',
    symptom: 'Kinetic-mode piece feels boring; Video-mode piece feels overwhelming.',
    cause: 'Writer used same SFX density regardless of visual_mode.',
    fix: 'Video = 1-2 per beat (sparse). Kinetic = 1-2 per sentence (dense). Comic = kinetic + panel transitions. Match density to mode.',
  },
  {
    name: 'No silence anywhere in the piece',
    symptom: 'Piece feels relentless; no moment of impact.',
    cause: 'Writer fears silence will lose the viewer.',
    fix: 'Silence before the reveal is the OPPOSITE — it is the single most attention-captivating sonic move. Always plan at least one.',
  },
];

// ─── COMPOSITION HELPERS — SYSTEM PROMPT BUILDERS ────────────────────────────

/**
 * Build the Sound Grammar section for system-prompt injection.
 *
 * format: 'full' | 'compact'
 *   - full    — every section (Shorts, Series, Autopsy)
 *   - compact — layers + alignment + music events + anti-fatigue
 *               (Carousel slideshow with voiceover, Podcasts)
 *
 * visualMode: 'video' | 'kinetic' | 'comic' (default 'video')
 *   Selects density rules injected into the prompt.
 *
 * driverKey: 'fear' | 'identity' | 'curiosity' | 'injustice' | 'wonder'
 *   Optional — if provided, the section includes that driver\'s sound palette.
 */
export function buildSoundGrammarSection({ format = 'full', visualMode = 'video', driverKey = null } = {}) {
  const sections = [];

  // The three layers + silence — required at every tier
  sections.push(`═══ SOUND LAYERS — THREE + THE WEAPON ═══

Think of sound in four layers. The mix hierarchy is ABSOLUTE: voice > SFX > music. Silence is a fourth layer — louder than any sound when placed correctly.

LAYER 1 — VOICE (voiceover): 0 dB reference. The spine of the piece. Music and SFX ALWAYS duck around voice. Voice clarity is non-negotiable.

LAYER 2 — SFX: -3 to -6 dB below voice. Impact hits can spike briefly. Atmosphere drones sit at -10 dB or lower. SFX does ~80% of the "produced" feeling — not music.

LAYER 3 — MUSIC: -12 to -18 dB below voice during speech. Can rise to -6 dB in pure-music moments (intro, outro). ALWAYS INSTRUMENTAL — lyrics compete with voice for language processing and kill clarity.

THE WEAPON — SILENCE: A dropout (music cuts, most SFX falls away) is the single strongest sonic tool in short-form. Use it before the climax reveal, before the kicker\'s final line, and after shocks. At least ONE silence per piece. Always planned, never accidental.`);

  // SFX taxonomy — full only
  if (format === 'full') {
    sections.push(`═══ SFX — FIVE FUNCTIONAL CATEGORIES ═══

Every SFX cue serves one of these roles:

1. IMPACT / PUNCTUATION — lands a moment. Examples: impact_heavy, impact_light, snap, thud, stinger. Placement: on specific words (trigger_word), on cuts, on kicker final word. Often on [BEAT] or the word immediately after.

2. ATMOSPHERE / TEXTURE (sustained) — sets the sonic world. Examples: low_drone, static_crackle, wind_ambient, room_tone, rain_light. Placement: sustained trigger, often an entire beat. Starts early, fades with the moment. Doesn\'t compete with voice.

3. NARRATIVE / LITERAL (diegetic) — tied to what the viewer sees or the voiceover describes. Examples: door_creak, phone_ring, cash_register, clock_tick, camera_shutter. Placement: on_word matching VO reference, or on_image_enter. Must match content — never chosen by vibe.

4. TRANSITION / BRIDGE — connects beats. Examples: whoosh, riser, sfx_bridge. Placement: end of one beat into start of next. Pairs with visual transitions (whip_pan + whoosh; hard_cut + snap).

5. TYPEWRITER / TEXT (Kinetic only) — tied to text overlays appearing. Examples: typewriter_burst, keyboard_clack, text_pop. Placement: on_text_overlay trigger. Density scales with text overlay count.

CATALOG: Controlled vocabulary for sfx_type is in kineticMode.js KINETIC_SFX_TYPES (31 entries). Video mode sfx_cues accepts free-form descriptors — but staying in the catalog\'s language produces consistent library reuse.`);
  }

  // Music architecture — required at every tier (condensed for compact)
  if (format === 'full') {
    sections.push(`═══ MUSIC ARCHITECTURE — THE GLOBAL MUSIC OBJECT ═══

Four fields, each load-bearing:

• style: Specific genre descriptor. "Dark ambient with dissonant strings, no drums, unsettling key changes" beats "cinematic" every time. Include "instrumental" as a keyword. Never lyrics.
• bpm_range: Narrow window. "90-110" not "60-140". Use "none/freeform" for ambient/drone tracks without tempo.
• energy_curve: The SHAPE of intensity across the piece. "Starts minimal (pad + subtle pulse), builds through escalation, silence for 1s at climax reveal, crescendo on kicker." Must mirror the Fichtean arc.
• key_moments: Array of timestamp + event pairs. "22s: riser into bass_drop at 24s", "41s: dropout for 1.5s, voice alone". Tells the music generator WHERE events happen.

The MOST IMPORTANT music field is energy_curve. Flat curves feel amateur regardless of style.`);
  } else {
    // Compact music section
    sections.push(`═══ MUSIC — THE ESSENTIALS ═══

Specify: style (instrumental; specific genre — "dark ambient with dissonant strings" beats "cinematic"), bpm_range (narrow window like "90-110"), energy_curve (SHAPE of intensity across the piece — minimal → build → peak → dropout → release; must mirror the Fichtean arc), key_moments (timestamp + event pairs).`);
  }

  // The five music events — required at every tier
  sections.push(`═══ THE FIVE MUSIC EVENTS ═══

The music_event field on each beat explicitly instructs the music generator. Five events cover ~95% of short-form music choreography:

• DROPOUT — all music cuts to silence for 0.5-1.5s; voice continues alone. Use before major reveals, before the kicker\'s final line. Always pair with something to drop INTO.
• RISER — ascending pitch sweep over 1-2s, building to a peak. Use before climax. Pair with bass_drop (canonical) or dropout (reverse pattern).
• BASS_DROP — low-frequency impact at a reveal moment. The sonic exclamation mark. Maximum 1-2 per piece — save for the biggest moment.
• TEXTURE_CHANGE — music shifts instrument/rhythm, same key/tempo. Marks internal pivot without the heaviness of a dropout. Max 1-2 per piece.
• SFX_BRIDGE — a single SFX (whoosh or impact) carries the transition between beats; music continues underneath. For fast escalation; pair with whip_pan visual transitions.`);

  // Temporal alignment — full only
  if (format === 'full') {
    sections.push(`═══ TEMPORAL ALIGNMENT — WHERE SOUND LANDS ═══

Five alignment points for SFX (set via kinetic_sfx.trigger field in Kinetic/Comic, implicit in video mode sfx_cues):

• on_word — SFX fires when a specific word is spoken (requires trigger_word). Example: trigger_word "exploded" + sfx_type "impact_heavy". Best for narrative/literal SFX punctuating specific nouns/verbs.
• on_image_enter — SFX fires when the beat\'s visual appears. Best for transitions, image reveals, beats where the visual IS the event.
• on_text_overlay — SFX fires when a text overlay appears (Kinetic mode). Best for date stamps, on-screen statistics, kinetic text reveals.
• sustained — SFX plays continuously for duration_seconds. Best for atmosphere (drones, room tone). Never for impact SFX.
• [BEAT] markers (implicit) — SFX often lands ON the [BEAT] pause or the word immediately after. "[BEAT] The glitch was real." → impact_heavy fires on "glitch". The silence amplifies the impact.`);
  }

  // [BEAT] and sound — required at every tier
  sections.push(`═══ [BEAT] MARKERS + SOUND — THREE VALID MOVES ═══

Every [BEAT] pause in voiceover is a moment for sound to breathe. Three valid moves:

1. SILENCE — music continues quietly, no SFX. The [BEAT] IS the silence. Use between climax revelations.
2. IMPACT — SFX lands IN or just AFTER the pause. The [BEAT] provides the silence that amplifies it. "[BEAT] The glitch was real." — impact on "glitch".
3. MUSIC EVENT — dropout starts AT the [BEAT]; bass_drop lands on the first word after. Reserve for major structural moments (before climax peak, before kicker).

RULE: Vary. Not every [BEAT] gets impact SFX — if they all do, the markers lose meaning and the piece sounds like drums. Most [BEAT] pauses stay silent; some get impact; the most important get dropout + impact.`);

  // Density rules — always include the one that matches visualMode
  const densityNotes = {
    video: '1-2 SFX per BEAT (~6-14 total); 2-4 music events. Sparse. Every SFX earns its place. WRITING carries the piece; sound punctuates.',
    kinetic: '1-2 SFX per SENTENCE (~20-40 total); 3-6 music events. Dense. Kinetic mode REPLACES video motion with sonic motion — SFX density IS the aliveness.',
    comic: '1-2 SFX per sentence + impact hits on every panel_transition (~similar total to kinetic). Each page should feel like a set of punches.',
  };
  sections.push(`═══ SFX DENSITY — SCALES WITH VISUAL MODE ═══

Current mode: ${visualMode.toUpperCase()}
${densityNotes[visualMode] || densityNotes.video}

DYNAMIC RANGE RULE: The music energy_curve must vary by at least 2:1 peak-to-valley across the piece. Constant-intensity music feels amateur. Plan the shape.`);

  // Emotional driver palette — if provided
  if (driverKey && DRIVER_SOUND_PALETTE[driverKey]) {
    const p = DRIVER_SOUND_PALETTE[driverKey];
    sections.push(`═══ SOUND PALETTE FOR EMOTIONAL DRIVER: ${driverKey.toUpperCase()} ═══

SFX MOOD: ${p.sfx_mood}
MUSIC: ${p.music}
SILENCE STRATEGY: ${p.silence_strategy}
DRIVER-SPECIFIC: ${p.driver_specific}`);
  }

  // Anti-fatigue + failure modes — full only
  if (format === 'full') {
    sections.push(`═══ ANTI-FATIGUE RULES ═══

• SFX VARIETY — no two consecutive SFX cues should be the same type. Rotate across categories.
• MUSIC DYNAMIC RANGE — energy_curve must have ≥2:1 peak-to-valley ratio. Flat curves feel amateur.
• SILENCE FREQUENCY — ≥1 moment of true silence (music dropout + no SFX) per piece, before the most important moment. Plan it FIRST; everything else orbits it.
• CLIMAX RESTRAINT — at the climax peak, music BACKS OFF, SFX becomes surgical (one impact on the peak word), voice gets clarity. Less is more.
• TRANSITION RATIONING — max 1-2 bass_drops per piece. Max 1-2 risers. Other sonic transitions (whooshes, stingers, texture_changes) carry the rest.

═══ TOP SOUND FAILURES (AVOID) ═══

• Wall-to-wall music at constant volume — flat regardless of script quality.
• Music with lyrics — competes with voice; kills clarity.
• SFX in every [BEAT] — markers lose meaning.
• Same SFX repeated back-to-back — viewer tunes out.
• Climax overloaded (loud music + multi SFX + urgent voice) — revelation fails to land.
• Literal SFX disconnected from content — phone ring with no phone.
• Bass drop every transition — drops lose meaning.
• energy_curve left blank — music sounds like a loop.
• No silence anywhere — relentless; no moment of impact.`);
  }

  return sections.join('\n\n');
}

export default {
  SOUND_LAYERS,
  SFX_CATEGORIES,
  SFX_CATALOG_REFERENCE,
  MUSIC_ARCHITECTURE,
  MUSIC_EVENTS,
  TEMPORAL_ALIGNMENT,
  DENSITY_RULES,
  BEAT_AND_SOUND,
  ANTI_FATIGUE,
  DRIVER_SOUND_PALETTE,
  SOUND_FAILURE_MODES,
  buildSoundGrammarSection,
};
