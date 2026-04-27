/**
 * Visual Grammar — the canonical reference for writing AI image / video prompts
 * across every Stitch format.
 *
 * Consolidates what was previously spread across:
 *   - api/lib/visualLanguage.js    (cinematographic planner — advanced writer)
 *   - craftRules.js VISUAL_LANGUAGE_RULES (sentence-level rules)
 *   - emotionalDrivers.js visual_approach (per-driver style)
 *   - Inline prompt-writing rules inside each production engine
 *
 * This module teaches the writer HOW to describe a scene so that:
 *   (a) Nano Banana 2 / Seedream / Flux 2 / Imagen 4 etc. render a USEFUL
 *       image from it (the field the writer is writing for).
 *   (b) Veo 3.1 / Kling / PixVerse / Wan can THEN animate that image into a
 *       coherent video clip.
 *   (c) The VISUAL CONTINUITY across scenes stays intact — characters recur
 *       consistently, environments persist, the lighting journey matches
 *       the emotional arc.
 *
 * The builders at the bottom produce injection-ready sections for engine
 * system prompts. Use `buildVisualGrammarSection({ format })` where format is
 *   'full'    — every section (Shorts, Series, Autopsy — maximum coverage)
 *   'compact' — anatomy + lighting + continuity (Carousels, Posts)
 *   'micro'   — anatomy + one-frozen-moment rule (Ads, Thumbnails)
 */

// ─── SECTION 1 — THE ANATOMY OF A VISUAL PROMPT ──────────────────────────────

/**
 * Every visual prompt, at every scale, follows this five-part structure. The
 * ORDER matters — AI image models weight tokens that appear earlier more
 * heavily. Start with the subject, end with the mood.
 */
export const PROMPT_ANATOMY = {
  order: ['subject', 'action_or_state', 'setting', 'lighting', 'composition', 'texture_and_atmosphere'],
  parts: {
    subject: {
      role: 'THE NOUN',
      description: 'The main thing the viewer\'s eye goes to first. A person, an object, a detail. Named concretely. Not "a person" but "a founder at her desk"; not "a room" but "a kitchen table".',
      weighting: 'Highest — appears in the first ~10 words. If the subject is vague, every later refinement is wasted.',
      example_bad: '"A scene of someone working"',
      example_good: '"A mid-thirties founder leaning back from a laptop, hand on her temple"',
    },
    action_or_state: {
      role: 'WHAT IS HAPPENING IN THIS INSTANT',
      description: 'Describe ONE frozen moment. Not a sequence. Not "she picks up the phone and looks at it" — "her thumb hovering over the call button on a lit screen". The image is ONE frame; give it ONE instant.',
      weighting: 'Second — this is what distinguishes a scene from a portrait.',
      example_bad: '"She walks across the room and opens the door"',
      example_good: '"Her hand on the brass doorknob, knuckles white, hallway light cutting across her wrist"',
    },
    setting: {
      role: 'WHERE — AND ONLY WHAT IS VISIBLE',
      description: 'The environment, but only the part of it that appears in this frame. Don\'t describe the whole house — describe the corner of the kitchen the shot sees. Specificity signals a real place.',
      weighting: 'Third — anchors the subject in a believable world.',
      example_bad: '"In an office"',
      example_good: '"A cluttered corner of a shared-workspace kitchen, filter coffee station in the near background, fluorescent flicker overhead"',
    },
    lighting: {
      role: 'LIGHT SOURCE, DIRECTION, QUALITY, COLOR',
      description: 'Name the LIGHT itself. Not "dim lighting" — "single overhead fluorescent, flickering, no fill". Lighting is 60% of the mood of any image. Use named lighting terms (see LIGHTING_VOCABULARY).',
      weighting: 'Fourth — but arguably the most determinative of emotional tone.',
      example_bad: '"Dim lighting"',
      example_good: '"Single warm practical lamp from frame-left, deep shadow fill, tungsten color temperature"',
    },
    composition: {
      role: 'FRAMING, DEPTH, CAMERA POSITION',
      description: 'Shot type (wide, medium, close-up, extreme close-up, insert), camera angle (eye-level, low, overhead), depth layers (sharp foreground / soft midground / blurred background), lens feel (85mm shallow DoF, wide-angle distortion).',
      weighting: 'Fifth — tells the model what shape the image is.',
      example_bad: '"Wide shot"',
      example_good: '"85mm shallow depth of field, subject sharp at frame-right, bokeh background of kitchen appliances, eye-level camera"',
    },
    texture_and_atmosphere: {
      role: 'WHAT THE VIEWER CAN TOUCH, HEAR, FEEL',
      description: 'The tactile detail. Brushed concrete, condensation on glass, wet asphalt, worn denim, dust motes in sunbeams. Grounds the image in physical reality — without this, AI output often looks digital/plastic.',
      weighting: 'Sixth — the final refinement layer. Makes an image feel like a photograph instead of a render.',
      example_bad: '"Office setting"',
      example_good: '"Scuffed linoleum floor, fingerprint smears on the laptop screen, a faint haze of dust in the fluorescent light"',
    },
  },
};

// ─── SECTION 2 — LIGHTING VOCABULARY ─────────────────────────────────────────

/**
 * Named lighting setups AI image models render consistently. Using these
 * terms produces more predictable results than adjectives like "dramatic" or
 * "moody."
 */
export const LIGHTING_VOCABULARY = {
  directions: {
    key_front: 'Flat, even. Advertising feel. Use for catalogue-clean shots. Flattens emotion.',
    key_45: 'Classic portrait lighting. Balanced shadow on one side.',
    side: 'Hard shadow on one half of face / subject. Tension, interrogation, confession.',
    rim: 'Light from behind outlining the subject. Emotional distance, heroic, mysterious.',
    back: 'Subject silhouetted against the light. Mystery, alienation, power.',
    top_down: 'Overhead fluorescent look. Institutional, clinical, oppressive. Flat under the eyes.',
    bottom_up: 'Light from below. Horror, otherworldly, theatrical. Uncommon — signals danger.',
    window: 'Soft directional light from a single large source. Domestic, intimate, truthful.',
    practical: 'Motivated by a visible light source in frame (lamp, screen, fire, headlights). Diegetic realism.',
  },
  qualities: {
    hard: 'Sharp shadows, high contrast. Harsh, cinematic, unflattering. Drama, conflict.',
    soft: 'Wrapped, diffused, gradual shadow falloff. Flattering, nostalgic, gentle.',
    diffused: 'No visible shadow edge. Overcast sky feel. Calm, analytical, cool.',
    specular: 'Highlights on reflective surfaces. Luxury, cold, precise.',
  },
  named_setups: {
    rembrandt: 'Triangle of light on the cheek opposite the key. Classic single-source portrait. Intimate but formal.',
    split: 'Half the face lit, half in shadow. Psychological division, moral ambiguity.',
    butterfly: 'Light directly above camera axis, shadow under nose. Glamour, female portraits, aspiration.',
    loop: 'Small nose shadow angling down. Natural, friendly, documentary.',
    broad: 'Key light on the side of the face closer to camera. Confident, grounded.',
    short: 'Key light on the far side of the face. Slimmer, more dramatic, contemplative.',
    low_key: 'Deep shadows, minimal fill, high contrast overall. Noir, thriller, danger.',
    high_key: 'Bright, low-contrast, even fill. Commercial, uplifting, clinical.',
    motivated_practical: 'All light appears to come from in-frame sources (lamps, TVs, windows). Realism. Preferred for documentary-feel.',
  },
  color_temperatures: {
    candle: '1800K — amber, intimate, romantic, dangerous.',
    tungsten: '3200K — warm incandescent, domestic, nostalgic, old-world.',
    golden_hour: '3500-4000K — warm sunlight low in the sky, aspirational, resolution, safety.',
    daylight: '5500K — neutral, documentary, truthful.',
    overcast: '6500K — cool, analytical, melancholic.',
    blue_hour: '7500K — the minutes after sunset, haunted, liminal, possibility.',
    moonlight: '4000K (stylized) — blue-silver, night, introspection.',
    fluorescent: '4000K green-biased — institutional, sterile, depressing.',
  },
  failure_modes: [
    '"Nice lighting" — tells the model nothing. Always name source + direction + quality.',
    '"Dramatic lighting" — the model guesses. Say "single hard side-key from frame-left" instead.',
    'Lighting that contradicts the time of day named in the setting — model either ignores one or produces garbage.',
    'Conflicting color temperatures without justification (daylight + tungsten in same frame) — fine if motivated by a window at dusk, gibberish otherwise.',
  ],
};

