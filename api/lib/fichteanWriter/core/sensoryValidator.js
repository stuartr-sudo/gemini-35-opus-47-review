/**
 * Sensory Grounding Validator — deterministic post-generation check.
 *
 * Ensures each beat has at least one sensory detail. Sensory detail is
 * what separates "informative" from "felt". Without sensory grounding,
 * scripts feel like Wikipedia summaries. With it, they feel real.
 *
 * This is a DETERMINISTIC validator (no LLM call). It scans voiceover
 * text for sensory markers and reports beats that lack any.
 */

// ─── SENSORY MARKER DICTIONARIES ────────────────────────────────────────────

// Keywords that imply sensory engagement. Grouped by channel.
// Lowercase for matching. We match on word boundaries.

const AUDIO_MARKERS = [
  'loud', 'quiet', 'silence', 'silent', 'whisper', 'scream', 'shout', 'cry',
  'bang', 'crack', 'snap', 'thud', 'click', 'creak', 'rustle', 'hum',
  'buzz', 'hiss', 'roar', 'echo', 'ring', 'ringing', 'beep', 'boom',
  'siren', 'horn', 'laugh', 'laughter', 'gasp', 'sigh', 'breath', 'breathing',
  'footsteps', 'heartbeat', 'pulse', 'voice', 'voices', 'yelled', 'yelling',
  'muttered', 'mumbled', 'screamed', 'whispered', 'hear', 'heard', 'listen',
  'music', 'song', 'melody', 'rhythm', 'beat',
];

const VISUAL_MARKERS = [
  'flash', 'flicker', 'glow', 'glint', 'shine', 'gleam', 'sparkle', 'shimmer',
  'dark', 'darkness', 'black', 'white', 'red', 'blue', 'green', 'yellow',
  'golden', 'silver', 'neon', 'bright', 'dim', 'shadow', 'shadows', 'silhouette',
  'blurry', 'sharp', 'hazy', 'misty', 'clear', 'murky', 'foggy',
  'stared', 'staring', 'saw', 'seen', 'watched', 'watching', 'glimpsed',
  'burning', 'smoke', 'flame', 'flames', 'fire', 'ice', 'snow', 'rain',
  'sunlight', 'moonlight', 'lamplight', 'candlelight', 'screen',
];

const TACTILE_MARKERS = [
  'cold', 'warm', 'hot', 'freezing', 'burning', 'icy', 'wet', 'dry',
  'smooth', 'rough', 'soft', 'hard', 'sharp', 'dull', 'heavy', 'light',
  'trembling', 'shaking', 'shivering', 'sweating', 'clammy', 'sticky',
  'fabric', 'wool', 'silk', 'metal', 'glass', 'wood', 'stone', 'leather',
  'grabbed', 'pushed', 'pulled', 'squeezed', 'touched', 'brushed',
  'pressure', 'texture', 'weight',
];

const OLFACTORY_MARKERS = [
  'smell', 'smelled', 'scent', 'odor', 'odour', 'aroma', 'fragrance', 'stench',
  'sweet', 'sour', 'bitter', 'salty', 'umami', 'metallic', 'rotten',
  'perfume', 'cologne', 'smoke', 'coffee', 'bread', 'flowers', 'gasoline',
  'rotting', 'fresh', 'musty', 'mildew',
];

const TASTE_MARKERS = [
  'taste', 'tasted', 'tasting', 'bitter', 'sweet', 'sour', 'salty', 'spicy',
  'mouth', 'tongue', 'swallowed', 'chewed', 'bit', 'bite',
];

const MOVEMENT_MARKERS = [
  'ran', 'running', 'jumped', 'jumping', 'fell', 'falling', 'crashed', 'stumbled',
  'sprinted', 'dashed', 'rushed', 'walked', 'walking', 'crept', 'crawled',
  'lunged', 'leaped', 'slipped', 'spun', 'spun', 'tumbled', 'rolled',
  'reached', 'grabbed', 'snatched', 'dropped', 'threw', 'caught',
];

const SPECIFIC_DETAIL_MARKERS = [
  // Numbers and timestamps hint at specificity
  /\b\d{1,4}(am|pm|AM|PM)\b/,      // "3am", "11pm"
  /\b\d+(st|nd|rd|th)\b/,           // "1st", "23rd"
  /\$\d+/,                          // dollar amounts
  /\b\d+\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/i,  // durations
  /\b(19|20)\d{2}\b/,               // years
];

const ALL_TEXT_MARKERS = [
  ...AUDIO_MARKERS,
  ...VISUAL_MARKERS,
  ...TACTILE_MARKERS,
  ...OLFACTORY_MARKERS,
  ...TASTE_MARKERS,
  ...MOVEMENT_MARKERS,
];

// ─── DETECTION FUNCTION ────────────────────────────────────────────────────

/**
 * Check if a text contains any sensory marker.
 * Returns { hasSensory, matches, channels }
 */
