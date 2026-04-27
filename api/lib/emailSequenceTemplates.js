/**
 * Email Sequence Type Definitions
 *
 * Each type defines:
 *  - Default email count and timing span
 *  - Adjustable range (min/max emails)
 *  - Psychological arc: ordered list of arc stages with emotional drivers
 *  - Arc compression/expansion rules when email count changes
 *  - Trigger context template for mock generation
 */

// ─── SEQUENCE DEFAULTS ────────────────────────────────────────────────────────

export const SEQUENCE_DEFAULTS = {
  welcome:          { emails: 5, span_days: 14,   adjustable_range: [3, 8] },
  abandoned_form:   { emails: 3, span_days: 3,    adjustable_range: [2, 5] },
  lead_magnet:      { emails: 4, span_days: 10,   adjustable_range: [3, 6] },
  post_purchase:    { emails: 5, span_days: 21,   adjustable_range: [3, 7] },
  re_engagement:    { emails: 3, span_days: 7,    adjustable_range: [2, 4] },
  event:            { emails: 4, span_days: null,  adjustable_range: [3, 6] },
  cart_abandonment: { emails: 3, span_days: 2,    adjustable_range: [2, 4] },
  nurture:          { emails: 8, span_days: 56,   adjustable_range: [4, 12] },
};

// ─── ARC DEFINITIONS ──────────────────────────────────────────────────────────
// Each arc stage has: name, emotional_driver, purpose, timing_hint
// When email count changes, stages are stretched/compressed — not truncated