// ─── SECTION 3 — CAMERA VOCABULARY (re-exported from visualLanguage.js) ──────

/**
 * Shot types that render well across Veo 3.1, Kling v3, PixVerse v4.5, Wan 2.5.
 * Mirror of visualLanguage.js SHOT_TYPES — kept here so the writer has the
 * full vocabulary without needing a second import.
 */
export const SHOT_TYPES = {
  extreme_wide: 'Landscape / environment. Subject tiny or absent. Establishes SCALE. Best for awe, isolation.',
  wide: 'Full body + significant environment. Subject visible, context dominant. Establishing.',
  medium_wide: 'Subject from waist up, environment still reads. Workhorse.',
  medium: 'Subject from waist up tight. Workhorse for dialogue/action.',
  medium_close: 'Subject from chest up. Emotional register enters.',
  close_up: 'Subject head + shoulders. Emotion primary. Environment recedes.',
  extreme_close_up: 'Face / eye / hand / object detail. Maximum emotional intensity.',
  insert: 'Just a detail — a watch, a wound, a document. Inserts break rhythm and land meaning. Easiest to animate.',
  over_shoulder: 'Viewer looks past a foreground subject at another. Witness or confrontation.',
  pov: 'First-person perspective. Viewer IS the subject.',
  tracking: 'Moving camera follows subject. Dynamic — avoid on fast AI video models that stumble on camera motion.',
  aerial: 'Overhead / drone. God view. Works well statically; motion is high-risk for AI models.',
};

/**
 * Camera movements, rated by AI-video-model render quality.
 */
export const CAMERA_MOVEMENTS = {
  safe: {
    static_hold: 'No movement. Safest. Highest-quality output. Use when in doubt.',
    slow_push_in: 'Dolly toward subject. Intimacy, intensity. Renders cleanly on all major models.',
    slow_pull_out: 'Dolly away. Reveal, release, scale. Clean render.',
    subtle_drift: 'Gentle lateral or floating motion. Adds life without asking too much of the model.',
    parallax_pan: 'Horizontal pan with clear foreground/background depth. Models handle the depth well if the prompt specifies layers.',
  },
  risky: {
    tracking: 'Camera follows a moving subject. Works on Veo and Kling v3 if the subject motion is modest.',
    orbit: 'Camera circles subject. Hit-or-miss. Shorter durations (3-4s) render better than long.',
    crane_rise: 'Camera rises or falls vertically. Works if the subject is static.',
    handheld_subtle: 'Micro-movement suggesting handheld. Descriptive prompt word; usually fakes cleanly.',
  },
  avoid: {
    whip_pan: 'Rapid horizontal pan. Blurs the subject beyond recognition. Most models fail.',
    crash_zoom: 'Sudden extreme zoom. Breaks temporal coherence. Fails.',
    rapid_dolly: 'Fast camera move through space. Models stutter or smear.',
    complex_choreography: 'Multi-axis movement (e.g., "tracking + orbiting + tilting up"). Models pick one axis at best.',
  },
};

// ─── SECTION 4 — DEPTH & COMPOSITION ─────────────────────────────────────────

export const DEPTH_RULES = {
  three_layer_rule: 'Every cinematic prompt names a FOREGROUND, MIDGROUND, and BACKGROUND. Without these layers specified, AI models flatten the image. Example: "Sharp foreground hand holding a letter, soft midground figure of a woman at a window, blurred background cityscape through glass."',
  depth_of_field: {
    shallow: '85mm equivalent. Subject sharp, background heavily blurred. Emotion, intimacy, separation.',
    medium: '50mm equivalent. Natural perception. Documentary, conversational.',
    deep: '24mm equivalent. Everything in focus. Environmental, journalistic, grand.',
  },
  lens_feel: {
    wide_28mm: 'Environmental. Mild distortion. Grand, sweeping. Good for establishing.',
    normal_50mm: 'Matches human vision. Invisible, documentary feel.',
    portrait_85mm: 'Flattering compression. Subject pops against bokeh background. Emotion.',
    telephoto_135mm: 'Heavy compression. Layers stack. Voyeuristic, surveillance, isolated subject.',
    macro: 'Extreme close focus. Insert shots, eye details, textures.',
  },
  composition_principles: {
    rule_of_thirds: 'Subject off-center on the 1/3 line. Natural, breathing room.',
    centered: 'Subject dead-center. Confrontational, symmetrical, iconic. Use sparingly.',
    negative_space: 'Large empty area framing the subject. Isolation, significance, focus.',
    leading_lines: 'Diagonals that guide the eye to the subject. Roads, walls, architecture.',
    frame_within_frame: 'Subject seen through a doorway, window, arch. Surveillance, distance, voyeurism.',
    low_angle: 'Camera below subject. Power, heroism, dread.',
    high_angle: 'Camera above subject. Vulnerability, diminishment, surveillance.',
    dutch_angle: 'Camera tilted. Unease, instability. Use sparingly — easy to over-use.',
  },
};

// ─── SECTION 5 — MATERIAL & TEXTURE VOCABULARY ───────────────────────────────

/**
 * Texture words that render as physical detail in AI image models. The
 * difference between an image that looks PHOTOGRAPHED and one that looks
 * RENDERED is usually specific texture.
 */