function detectSensory(text) {
  if (!text) return { hasSensory: false, matches: [], channels: new Set() };

  const lower = text.toLowerCase();
  const matches = [];
  const channels = new Set();

  // Text marker match with word boundaries
  for (const [channelName, markers] of Object.entries({
    audio: AUDIO_MARKERS,
    visual: VISUAL_MARKERS,
    tactile: TACTILE_MARKERS,
    olfactory: OLFACTORY_MARKERS,
    taste: TASTE_MARKERS,
    movement: MOVEMENT_MARKERS,
  })) {
    for (const marker of markers) {
      const re = new RegExp(`\\b${marker}\\b`, 'i');
      if (re.test(lower)) {
        matches.push({ marker, channel: channelName });
        channels.add(channelName);
      }
    }
  }

  // Regex markers for specific details (numbers, timestamps, etc.)
  for (const regex of SPECIFIC_DETAIL_MARKERS) {
    const match = text.match(regex);
    if (match) {
      matches.push({ marker: match[0], channel: 'specific_detail' });
      channels.add('specific_detail');
    }
  }

  return { hasSensory: matches.length > 0, matches, channels };
}

// ─── VALIDATOR ─────────────────────────────────────────────────────────────

/**
 * Validate that each beat has sensory grounding.
 *
 * @param {object} pkg - Production package
 * @returns {object} Validation report
 */
export function runSensoryValidator(pkg) {
  if (!pkg?.beats?.length) {
    return { passed: false, error: 'No beats in package' };
  }

  const beatResults = [];
  const beatsMissingSensory = [];
  const channelCoverage = {
    audio: 0,
    visual: 0,
    tactile: 0,
    olfactory: 0,
    taste: 0,
    movement: 0,
    specific_detail: 0,
  };

  let totalSensoryMatches = 0;

  for (let i = 0; i < pkg.beats.length; i++) {
    const beat = pkg.beats[i];
    // Check voiceover + text overlay combined
    const text = [beat.voiceover, beat.text_overlay].filter(Boolean).join(' ');
    const { hasSensory, matches, channels } = detectSensory(text);

    beatResults.push({
      beat_index: i,
      beat_type: beat.beat_type,
      has_sensory: hasSensory,
      match_count: matches.length,
      channels: Array.from(channels),
      top_markers: matches.slice(0, 3).map(m => m.marker),
    });

    totalSensoryMatches += matches.length;
    channels.forEach(c => { channelCoverage[c]++; });

    if (!hasSensory) {
      beatsMissingSensory.push({
        beat_index: i,
        beat_type: beat.beat_type,
        voiceover_excerpt: beat.voiceover?.slice(0, 150) || '',
      });
    }
  }

  // Calculate scores
  const beatCount = pkg.beats.length;
  const beatsWithSensory = beatCount - beatsMissingSensory.length;
  const coverage = beatsWithSensory / beatCount;

  // Sensory density: average markers per beat
  const density = totalSensoryMatches / beatCount;

  // Channel diversity: how many different sensory channels are used
  const channelsUsed = Object.values(channelCoverage).filter(n => n > 0).length;

  const recommendations = [];
  if (beatsMissingSensory.length > 0) {
    recommendations.push(`${beatsMissingSensory.length} beat(s) have no sensory grounding. Add a specific detail (sound, texture, movement, number) to each.`);
    for (const b of beatsMissingSensory.slice(0, 3)) {
      recommendations.push(`  Beat ${b.beat_index} (${b.beat_type}): "${b.voiceover_excerpt}${b.voiceover_excerpt.length >= 150 ? '...' : ''}"`);
    }
  }
  if (channelsUsed < 3 && beatCount >= 5) {
    const missing = Object.entries(channelCoverage).filter(([, n]) => n === 0).map(([k]) => k);
    recommendations.push(`Only ${channelsUsed} sensory channel(s) used. Consider adding: ${missing.slice(0, 3).join(', ')}.`);
  }
  if (density < 1.0 && beatCount >= 5) {
    recommendations.push(`Sensory density is low (${density.toFixed(2)} markers/beat). Aim for 1.5+ for immersive scripts.`);
  }

  // Grade
  let grade;
  if (coverage === 1.0 && density >= 1.5 && channelsUsed >= 3) grade = 'A';
  else if (coverage >= 0.8 && density >= 1.0) grade = 'B';
  else if (coverage >= 0.6) grade = 'C';
  else grade = 'D';

  return {
    passed: coverage >= 0.8,
    grade,
    coverage,
    coverage_percent: Math.round(coverage * 100),
    beats_with_sensory: beatsWithSensory,
    beats_missing_sensory: beatsMissingSensory,
    total_sensory_matches: totalSensoryMatches,
    density_per_beat: parseFloat(density.toFixed(2)),
    channel_coverage: channelCoverage,
    channels_used_count: channelsUsed,
    beat_results: beatResults,
    recommendations,
  };
}

/**
 * Format sensory validator output as a human-readable report.
 */
export function formatSensoryReport(report) {
  if (!report) return '';
  if (report.error) return `Sensory validator error: ${report.error}`;

  const lines = [];
  lines.push(`SENSORY GROUNDING: Grade ${report.grade} (${report.coverage_percent}% beats grounded, ${report.density_per_beat} markers/beat, ${report.channels_used_count} channels)`);

  if (report.recommendations?.length) {
    lines.push('Recommendations:');
    for (const rec of report.recommendations) {
      lines.push(`  - ${rec}`);
    }
  }

  return lines.join('\n');
}