const ARCS = {
  welcome: {
    name: 'Welcome / Opt-In',
    description: 'New subscriber journey from wonder to self-directed choice',
    stages: [
      { stage: 'prove_the_decision', driver: 'wonder', purpose: 'Immediate insight that proves they made the right call. NOT "thanks for signing up." Deliver value in sentence one.', timing: 'day_0' },
      { stage: 'peel_a_layer', driver: 'curiosity', purpose: 'Challenge an assumption. "Most people in [domain] assume X. Here\'s what actually happens."', timing: 'day_2' },
      { stage: 'identity_split', driver: 'identity', purpose: 'Force self-identification. "Two types of [target viewer]..." Reader picks a side.', timing: 'day_5' },
      { stage: 'cost_of_inaction', driver: 'fear', purpose: 'Stakes of the status quo. Grounded in specific numbers from RAG data. Not fearmongering — journalism.', timing: 'day_9' },
      { stage: 'the_fork', driver: 'choice', purpose: 'Present two paths. Reader self-selects into next action. No CTA — a genuine choice.', timing: 'day_14' },
    ],
    expandable_stages: [
      { stage: 'deeper_mechanism', driver: 'curiosity', purpose: 'Explain HOW the domain works in a way that reframes their understanding.' },
      { stage: 'social_proof', driver: 'identity', purpose: 'Real outcomes from real people. Specific numbers, specific situations. Not testimonials — evidence.' },
      { stage: 'contrarian_take', driver: 'injustice', purpose: 'Something the industry gets wrong that affects the reader directly.' },
    ],
  },

  abandoned_form: {
    name: 'Abandoned Form Completion',
    description: 'Address the objection, show the stakes, close with identity',
    stages: [
      { stage: 'address_the_objection', driver: 'curiosity', purpose: 'NOT "you forgot something." Address the likely friction point that stopped them. "Most people pause here because..."', timing: 'hour_1' },
      { stage: 'stakes_of_inaction', driver: 'fear', purpose: 'What happens to people who don\'t complete. Specific, real consequences from RAG data.', timing: 'hour_24' },
      { stage: 'identity_close', driver: 'identity', purpose: '"People who [complete action] tend to be [positive identity]." No begging. No guilt. Aspiration.', timing: 'hour_72' },
    ],
    expandable_stages: [
      { stage: 'myth_bust', driver: 'curiosity', purpose: 'Bust a common misconception about the form/process/product.' },
      { stage: 'peer_evidence', driver: 'identity', purpose: 'What others in their situation did. Normalise completion.' },
    ],
  },

  lead_magnet: {
    name: 'Lead Magnet / Resource Download',
    description: 'Deliver, deepen, reframe, fork',
    stages: [
      { stage: 'deliver_plus', driver: 'wonder', purpose: 'Deliver the asset + one insight NOT in the resource. Reward for opening.', timing: 'day_0' },
      { stage: 'go_deeper', driver: 'curiosity', purpose: '"Page 3 mentions X. Here\'s what that actually means for [target viewer]." Reference specific resource content.', timing: 'day_3' },
      { stage: 'the_reframe', driver: 'injustice', purpose: '"The guide shows you HOW. But most [target viewers] miss WHY this matters right now."', timing: 'day_6' },
      { stage: 'the_fork', driver: 'choice', purpose: 'Two specific next steps based on where they are. Not a CTA — a genuine decision point.', timing: 'day_10' },
    ],
    expandable_stages: [
      { stage: 'case_study', driver: 'identity', purpose: 'Someone who applied the resource and what happened. Specific, real.' },
      { stage: 'hidden_insight', driver: 'wonder', purpose: 'Something the resource hints at but doesn\'t fully explain. Creates new curiosity loop.' },
    ],
  },

  post_purchase: {
    name: 'Post-Purchase Onboarding',
    description: 'Validate, activate, deepen, identify, connect',
    stages: [
      { stage: 'validate_decision', driver: 'wonder', purpose: 'NOT a receipt. Validate with a specific insight. "Here\'s what the best [users] do in their first 24 hours."', timing: 'day_0' },
      { stage: 'quick_win', driver: 'curiosity', purpose: 'One specific, concrete, achievable win. Makes them feel immediate progress.', timing: 'day_2' },
      { stage: 'hidden_room', driver: 'wonder', purpose: 'Deeper capability they haven\'t discovered. The "hidden room" moment that deepens commitment.', timing: 'day_7' },
      { stage: 'identity_reinforcement', driver: 'identity', purpose: 'They\'re now part of a group. Show what that group achieves. Concrete outcomes, not platitudes.', timing: 'day_14' },
      { stage: 'community_proof', driver: 'identity', purpose: 'Real outcomes from real users with specifics. Not testimonials — evidence of what the group accomplishes.', timing: 'day_21' },
    ],
    expandable_stages: [
      { stage: 'advanced_technique', driver: 'curiosity', purpose: 'Power-user tip that makes them feel like an insider.' },
      { stage: 'common_mistake', driver: 'fear', purpose: 'What to avoid. Specific pitfall that wastes the investment they just made.' },
    ],
  },

  re_engagement: {
    name: 'Re-engagement / Win-back',
    description: 'Curiosity hook, injustice, honest fork',
    stages: [
      { stage: 'what_changed', driver: 'curiosity', purpose: 'Pure curiosity hook. Strongest subject line in the system. "Something changed in [domain] while you were away."', timing: 'day_0' },
      { stage: 'what_they_missed', driver: 'injustice', purpose: 'What peers/competitors figured out while they were gone. Framed as information gap, not guilt.', timing: 'day_3' },
      { stage: 'honest_fork', driver: 'choice', purpose: '"If this isn\'t useful anymore, one-click unsubscribe. If it is — here\'s what\'s coming next." Respect > manipulation.', timing: 'day_7' },
    ],
    expandable_stages: [
      { stage: 'proof_of_value', driver: 'wonder', purpose: 'Concrete example of insight they would have received if they\'d been reading.' },
    ],
  },

  event: {
    name: 'Event / Webinar',
    description: 'Anticipation, prep, payoff, bridge',
    stages: [
      { stage: 'anticipation_hook', driver: 'wonder', purpose: 'NOT "you\'re registered!" A specific preview insight that makes them NEED to attend.', timing: 'event_reg' },
      { stage: 'active_prep', driver: 'curiosity', purpose: 'One question they should be thinking about before the event. Creates active anticipation.', timing: 'event_minus_1d' },
      { stage: 'key_insight', driver: 'curiosity', purpose: 'The one insight most attendees will miss. Immediate value for both attendees and no-shows.', timing: 'event_plus_0' },
      { stage: 'bridge_forward', driver: 'choice', purpose: 'Deeper dive on one topic. Bridges to the natural next action.', timing: 'event_plus_3d' },
    ],
    expandable_stages: [
      { stage: 'reminder', driver: 'fear', purpose: 'What they\'ll miss if they don\'t attend. Real cost of absence.' },
      { stage: 'bonus_insight', driver: 'wonder', purpose: 'Something from the event that wasn\'t in the agenda. Surprise value.' },
    ],
  },

  cart_abandonment: {
    name: 'Cart Abandonment',
    description: 'Product curiosity, social proof, honest scarcity',
    stages: [
      { stage: 'product_depth', driver: 'curiosity', purpose: 'NOT "you left something behind." Address the product specifically — what makes it worth reconsidering. Pull from RAG/product knowledge.', timing: 'hour_1' },
      { stage: 'social_proof', driver: 'identity', purpose: 'Social proof with specifics. "X people bought this in [period]. Here\'s what [real use case] looks like."', timing: 'hour_24' },
      { stage: 'honest_scarcity', driver: 'fear', purpose: 'Honest scarcity ONLY if real (stock levels, price changes). If no real scarcity, use identity close instead. Never manufacture urgency.', timing: 'hour_48' },
    ],
    expandable_stages: [
      { stage: 'alternative_angle', driver: 'curiosity', purpose: 'Different use case or angle on the product they may not have considered.' },
      { stage: 'comparison', driver: 'identity', purpose: 'How this compares to alternatives. Honest, not pushy.' },
    ],
  },

  nurture: {
    name: 'Education / Nurture Drip',
    description: 'Long-term value building with content angle rotation',
    stages: [
      { stage: 'opening_insight', driver: 'curiosity', purpose: 'Lead with the most surprising insight from RAG data. Sets the tone for the series.' },
      { stage: 'identity_mirror', driver: 'identity', purpose: 'Show the reader a version of themselves. "If you\'re the kind of [target viewer] who..."' },
      { stage: 'mechanism_reveal', driver: 'curiosity', purpose: 'How something actually works in their domain. Insider knowledge.' },
      { stage: 'injustice_expose', driver: 'injustice', purpose: 'Something the industry gets wrong. Punch up at systems, not individuals.' },
      { stage: 'deep_curiosity', driver: 'wonder', purpose: 'The most counterintuitive fact in the domain. The "wait, really?" moment.' },
      { stage: 'fear_anchor', driver: 'fear', purpose: 'Real risk they\'re not thinking about. Specific, verifiable, with a path forward.' },
      { stage: 'community_story', driver: 'identity', purpose: 'Real outcome from a real person in the target audience. Evidence, not testimonial.' },
      { stage: 'choice_point', driver: 'choice', purpose: 'The fork. Two paths, two outcomes. Reader decides who they want to be.' },
    ],
    expandable_stages: [
      { stage: 'myth_bust', driver: 'curiosity', purpose: 'Common belief that\'s wrong. Evidence-based takedown.' },
      { stage: 'trend_alert', driver: 'fear', purpose: 'Something changing in the industry right now that affects them.' },
      { stage: 'aspiration_paint', driver: 'wonder', purpose: 'What\'s possible when you get this right. Concrete, specific, earned.' },
      { stage: 'contrarian_view', driver: 'injustice', purpose: 'The opposite of conventional wisdom, backed by evidence.' },
    ],
  },
};