export const TEXTURE_VOCABULARY = {
  cold_hard: ['brushed concrete', 'polished granite', 'chrome', 'stainless steel', 'institutional tile', 'wet asphalt', 'chain-link', 'corrugated metal', 'frosted glass'],
  warm_soft: ['worn denim', 'wool blanket', 'raw linen', 'aged leather', 'candlelit timber', 'hand-thrown ceramic', 'unfinished oak', 'velvet', 'brushed cotton'],
  organic: ['condensation on glass', 'dust motes in sunbeams', 'dried paint on skin', 'smoke in still air', 'water beads on a leaf', 'coffee ring on paper', 'moss on stone'],
  wear_and_age: ['peeling paint', 'fingerprint smears', 'scuffed linoleum', 'patina on brass', 'coffee-stained paperwork', 'dog-eared pages', 'faded upholstery'],
  industrial: ['hot breath on cold metal', 'oil sheen on water', 'rust on rebar', 'welding sparks', 'grease-blackened hands', 'concrete dust'],
  luxury: ['specular highlights on marble', 'brass fixtures catching warm light', 'silk with visible weave', 'polished mahogany grain', 'hand-brushed gold leaf'],
};

// ─── SECTION 6 — TIME, WEATHER, ATMOSPHERE ───────────────────────────────────

export const TIME_AND_ATMOSPHERE = {
  times_of_day: {
    pre_dawn: 'Indigo sky, single streetlight, steam from vents. Possibility, beginning, solitude.',
    golden_hour_morning: 'Long horizontal sunlight from frame-side. Warm amber. Optimism, awakening.',
    mid_morning: 'Diffused daylight, clean shadows. Documentary, matter-of-fact.',
    midday: 'Overhead sun, hard vertical shadows. Harsh, exposed, unflattering. Truthful.',
    afternoon: 'Warm diffused light. Workday, settled, banal.',
    golden_hour_evening: 'Sunset, warm orange-pink, long shadows. Nostalgia, resolution, endings.',
    blue_hour: 'Minutes after sunset. Saturated blue sky, warm artificial lights glowing. Haunted, liminal, possibility.',
    night: 'Practical lights dominate. Blue-tinged shadow. Mystery, introspection, intimacy.',
    deep_night: 'Only motivated practicals. Most of frame in shadow. Alienation, dread, isolation.',
  },
  weather: {
    clear: 'High contrast, hard shadows. Depending on time-of-day: sunny, bright, harsh, or cool.',
    overcast: 'Diffused even light. No hard shadows. Cool, melancholic, documentary, analytical.',
    rain: 'Reflective wet surfaces, streaked windows. Isolation, longing, cinematic.',
    fog: 'Layered planes of atmosphere. Mystery, compression, claustrophobia. Separates fore/mid/background.',
    snow: 'High key, cold color temperature. Silence, purity, danger depending on context.',
    storm_light: 'Dark clouds with shafts of light breaking through. Drama, revelation, apocalyptic.',
  },
  atmospheres: {
    claustrophobic: 'Close framing, low ceilings, overhead lighting, shallow DoF, subject pushed to frame edge.',
    expansive: 'Wide shot, deep focus, natural light, horizon visible, subject small in frame.',
    clinical: 'High-key lighting, even fluorescent or daylight, sterile surfaces, cool color temperature.',
    nostalgic: 'Warm color grade, shallow DoF, soft edges, window light, worn materials.',
    oppressive: 'Top-down lighting, concrete or tile surfaces, desaturated palette, tight framing.',
    awe: 'Wide establishing shot, scale contrast (small figure, vast environment), warm backlit rim, rich saturation.',
    intimate: 'Close-up, soft key from a practical, shallow DoF, warm color temperature, visible texture.',
  },
};

// ─── SECTION 7 — MOTION LANGUAGE (VIDEO-SPECIFIC) ────────────────────────────

export const MOTION_LANGUAGE = {
  separation: 'CAMERA motion and SUBJECT motion are different. Name them separately. "Static camera, subject walks through frame from right to left" is clearer than "tracking shot of a person walking" — and renders more reliably on AI video models.',
  subject_motion_hierarchy: {
    micro: 'Breath, blink, gentle head turn, fabric drifting. AI video models handle these beautifully even at low duration.',
    gestural: 'Hand reaching, head turning, seated posture shift. Clean render.',
    locomotive: 'Walking, turning, standing up. Works but needs clear subject definition in the base image.',
    dynamic: 'Running, jumping, struggling. Higher risk — often produces warping or limb artifacts.',
  },
  camera_motion_hierarchy: {
    static_hold: 'No camera motion. Highest quality output. Use when in doubt.',
    slow_push: 'Dolly toward subject. Clean. Works on every major model.',
    slow_pull: 'Dolly away. Clean. Works on every major model.',
    parallax_pan: 'Horizontal with depth layers. Clean if layers are specified.',
    tracking_stable: 'Camera follows a modestly-moving subject. OK on Veo, Kling v3.',
    avoid: 'Whip pans, crash zooms, rapid dollies, complex multi-axis movement.',
  },
  write_for_video_tips: [
    'Name the camera state and the subject state SEPARATELY.',
    'Prefer ONE motion per clip. "The camera slowly pushes in on her face" beats "The camera tracks alongside her as she walks and turns to look at the phone ringing."',
    'AI video models interpret motion from the PROMPT + the starting image. If the starting image is ambiguous, the motion will be too.',
    'Duration affects quality. 4-6 seconds renders better than 8-10 on most models. Longer = more drift.',
    'For Veo 3.1: duration must be exactly 4s, 6s, or 8s (not 5s, 7s).',
  ],
};

// ─── SECTION 8 — CHARACTER CONSISTENCY PROTOCOL ──────────────────────────────

export const CHARACTER_CONSISTENCY = {
  principle: 'A recurring character must look IDENTICAL across every scene they appear in. AI image models will vary output if given varying descriptions. The solution: describe the character ONCE, verbatim, and reference by ROLE only in individual scene prompts.',
  the_protocol: {
    define_once: 'In the production package\'s character_references array, define each recurring character with PRECISE physical details: age, build, skin tone, hair color/style/length, distinctive features, signature clothing. This description is stored.',
    reference_by_role: 'In individual visual_prompts, refer to the character by ROLE only: "the founder", "the detective", "the older sibling". Never describe their appearance again inside the prompt.',
    auto_injection: 'The system automatically injects the stored character description into every prompt that tags their character_id. If the writer also describes appearance inline, the description appears TWICE — bloating the prompt past the model\'s useful token budget.',
    brackets_notation: 'When a character reference appears inline as [role: description] (e.g., [founder: mid-30s woman, dark shoulder-length hair, navy blazer]), the Cohesive Prompt Builder treats it as VERBATIM and never paraphrases. Character identity survives through the pipeline.',
  },
  failure_modes: [
    'Describing the character\'s appearance inside every visual prompt — produces subtly different people in each scene.',
    'Using vague role names across prompts ("the guy" then "the man" then "he") — the model sometimes renders them as different people.',
    'Forgetting to tag character_id on a prompt that does include the character — the auto-injection skips that prompt, producing a random-looking person.',
    'Paraphrasing the stored description ("mid-30s woman" → "a young woman") — visual drift across the piece.',
  ],
};

// ─── SECTION 8.5 — MULTI-SHOT COVERAGE (WITHIN A SINGLE BEAT) ────────────────

/**
 * Multi-shot coverage is the practice of describing ONE narrative moment
 * (a beat) via MULTIPLE shots from different angles, rather than forcing
 * the whole beat into one long clip.
 *
 * Critical distinction:
 *   - SCENE CONTINUITY (Section 9)    — across DIFFERENT moments of the piece.
 *   - MULTI-SHOT COVERAGE (this)      — within ONE moment, multiple angles.
 *
 * The Shorts schema already supports this: visual_prompts is an array of
 * 1-4 prompts per beat. The writer just wasn\'t told when or how to use
 * more than one.
 *
 * Why it matters for AI pipelines specifically:
 *   - AI video models render 4-6 second clips far better than 8-10s.
 *   - Three 4-second shots covering a 12-second beat produce MORE usable
 *     footage than one 12-second attempt.
 *   - Each shot generates independently. The character_ids tag enforces
 *     consistent character identity across shots via auto-injection.
 *   - The [BEAT] pause markers in the voiceover align naturally with edit
 *     points between shots — the [BEAT] IS the cut.
 */
export const MULTI_SHOT_COVERAGE = {
  concept: 'A single narrative beat covered by MULTIPLE shots of the same moment from different angles. Standard practice in film editing; ideal for AI video pipelines because individual 4-6s clips render more cleanly than single long clips.',
  when_to_use: [
    'Climax beats (usually 8-15s with multiple revelations separated by [BEAT] markers) — one shot per revelation.',
    'Context beats that need to establish CHARACTER + SETTING + one critical PROP — cover each element with its own shot.',
    'Escalation beats stacking 2-3 pieces of evidence — one shot per piece.',
    'Any beat where the voiceover is longer than 5-6 seconds — one continuous clip at that length strains AI models.',
  ],
  when_NOT_to_use: [
    'Hook beats under 4 seconds — a single arresting image is stronger than coverage.',
    'Kicker beats where the final line is one quotable sentence — one clean shot lands the line harder than a cut.',
    'Any beat where the voiceover delivers a single continuous idea — cutting within one idea is editing noise.',
  ],
  canonical_patterns: {
    master_coverage_detail: {
      name: 'Master → Coverage → Detail',
      description: 'Classic 3-shot pattern. Wide establishing → Medium shot → Insert or close-up of a critical detail.',
      shot_count: 3,
      best_for: 'Context beats, escalation beats where you need to orient the viewer and then drive to a specific item.',
      example: 'Beat: "Her kitchen. The laptop glowing on the table. And the email subject line she has been avoiding for six months."\n  Shot 1 (4s, WIDE): the kitchen, predawn light, laptop glowing\n  Shot 2 (4s, MEDIUM): the founder seated, face lit by screen\n  Shot 3 (4s, INSERT): the email subject line on screen, cursor blinking',
    },
    intensification: {
      name: 'Intensification (Medium → Close → Extreme Close)',
      description: 'Each shot tighter than the last. Emotion compresses as the visual field narrows. The viewer feels cornered.',
      shot_count: 3,
      best_for: 'Climax beats, reveal beats, confession beats — any moment where emotional pressure is building toward a peak.',
      example: 'Beat: "Then February 2026 — Mojang confirmed it. [BEAT] The glitch was real. [BEAT] It would never come back."\n  Shot 1 (4s, MEDIUM): developer at laptop, confirmation email visible\n  Shot 2 (4s, CLOSE-UP): his face, screen glow, no reaction yet\n  Shot 3 (4s, EXTREME CLOSE-UP): his eyes — the realisation landing',
    },
    reverse_intensification: {
      name: 'Reverse-Intensification (Close → Medium → Wide)',
      description: 'Pulls back after an intense moment. Opens up the space. Lets the viewer breathe.',
      shot_count: 3,
      best_for: 'Kicker beats after a peaked climax, resolution beats, final pullbacks where the piece "releases" its tension.',
      example: 'Beat: "So the question isn\'t whether you got a raise. It\'s whether your raise got you."\n  Shot 1 (3s, CLOSE-UP): his face, quiet\n  Shot 2 (3s, MEDIUM): him at the empty desk, phone face-down\n  Shot 3 (3s, WIDE): the empty open-plan office at dawn, one light on',
    },
    establish_and_insert: {
      name: 'Establish and Insert',
      description: 'Efficient 2-shot pattern. One wide establishing shot, one insert of the critical prop/detail.',
      shot_count: 2,
      best_for: 'Context beats with tight time budgets, escalation beats where the evidence IS a specific document/object.',
      example: 'Beat: "The seller agreement. 300 pages. And the clause every founder skips."\n  Shot 1 (4s, WIDE): a printed stack of the agreement on a desk, corner lit by window\n  Shot 2 (4s, INSERT): one specific paragraph highlighted in yellow, the clause number legible',
    },
    shot_reverse_shot: {
      name: 'Shot / Reverse Shot',
      description: 'Two-angle dialogue coverage. Alternates between two subjects on opposite sides of a conversation.',
      shot_count: '2-4',
      best_for: 'Character-driven beats where two people are in conflict, dialogue, negotiation. Rare in short-form but useful for Series episodes.',
      eyeline_note: 'The 180° rule applies — once you establish who is on which side of the frame, DO NOT cross the invisible line between them. If character A is on the left in shot 1, A stays on the left in every subsequent shot of this beat.',
    },
  },
  continuity_constraints: {
    rule: 'All shots within ONE beat cover the SAME MOMENT from different angles. Everything EXCEPT the camera position and framing must be identical.',
    must_match: [
      'Character pose, gesture, wardrobe, hair — the character is at one moment in time.',
      'Lighting direction, source, color temperature — same lighting state across all shots in the beat.',
      'Setting and environment — same room, same props, same time of day.',
      'Screen direction — if the subject moves right in shot 1, they move right in shot 2. Reversing direction mid-beat disorients the viewer.',
      'character_id tags — tag the character in EVERY shot they appear in so auto-injection keeps their description consistent.',
    ],
    may_vary: [
      'Shot type and framing (wide → close-up).',
      'Camera angle (eye-level → low angle) — but stay consistent with the 180° rule.',
      'Focus point (broad focus on the environment → tight focus on an object).',
      'Camera motion (static hold on one shot, slow push on another).',
    ],
  },
  the_180_degree_rule: {
    rule: 'For multi-shot coverage involving two subjects, mentally draw a line between them. All camera angles must come from the SAME SIDE of that line. Crossing it in mid-beat disorients the viewer — suddenly the subjects appear to swap sides of the frame.',
    consequence_of_violation: 'The viewer\'s spatial model of the scene breaks. They momentarily cannot tell who is who, or which direction anyone is facing.',
    when_it_matters_most: 'Shot-reverse-shot coverage. Two-character beats. Any beat where subjects\' positions relative to each other carry meaning.',
  },
  beat_edit_alignment: {
    principle: 'The [BEAT] pause markers in the voiceover should ALIGN with shot transitions. Each [BEAT] is a natural edit point.',
    rule: 'If a climax has three revelations separated by two [BEAT] pauses, cover it with three shots. Shot 1 plays during revelation 1, the [BEAT] pause IS the cut, Shot 2 plays during revelation 2, etc.',
    why: 'Cuts on [BEAT] feel motivated. Cuts mid-sentence feel random. The rhythm of [BEAT] pauses and the rhythm of edits should be the same rhythm.',
  },
  ai_pipeline_notes: {
    independent_generation: 'Each visual_prompt in the beat array generates INDEPENDENTLY. They are not chained — each shot gets its own starting image from the image model, then its own animation from the video model.',
    character_auto_injection: 'Tag character_ids on EVERY shot in the beat where that character appears. Auto-injection enforces identical character descriptions across all shots, preventing subtle appearance drift within the beat.',
    last_frame_chaining: 'Last-frame chaining (see Section 9 — Scene Continuity) applies BETWEEN beats, not within a multi-shot beat. Within a beat, each shot starts from a new reference, informed by the beat\'s shared visual style and character references.',
    duration_hints: 'Keep duration_hint_seconds on each shot to 3-6 seconds. Shorter shots feel punchy and render cleaner. A beat made of three 4s shots feels faster-paced than one 12s shot — AND renders better.',
  },
  failure_modes: [
    'One long single shot for an 8-15 second beat — renders poorly, no visual rhythm, the viewer has no reason to keep watching after the first 3 seconds.',
    'Multi-shot coverage with INCONSISTENT wardrobe, lighting, or character appearance — breaks continuity, feels like multiple scenes glued together.',
    'Cutting between shots at a random point mid-sentence — feels arbitrary. Cut on [BEAT] pauses, action, or revelation shifts.',
    'Crossing the 180° line without an establishing wide shot first — spatial disorientation.',
    'Changing the TIME OF DAY or LIGHTING CONDITIONS between shots in the same beat — signals a different scene, not coverage.',
    'Forgetting to tag character_id on some shots in the beat — the untagged shots render a subtly different-looking character.',
  ],
};