// ─── ARC BUILDER ──────────────────────────────────────────────────────────────
// Stretches or compresses the arc to match requested email count

export function buildArc(sequenceType, emailCount) {
  const arcDef = ARCS[sequenceType];
  if (!arcDef) throw new Error(`Unknown sequence type: ${sequenceType}`);

  const defaults = SEQUENCE_DEFAULTS[sequenceType];
  const [min, max] = defaults.adjustable_range;
  const clamped = Math.max(min, Math.min(max, emailCount));

  const baseStages = arcDef.stages;
  const expandable = arcDef.expandable_stages || [];

  if (clamped <= baseStages.length) {
    // Compress: keep first, last, and evenly spaced middle stages
    if (clamped === baseStages.length) return baseStages;
    const result = [baseStages[0]]; // Always keep first
    const interior = baseStages.slice(1, -1);
    const needed = clamped - 2; // minus first and last
    if (needed > 0) {
      const step = interior.length / needed;
      for (let i = 0; i < needed; i++) {
        result.push(interior[Math.round(i * step)]);
      }
    }
    result.push(baseStages[baseStages.length - 1]); // Always keep last
    return result;
  }

  // Expand: use all base stages + fill from expandable
  const result = [...baseStages];
  const extra = clamped - baseStages.length;
  for (let i = 0; i < extra && i < expandable.length; i++) {
    // Insert expandable stages before the final stage
    result.splice(result.length - 1, 0, expandable[i]);
  }
  return result;
}