// ─── SECTION 9 — SCENE CONTINUITY PROTOCOL ───────────────────────────────────

export const SCENE_CONTINUITY = {
  principle: 'A Short with 6-12 visual prompts must feel like ONE piece of content, not a slideshow of disconnected images. Three mechanisms enforce continuity.',
  mechanisms: {
    shot_ladder: 'Shots CLIMB through the piece toward the climax, then release. A piece that stays at medium-shot throughout feels flat. The ladder reads: wide establishing (hook) → medium_close (context) → close_up (escalation) → extreme_close_up (climax) → wide pullback (kicker). Not rigid — but the principle of ascent + release should always be present.',
    visual_rhyme: 'The HOOK visual and the CLIMAX visual should ECHO each other in composition while TRANSFORMING in meaning. Example: hook = close-up of a wedding ring on a table; climax = same ring, same composition, on a severed hand. The echo hits the viewer subconsciously as "this is resolved." This is what makes a 60-second video feel like a film.',
    color_journey: 'The palette EVOLVES through the piece. Not one color grade — a journey. Warm amber (hook) → cold blue (context) → desaturated (escalation) → a single crimson accent appears → kicker flooded in that crimson. Even a subtle journey is noticeable and raises perceived production value.',
    motif: 'One object / symbol / image that appears in MOST beats and TRANSFORMS in meaning. The folded letter on a pillow (beat 1) → unfolded (beat 3) → held in hands (beat 5) → torn in half (beat 7). The motif is the visual through-line. Without one, a piece feels like separate scenes.',
  },
  last_frame_chaining: 'For Shorts in Continuous mode, each scene\'s LAST FRAME becomes the next scene\'s STARTING image. The writer should think of the piece as a continuous camera / scene flow — not 6 disconnected clips. Props, lighting, wardrobe, and environment should feel persistent. Fresh scenes in Exciting mode still honor CHARACTER consistency even if the environment changes.',
  failure_modes: [
    'Flat shot ladder (all medium shots) — piece feels unstructured.',
    'No visual rhyme — ending feels unrelated to opening.',
    'One color grade throughout — piece feels monotone regardless of script quality.',
    'No motif — piece feels like disconnected scenes.',
    'Describing each scene as if it exists in isolation — forgets the viewer is tracking continuity across the whole piece.',
  ],
};

// ─── SECTION 10 — AI MODEL PITFALLS & WHAT RENDERS WELL ──────────────────────

export const MODEL_RENDERING_NOTES = {
  image_models: {
    renders_well: [
      'Photographic subjects with named lens (85mm, 50mm).',
      'Single-subject portraits with clear lighting direction.',
      'Interior scenes with practicals (lamps, screens, windows).',
      'Close-up details of objects (watches, documents, hands).',
      'Established cinematographic language (shallow DoF, rim light, golden hour).',
      'Material/texture richness (brushed concrete, condensation, dust motes).',
    ],
    struggles_with: [
      'Hands in complex positions — prefer hands holding objects, or hands off-frame.',
      'Text on signs, screens, documents — let text overlay handle textual content.',
      'Multi-subject group scenes (3+ people) with distinct clothing/features — characters blend.',
      'Symmetrical complex symbols — logos, intricate text, complex watermarks.',
      'Real-world brand logos — always omit or describe generically ("a laptop", not "a MacBook").',
    ],
  },
  video_models: {
    veo_3_1: 'Best for photographic realism. Handles camera motion well. Fails on rapid pans and complex multi-axis moves. Duration must be 4s / 6s / 8s. CANNOT handle white-background reference images for R2V.',
    veo_3_1_lite: 'Cheaper Veo. Similar strengths, slightly lower fidelity. Same duration constraints.',
    kling_v3_pro: 'Excellent prompt adherence. Handles dynamic subject motion better than Veo. Accepts broader duration strings.',
    pixverse_v6: 'Best for stylized/anime. Unique audio support via generate_audio_switch.',
    wan_pro: 'Good general-purpose. No duration parameter accepted.',
    general_rule: 'Prefer short durations (4-6s), static or slow camera, single dominant subject motion. The simpler the prompt in terms of motion, the cleaner the render.',
  },
};

// ─── SECTION 11 — BRAND-FREE CINEMATOGRAPHY ──────────────────────────────────

/**
 * Brand names (films, studios, directors) in prompts frequently trigger content
 * policy on Veo 3.1 and cause R2V/I2V failures. Describe the LOOK using
 * cinematographic language instead.
 */
export const BRAND_FREE_DESCRIPTORS = {
  rule: 'Never reference real films, studios, directors, or branded aesthetics in prompts. Translate the intended look into cinematographic vocabulary.',
  translations: {
    'Wes Anderson look': '"Centered symmetrical composition, pastel palette, flat overhead lighting, vintage film grain, 35mm lens feel"',
    'Christopher Nolan look': '"IMAX-scale wide shots, high contrast, practical sources only, cool desaturated palette, grounded cinematic realism"',
    'Pixar look': '"3D animated characters with soft subsurface scattering on skin, exaggerated proportions, warm key light with vibrant fill, family-film aesthetic"',
    'Cocomelon look': '"3D children\'s animation with bright saturated primaries, soft rounded character designs, cheerful even lighting, 16:9 landscape"',
    'Noir look': '"Black and white, high contrast, venetian-blind shadows across the subject, single hard side-key, deep blacks"',
    'Documentary look': '"Motivated practical lighting only, shallow DoF on subject, slight handheld feel, neutral color grade, 50mm normal lens"',
    'Horror look': '"Low-key lighting, bottom-up light source, desaturated with a single saturated accent (often red or green), dutch angle, tight framing"',
  },
  always_omit: ['film studio names', 'director names', 'specific film titles', 'brand/product names (MacBook, iPhone, Nike, etc.)', 'celebrity names'],
};

// ─── COMPOSITION HELPERS — SYSTEM PROMPT BUILDERS ────────────────────────────

/**
 * Build the Visual Grammar section for system-prompt injection.
 *
 * Options:
 *   format: 'full' | 'compact' | 'micro'
 *     - full    — every section (Shorts, Series, Autopsy)
 *     - compact — anatomy + lighting + continuity (Carousels, Posts, Podcast thumb)
 *     - micro   — anatomy + one-frozen-moment rule (Ads, Thumbnails)
 */