// ─── TIMING BUILDER ───────────────────────────────────────────────────────────
// Distributes send delays across the span

export function buildTimings(sequenceType, emailCount, spanDays) {
  const defaults = SEQUENCE_DEFAULTS[sequenceType];
  const span = spanDays ?? defaults.span_days ?? 14;
  const clamped = Math.max(2, emailCount);

  // Event type uses relative timing, not absolute
  if (sequenceType === 'event') {
    return buildEventTimings(clamped);
  }

  // Abandoned form / cart use hours, not days
  if (sequenceType === 'abandoned_form' || sequenceType === 'cart_abandonment') {
    return buildUrgentTimings(sequenceType, clamped, span);
  }

  // Standard: first email at 0, rest distributed with front-loading
  const totalHours = span * 24;
  const delays = [0]; // First email is immediate

  if (clamped === 2) {
    delays.push(totalHours);
  } else {
    // Front-load: gaps get progressively larger
    // e.g., for 5 emails over 14 days: 0, 48, 120, 216, 336 hours
    for (let i = 1; i < clamped; i++) {
      const progress = i / (clamped - 1);
      // Quadratic easing — more emails early, spaced out later
      const easedProgress = progress * progress * 0.7 + progress * 0.3;
      delays.push(Math.round(totalHours * easedProgress));
    }
  }

  return delays;
}

function buildUrgentTimings(type, count, spanDays) {
  const totalHours = spanDays * 24;
  if (type === 'abandoned_form') {
    // 1hr, 24hr, 72hr pattern, extended if more emails
    const base = [1, 24, 72];
    if (count <= base.length) return base.slice(0, count);
    const result = [...base];
    for (let i = base.length; i < count; i++) {
      result.push(Math.min(totalHours, result[result.length - 1] + 48));
    }
    return result;
  }
  // Cart: 1hr, 24hr, 48hr
  const base = [1, 24, 48];
  if (count <= base.length) return base.slice(0, count);
  const result = [...base];
  for (let i = base.length; i < count; i++) {
    result.push(Math.min(totalHours, result[result.length - 1] + 24));
  }
  return result;
}

function buildEventTimings(count) {
  // Relative to event: negative = before, positive = after
  // Returns objects instead of raw hours
  if (count <= 2) return [{ type: 'event_reg', hours: 0 }, { type: 'event_plus', hours: 0 }];
  if (count <= 3) return [
    { type: 'event_reg', hours: 0 },
    { type: 'event_minus', hours: -24 },
    { type: 'event_plus', hours: 0 },
  ];
  // Default 4+
  const result = [
    { type: 'event_reg', hours: 0 },
    { type: 'event_minus', hours: -24 },
    { type: 'event_plus', hours: 0 },
    { type: 'event_plus', hours: 72 },
  ];
  for (let i = 4; i < count; i++) {
    result.push({ type: 'event_plus', hours: 72 + (i - 3) * 72 });
  }
  return result;
}

// ─── MERGE FIELD DEFINITIONS ──────────────────────────────────────────────────

export const MERGE_FIELDS = {
  universal: ['first_name', 'company', 'city'],
  purchase: ['product_name', 'order_number', 'purchase_date', 'last_purchase'],
  form: ['form_name', 'form_step_reached'],
  event: ['event_name', 'event_date', 'event_time'],
  resource: ['resource_name', 'resource_topic'],
};

export function getMergeFieldsForType(sequenceType) {
  const fields = [...MERGE_FIELDS.universal];
  switch (sequenceType) {
    case 'post_purchase':
    case 'cart_abandonment':
      fields.push(...MERGE_FIELDS.purchase);
      break;
    case 'abandoned_form':
      fields.push(...MERGE_FIELDS.form);
      break;
    case 'event':
      fields.push(...MERGE_FIELDS.event);
      break;
    case 'lead_magnet':
      fields.push(...MERGE_FIELDS.resource);
      break;
  }
  return fields;
}

// ─── MOCK TRIGGER CONTEXT ─────────────────────────────────────────────────────

export function buildMockTriggerContext(sequenceType, brandProfile) {
  const domain = brandProfile?.brand_domain || 'their industry';
  const viewer = brandProfile?.target_viewer || 'a potential customer';
  const expertise = brandProfile?.brand_expertise || 'professional services';

  switch (sequenceType) {
    case 'welcome':
      return { trigger_type: 'signup', description: `${viewer} just subscribed to learn about ${domain}` };
    case 'abandoned_form':
      return { trigger_type: 'form_abandon', form_name: `${expertise} Quote Calculator`, form_step_reached: 3, time_since_abandon: '30 minutes' };
    case 'lead_magnet':
      return { trigger_type: 'download', resource_name: `The ${domain} Guide`, resource_topic: expertise };
    case 'post_purchase':
      return { trigger_type: 'purchase', product_name: expertise, purchase_context: `New customer in ${domain}` };
    case 're_engagement':
      return { trigger_type: 'inactivity', days_inactive: 45, last_opened: '45 days ago' };
    case 'event':
      return { trigger_type: 'event_register', event_name: `${domain} Masterclass`, event_date: 'next Thursday' };
    case 'cart_abandonment':
      return { trigger_type: 'cart_abandon', product_name: expertise, cart_value: '$199' };
    case 'nurture':
      return { trigger_type: 'content_plan', cadence: 'weekly', description: `Ongoing ${domain} insights for ${viewer}` };
    default:
      return { trigger_type: 'manual' };
  }
}

// ─── SEQUENCE TYPE LABELS ─────────────────────────────────────────────────────

export const SEQUENCE_TYPE_META = {
  welcome:          { label: 'Welcome / Opt-In',            icon: 'UserPlus',  color: 'emerald' },
  abandoned_form:   { label: 'Abandoned Form',              icon: 'FileX',     color: 'amber' },
  lead_magnet:      { label: 'Lead Magnet Download',        icon: 'Download',  color: 'blue' },
  post_purchase:    { label: 'Post-Purchase Onboarding',    icon: 'Package',   color: 'violet' },
  re_engagement:    { label: 'Re-engagement / Win-back',    icon: 'RefreshCw', color: 'orange' },
  event:            { label: 'Event / Webinar',             icon: 'Calendar',  color: 'pink' },
  cart_abandonment: { label: 'Cart Abandonment',            icon: 'ShoppingCart', color: 'red' },
  nurture:          { label: 'Education / Nurture Drip',    icon: 'BookOpen',  color: 'cyan' },
};

export function getSequenceTypeLabel(type) {
  return SEQUENCE_TYPE_META[type]?.label || type;
}