export function buildVisualGrammarSection({ format = 'full' } = {}) {
  const sections = [];

  // Anatomy — required at every tier
  sections.push(`═══ VISUAL PROMPT ANATOMY — FIVE PARTS, IN ORDER ═══

Every visual prompt, at every scale, follows this five-part structure. The ORDER matters — AI image models weight earlier tokens more heavily.

1. SUBJECT (the noun) — the specific thing the viewer\'s eye goes to first. Not "a person" — "a mid-thirties founder leaning back from a laptop, hand on her temple."
2. ACTION / STATE (the frozen moment) — describe ONE instant, not a sequence. Not "she walks to the door" — "her hand on the brass doorknob, knuckles white, hallway light cutting across her wrist."
3. SETTING (what\'s visible) — only the part of the environment in this frame. Not "in an office" — "a cluttered corner of a shared-workspace kitchen, filter coffee station in the near background."
4. LIGHTING (source + direction + quality + color) — "single warm practical lamp from frame-left, deep shadow fill, tungsten color temperature." Never "dim lighting."
5. COMPOSITION + TEXTURE — shot type, depth of field, camera angle; then tactile detail: "85mm shallow DoF, eye-level, bokeh kitchen appliances. Scuffed linoleum floor, fingerprint smears on the laptop screen."

THE ONE FROZEN MOMENT RULE:
The image model creates ONE frame. Give it ONE moment to freeze. A prompt that describes a sequence ("she walks across the room and opens the door") confuses the model and often produces blurred or impossible compositions.`);

  // Lighting vocabulary — compact/full
  if (format !== 'micro') {
    sections.push(`═══ LIGHTING VOCABULARY — NAME THE LIGHT ═══

"Dramatic lighting" tells the model nothing. Use cinematographic terms.

DIRECTIONS: key_front (flat, catalogue) / key_45 (classic portrait) / side (tension, confession) / rim (heroic, mysterious) / back (silhouette, power) / top_down (institutional, oppressive) / window (domestic, truthful) / practical (motivated by lamp/screen/fire).

QUALITIES: hard (sharp shadows, drama) / soft (wrapped, flattering) / diffused (overcast calm) / specular (reflective luxury).

NAMED SETUPS: rembrandt (triangle on cheek) / split (half-and-half, division) / butterfly (glamour, overhead) / low_key (noir, thriller) / high_key (commercial, uplifting) / motivated_practical (realism, documentary).

COLOR TEMPERATURES: candle 1800K (intimate, dangerous) / tungsten 3200K (domestic, nostalgic) / golden_hour 3500-4000K (aspirational) / daylight 5500K (documentary) / overcast 6500K (melancholic) / blue_hour 7500K (haunted, liminal) / fluorescent 4000K-green (sterile, depressing).

RULE: Always name SOURCE + DIRECTION + QUALITY + COLOR. "Single overhead fluorescent, flickering, cool-green 4000K, no fill" beats "dim lighting" every time.`);
  }

  // Shot + camera + composition — full only
  if (format === 'full') {
    sections.push(`═══ CAMERA & COMPOSITION ═══

SHOT TYPES (from wide to tight): extreme_wide (SCALE) / wide (establishing) / medium_wide (workhorse) / medium / medium_close (emotion enters) / close_up (emotion primary) / extreme_close_up (maximum intensity) / insert (detail — easiest to animate) / over_shoulder / pov.

CAMERA MOVEMENT (graded for AI video models):
- SAFE — static_hold, slow_push_in, slow_pull_out, subtle_drift, parallax_pan. Clean render across Veo / Kling / PixVerse / Wan.
- RISKY — tracking, orbit, crane_rise, handheld_subtle. Works if subject motion is modest.
- AVOID — whip_pan, crash_zoom, rapid_dolly, multi-axis choreography. AI models fail these.

THREE-LAYER DEPTH RULE: Every cinematic prompt names FOREGROUND / MIDGROUND / BACKGROUND. Without these layers, AI models flatten the image. "Sharp foreground hand holding a letter, soft midground figure of a woman at a window, blurred background cityscape through glass."

DEPTH OF FIELD: shallow (85mm equiv — intimacy, separation) / medium (50mm — documentary) / deep (24mm — environmental, grand).

COMPOSITION PRINCIPLES: rule_of_thirds (natural breathing) / centered (iconic, use sparingly) / negative_space (isolation, significance) / leading_lines (guide eye) / frame_within_frame (voyeurism, distance) / low_angle (power, dread) / high_angle (vulnerability, surveillance) / dutch_angle (unease — overuse fails).`);
  }

  // Material / texture — full + compact
  if (format !== 'micro') {
    sections.push(`═══ MATERIAL & TEXTURE — WHAT THE VIEWER CAN TOUCH ═══

The difference between an image that looks PHOTOGRAPHED and one that looks RENDERED is usually specific texture.

COLD / HARD: brushed concrete, polished granite, chrome, stainless steel, institutional tile, wet asphalt, chain-link, corrugated metal, frosted glass.

WARM / SOFT: worn denim, wool blanket, raw linen, aged leather, candlelit timber, hand-thrown ceramic, unfinished oak, velvet.

ORGANIC: condensation on glass, dust motes in sunbeams, smoke in still air, water beads on a leaf, coffee ring on paper, moss on stone.

WEAR & AGE: peeling paint, fingerprint smears, scuffed linoleum, patina on brass, coffee-stained paperwork, dog-eared pages.

Every cinematic prompt should name at least ONE tactile detail. A kitchen "with condensation on the window, coffee ring on the counter, fingerprint smears on the laptop" feels REAL. A kitchen described only as "modern and clean" reads as rendered.`);
  }

  // Time and atmosphere — full only
  if (format === 'full') {
    sections.push(`═══ TIME, WEATHER, ATMOSPHERE ═══

TIMES OF DAY (each a distinct mood): pre_dawn (indigo, possibility) / golden_hour_morning (optimism, awakening) / midday (harsh, truthful) / golden_hour_evening (nostalgia, endings) / blue_hour (haunted, liminal) / night (intimate, introspective) / deep_night (alienation, dread).

WEATHER: clear (hard contrast) / overcast (analytical, melancholic) / rain (isolation, longing) / fog (compression, mystery) / snow (purity or danger) / storm_light (apocalyptic drama).

ATMOSPHERE → VISUAL TRANSLATION:
- claustrophobic → close framing, low ceiling, overhead light, shallow DoF, subject pushed to frame edge.
- expansive → wide shot, deep focus, natural light, horizon visible, subject small.
- clinical → high-key, fluorescent or daylight, sterile surfaces, cool color temp.
- nostalgic → warm grade, shallow DoF, soft edges, window light, worn materials.
- oppressive → top-down lighting, concrete/tile, desaturated, tight framing.
- awe → wide establishing, scale contrast, warm backlit rim, rich saturation.
- intimate → close-up, soft key from a practical, shallow DoF, warm color temp.

Abstract moods always translate to one of these physical setups. "Eerie" alone is not a prompt; "eerie = green-tinged fluorescent flicker, one bulb dead, wet floor reflecting the remaining light" IS a prompt.`);
  }

  // Motion (video-specific) — full only
  if (format === 'full') {
    sections.push(`═══ MOTION — CAMERA vs SUBJECT ═══

CAMERA motion and SUBJECT motion are different. Name them SEPARATELY. "Static camera, subject walks through frame right-to-left" is clearer than "tracking shot of a walking person" — and renders more reliably on AI video models.

SUBJECT MOTION HIERARCHY (low risk → high risk):
- MICRO (breath, blink, fabric drift) — clean on every model.
- GESTURAL (hand reaching, head turn, posture shift) — clean.
- LOCOMOTIVE (walking, standing up) — works with clear subject definition.
- DYNAMIC (running, jumping) — higher risk of limb warping and temporal artifacts.

CAMERA MOTION HIERARCHY (prefer top, avoid bottom):
- static_hold → highest quality. Use when in doubt.
- slow_push / slow_pull → clean, universal.
- parallax_pan → clean if layers are specified.
- tracking_stable → OK on Veo, Kling v3 with modest subject motion.
- AVOID: whip_pan, crash_zoom, rapid_dolly, multi-axis moves.

WRITE FOR VIDEO:
- ONE motion per clip ("camera slowly pushes in" beats "camera tracks + zooms + tilts up").
- AI video models interpret motion from PROMPT + starting image. Ambiguous start = ambiguous motion.
- 4-6 second clips render better than 8-10s. Longer = more drift.
- Veo 3.1: duration must be exactly 4s, 6s, or 8s — not 5s, 7s.`);
  }

  // Character consistency — full + compact
  if (format !== 'micro') {
    sections.push(`═══ CHARACTER CONSISTENCY — THE AUTO-INJECTION PROTOCOL ═══

A recurring character must look IDENTICAL across every scene. AI image models vary output when given varying descriptions. Solution: describe the character ONCE, verbatim, and reference by ROLE only in individual scene prompts.

THE PROTOCOL:
1. DEFINE ONCE — in character_references, give each character PRECISE physical details: age, build, skin tone, hair, distinctive features, signature clothing.
2. REFERENCE BY ROLE — in individual visual_prompts: "the founder", "the detective", never describe appearance again.
3. AUTO-INJECTION — the system automatically injects the stored description into every prompt that tags their character_id. Describing appearance inline causes DOUBLE injection, which bloats the prompt past the model\'s useful token budget and degrades the render.
4. BRACKETS NOTATION — inline references [role: description] are preserved VERBATIM by the Cohesive Prompt Builder. Use this when a character must appear in a single inline reference.

FAILURES:
- Describing appearance in every prompt → different people per scene.
- Vague role names ("the guy" then "the man" then "he") → model sometimes renders different people.
- Forgetting to tag character_id on a prompt featuring the character → auto-injection skips it → random-looking person.
- Paraphrasing the stored description ("mid-30s woman" → "a young woman") → visual drift.`);
  }

  // Multi-shot coverage — full only (long beats are a Shorts/Series concern)
  if (format === 'full') {
    sections.push(`═══ MULTI-SHOT COVERAGE — WITHIN A SINGLE BEAT ═══

A single narrative BEAT is often longer than one clean AI video clip. Rather than forcing 10-15 seconds into one shot, COVER the beat with multiple shots of the SAME MOMENT from different angles. Standard practice in film. Ideal for AI pipelines — each 4-6s clip renders better than one 10s clip.

CRITICAL DISTINCTION:
- SCENE CONTINUITY (next section) = DIFFERENT moments across the piece.
- MULTI-SHOT COVERAGE (this section) = ONE moment, multiple angles.

WHEN TO USE:
- Climax beats (8-15s with multiple revelations separated by [BEAT] pauses) — one shot per revelation.
- Context beats establishing CHARACTER + SETTING + critical PROP — one shot per element.
- Escalation beats stacking 2-3 pieces of evidence — one shot per piece.
- Any beat where the voiceover is longer than 5-6 seconds.

WHEN NOT TO USE:
- Hook beats under 4 seconds — a single arresting image is stronger than a cut.
- Kicker beats where the last line is one quotable sentence — one clean shot lands it harder.
- Beats delivering one continuous idea — cutting mid-idea is editing noise.

CANONICAL PATTERNS:

1. MASTER → COVERAGE → DETAIL (3 shots): Wide establishing → Medium shot → Insert/close-up of the critical detail. Workhorse for context and escalation.

2. INTENSIFICATION (3 shots): Medium → Close-up → Extreme close-up. Each tighter than the last. Use for climaxes, reveals, confessions — emotion compresses as visual field narrows.

3. REVERSE-INTENSIFICATION (3 shots): Extreme close → Medium → Wide. Opens up after a peak. Use for kickers, resolutions — releases tension.

4. ESTABLISH AND INSERT (2 shots): Wide establishing + insert of the critical prop/detail. Efficient for tight context beats.

5. SHOT / REVERSE SHOT (2-4 shots): Two-angle dialogue coverage. Rare in short-form but useful for Series character beats. 180° RULE APPLIES — once a character is on the left, they stay on the left.

CONTINUITY CONSTRAINTS — everything EXCEPT camera position and framing must be IDENTICAL across shots in the same beat:
• Character pose, wardrobe, hair, gesture — same moment in time.
• Lighting direction, source, color temperature — the light hasn\'t moved between your cuts.
• Setting, props, time of day — same room, same moment.
• Screen direction — if subject moves right in shot 1, they move right in shot 2.
• character_id tags — tag on EVERY shot they appear in. Auto-injection keeps appearance consistent.

MAY VARY:
• Shot type and framing (wide → close-up).
• Camera angle (eye-level → low angle — within the 180° rule).
• Focus point (environmental → object-specific).
• Camera motion (static hold on one shot, slow push on another).

THE 180° RULE:
For two-subject coverage, draw a mental line between the subjects. All camera angles must come from the SAME SIDE of that line. Crossing it mid-beat makes subjects appear to swap sides of the frame — spatial disorientation.

[BEAT] PAUSES ARE EDIT POINTS:
The [BEAT] pause markers in voiceover should ALIGN with shot transitions. Three revelations separated by two [BEAT] pauses → three shots. The [BEAT] IS the cut. Cuts on [BEAT] feel motivated. Cuts mid-sentence feel random.

AI PIPELINE NOTES:
- Each visual_prompt generates INDEPENDENTLY. They\'re not chained within a beat.
- Last-frame chaining applies BETWEEN beats, NOT within a multi-shot beat.
- duration_hint_seconds: 3-6s per shot. Shorter shots feel punchy AND render better.
- A beat made of three 4s shots feels faster-paced than one 12s shot — and the total usable footage is higher quality.

FAILURE MODES:
- One 10-second shot for a long climax — renders poorly, no visual rhythm.
- Shifting wardrobe / lighting / time-of-day between shots — breaks continuity; feels like multiple scenes, not coverage.
- Cutting between shots mid-sentence (not on [BEAT], action, or revelation shift) — feels arbitrary.
- Crossing the 180° line without an establishing wide shot first — disorientation.
- Forgetting character_id on any shot — the untagged shot renders a subtly different-looking character.`);
  }

  // Scene continuity — full only
  if (format === 'full') {
    sections.push(`═══ SCENE CONTINUITY — THE FOUR MECHANISMS ═══

A piece with 6-12 visual prompts must feel like ONE piece of content, not a slideshow. Four mechanisms enforce continuity.

1. SHOT LADDER — shots CLIMB toward the climax, then release. Flat ladder (all medium) = flat piece. Example: wide (hook) → medium_close (context) → close_up (escalation) → extreme_close_up (climax) → wide pullback (kicker).

2. VISUAL RHYME — the HOOK visual and the CLIMAX visual ECHO each other in composition while TRANSFORMING in meaning. Hook = close-up of a wedding ring on a table; climax = same ring, same composition, on a severed hand. The echo hits subconsciously as "this is resolved."

3. COLOR JOURNEY — the palette EVOLVES. Not one color grade, a journey. Warm amber (hook) → cold blue (context) → desaturated (escalation) → single crimson accent appears → kicker flooded in crimson.

4. MOTIF — one object that appears in MOST beats and transforms in meaning. Folded letter on a pillow (beat 1) → unfolded (beat 3) → held in hands (beat 5) → torn (beat 7). The motif is the visual through-line.

LAST-FRAME CHAINING: in Continuous mode, each scene\'s LAST FRAME becomes the next scene\'s STARTING image. Think of the piece as a continuous camera flow, not 6 disconnected clips. Props, lighting, wardrobe, environment should feel persistent across scenes.

CHARACTER consistency applies even in Exciting mode (fresh environments) — the character\'s appearance stays locked even when the scene changes.`);
  }

  // Brand-free cinematography — full + compact
  if (format !== 'micro') {
    sections.push(`═══ BRAND-FREE CINEMATOGRAPHY ═══

Never reference real films, studios, directors, celebrity names, or branded aesthetics in prompts. They trigger Veo 3.1 content policy and cause R2V failures. Translate the look into cinematographic vocabulary.

- "Wes Anderson look" → "Centered symmetrical composition, pastel palette, flat overhead lighting, vintage film grain, 35mm lens feel"
- "Nolan look" → "IMAX-scale wide shots, high contrast, practical sources only, cool desaturated palette, grounded cinematic realism"
- "Pixar look" → "3D animated characters with soft subsurface scattering, exaggerated proportions, warm key with vibrant fill"
- "Noir look" → "Black and white, high contrast, venetian-blind shadows across subject, single hard side-key, deep blacks"
- "Documentary look" → "Motivated practicals only, shallow DoF on subject, slight handheld, neutral color grade, 50mm normal lens"
- "Horror look" → "Low-key, bottom-up source, desaturated with single saturated accent (red/green), dutch angle, tight framing"

Always omit: studio names, director names, film titles, product/brand names (MacBook → "a laptop"; Starbucks → "a takeaway coffee cup"), celebrity names.`);
  }

  // AI model rendering notes — full only (too long for compact/micro)
  if (format === 'full') {
    sections.push(`═══ AI MODEL RENDERING — WHAT WORKS, WHAT FAILS ═══

IMAGE MODELS (Nano Banana 2, Seedream, Flux 2, Imagen 4):
- RENDERS WELL: photographic subjects with named lens (85mm, 50mm); single-subject portraits with clear lighting direction; interiors with practicals; close-up details of objects; cinematographic language (shallow DoF, rim light, golden hour); material/texture richness.
- STRUGGLES: hands in complex positions (prefer hands holding objects or off-frame); text on signs/screens/documents (let text overlay handle it); multi-subject groups (3+ people) with distinct features (characters blend); complex symmetric symbols, logos, watermarks.

VIDEO MODELS:
- Veo 3.1 / Veo 3.1 Lite — best photorealism. Duration MUST be 4s, 6s, or 8s (not 5s, 7s). CANNOT handle white-background reference images for R2V — references need contextual scene backgrounds.
- Kling v3 Pro — excellent prompt adherence, handles dynamic subject motion better than Veo.
- PixVerse v6 — best for stylized/anime. Unique audio support via generate_audio_switch.
- Wan Pro — good general-purpose, no duration parameter.

GENERAL RULES:
- Short durations (4-6s) render better than longer.
- Static or slow camera with single dominant subject motion produces the cleanest output.
- The simpler the motion prompt, the more reliably it renders.`);
  }

  return sections.join('\n\n');
}

export default {
  PROMPT_ANATOMY,
  LIGHTING_VOCABULARY,
  SHOT_TYPES,
  CAMERA_MOVEMENTS,
  DEPTH_RULES,
  TEXTURE_VOCABULARY,
  TIME_AND_ATMOSPHERE,
  MOTION_LANGUAGE,
  CHARACTER_CONSISTENCY,
  MULTI_SHOT_COVERAGE,
  SCENE_CONTINUITY,
  MODEL_RENDERING_NOTES,
  BRAND_FREE_DESCRIPTORS,
  buildVisualGrammarSection,
};
