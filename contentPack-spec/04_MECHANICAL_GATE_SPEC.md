# Mechanical Gate Spec

**Pure hygiene validator. No editorial judgment.** Runs after every
rewriter call, on every emission, in `api/lib/contentPack/mechanicalGate.js`.

The gate is **mechanical-only**. It does not check whether prose is
boring, whether the hook is sharp enough, whether the carousel arc
escalates. The multi-pass writer's reviewer pass already handled
editorial quality. The gate is the "spell-check + brand vocab + format
caps" layer.

---

## Inputs

```js
runMechanicalGate({
  emission,         // one rewriter output (one beat × one variation), shape per slotContracts
  brandKit,         // brand_kits row (used for forbidden terms via preferred_terms reverse)
  brandHandoff,     // brand context: forbidden_terms, preferred_terms, prohibited_phrases
  topic,            // for grounding-against-topic checks
  slot              // { format, platform, slot_key, ... } for platform-specific rules
})
```

## Output

```js
{
  passed: boolean,
  violations: [
    {
      type: 'em_dash' | 'forbidden_term' | 'prohibited_phrase' | 'marker_word_mismatch'
          | 'missing_fact_ref' | 'fact_ref_shape_invalid' | 'image_palette_hex'
          | 'rsa_exclamation' | 'rsa_all_caps' | 'rsa_duplicate'
          | 'char_cap_exceeded' | 'word_count_violation',
      severity: 'critical' | 'warning' | 'info',
      slot_key: string,
      field: string,                    // 'content.headline' | 'content.body' | 'slides[2].content.body' etc.
      match: string | null,             // the offending substring if applicable
      message: string                   // human-readable
    },
    ...
  ],
  summary: { critical: int, warning: int, info: int }
}
```

`passed = (summary.critical === 0)`. Warnings and info do not block.

---

## What the gate checks

### 1. Em-dash detection (severity: warning)

Regex: `/—/u` (U+2014). Em-dashes are an AI tell. The prompt forbids
them. Surface as warning so writers iterate; downgrade to critical
only if prose persistently bleeds them.

### 2. Forbidden-term sweep (severity: critical)

Case-insensitive substring match against `brandHandoff.forbidden_terms`.
Any hit → critical. The brand has explicitly prohibited this term;
must rewrite.

Walk every text field in the emission: `content.headline`,
`content.eyebrow`, `content.body`, `caption`, `slides[i].content.headline`,
`slides[i].content.body`, `ad_variations[i].headline`, etc.

### 3. Prohibited-phrase sweep (severity: critical)

Case-insensitive substring match against
`brandHandoff.prohibited_phrases`. Same scope as forbidden_terms.

### 4. Marker-word verbatim check (severity: critical)

For styles that emit `content.emphasis_run` (brutalist, optionally
duotone_editorial):

- `emphasis_run.word` MUST appear verbatim in the corresponding
  `content.headline` (case-insensitive, word-boundary match).
- If `emphasis_run.word === 'CPSC'` and `content.headline ===
  'Pros book CPSC tests early'` → pass.
- If `emphasis_run.word === 'subrogation'` and headline says
  `Recover claims fast` → fail.

The renderer underlines / colour-bands the marker word in the rendered
image; mismatch breaks the renderer.

### 5. Fact-ref shape (severity: critical)

`content._fact_refs[]` entries must match the regex:

```
^(?:s|f|p|c):\d+$|^h:(?:white|red|black|yellow|green|blue):\d+$
```

(s = source_excerpts, f = forum_snippets, p = paa_questions, c =
case_law, h:<hat> = hat findings)

Plain integers (legacy) → fail. Empty array on a beat that contains
specific claims → fail (see below).

### 6. Required fact-ref presence (severity: critical)

If the beat is one that `slotContracts.js` marks
`required_fact_ref: true` for this style/format/role (e.g. brutalist
carousel interior body, brutalist ad body):

- `content._fact_refs[]` MUST be non-empty.

If the field contains a "specific claim signature" (a number,
percentage, named entity, dollar amount):

- `content._fact_refs[]` SHOULD be non-empty (warning, not critical,
  if absent — this catches bleed but doesn't kill on edge cases).

### 7. Image palette references (severity: warning)

`content.image.palette_references[]` must use natural-language palette
names (e.g. "graphite black", "signal violet", "underwriter indigo").
Hex codes (e.g. `#0F1223`) → warning. The renderer maps natural names
to hex; raw hex bypasses the brand palette.

For image-free styles (`quiet_editorial`):

- `content.image` MUST equal `{ prompt: null, palette_references: [] }`.
- Any non-null image content → critical.

### 8. Google RSA — banned chars (severity: critical)

For `format='google_rsa'`:

- No `!` in any headline or description (Google policy).
- No ALL_CAPS words (Google policy; rejects copy with shouting).
- All 15 headlines must be unique (string equality, case-insensitive).

### 9. Char caps (severity: critical)

Per slotContracts default + slot.placement.dimensions:

- `content.headline.length <= contract.headline.max_chars`
- `content.body.length <= contract.body.max_chars`
- `caption.length <= platform_caption_max`
- `description.length <= contract.description.max_chars` (90 for RSA,
  110 for Meta ad, 300 for LinkedIn ad)

### 10. Word counts (severity: critical)

Per slotContracts:

- `wordCount(content.headline) >= contract.headline.min_words`
- `wordCount(content.headline) <= contract.headline.max_words`
- Body min/max words where contract specifies them.

`wordCount(s) = s.trim().split(/\s+/).filter(Boolean).length`.

### 11. Max word length (severity: critical)

For brutalist post / carousel cover (the canvas-edge bleed prevention):

- No single word in `content.headline` may exceed `max_word_length`
  characters (brutalist post: 14; brutalist carousel cover: 14).

This prevents the renderer's `fitTextToBox` from shrinking to 16px
floor and looking tiny relative to the canvas.

---

## Retry behavior

Mechanical gate fails with critical → orchestrator fires ONE retry of
the rewriter with violations injected as a correction block in the
**user message** (not system message — keeps the cached system prefix
hot).

Correction block shape (appended to the user message):

```
═══ MECHANICAL GATE — FIX THESE BEFORE EMITTING ═══
The previous attempt violated these rules. Re-emit the same structured
output, but fix:
- [type] field=[field]: match=[match] → [message]
- ...
Do not change unrelated fields. Do not introduce new violations.
═══
```

If the second attempt still has critical violations → that variation
row is marked `status='pending'` AND a needs_review flag is propagated
to the caller. The orchestrator decides whether to ALSO mark the slot's
companion variations (siblings of the failed one) for review or let
them through. Default: let siblings through (per-output failure
isolation already, per-variation isolation within an output).

---

## What's deliberately NOT in this gate

These checks live in v3-v6's `qualityGates.js` but do NOT belong here:

- Editorial judgment (boringness, hook strength, material choice) →
  the multi-pass writer's reviewer pass owns this.
- `EXAMPLE_BLEED_TOKENS` (the kernel-bleed detector) → no kernel
  exists in contentPack; nothing to bleed from.
- Pack-level cross-slot uniqueness (e.g. "no two ad variations open
  with the same 5 words") → the rewriter prompts enforce variation
  diversity by construction; the gate doesn't second-guess.
- Specific-claim grounding (the "if you said X% you must have a
  fact_ref" deeper check) → the rewriter's prompt teaches this; the
  gate's required_fact_ref check is the floor.

The gate should be ~150 lines of validator code total. If it grows
past 300, you've added editorial logic that doesn't belong.

---

## Pseudocode skeleton

```js
// api/lib/contentPack/mechanicalGate.js

const EM_DASH_RE = /—/u;
const FACT_REF_PREFIX_RE = /^(?:s|f|p|c):\d+$|^h:(?:white|red|black|yellow|green|blue):\d+$/;
const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/;
const ALL_CAPS_WORD_RE = /\b[A-Z]{2,}\b/;

export function runMechanicalGate({ emission, brandKit, brandHandoff, topic, slot }) {
  const out = { passed: true, violations: [], summary: { critical: 0, warning: 0, info: 0 } };

  walkTextFields(emission, ({ field, text }) => {
    if (EM_DASH_RE.test(text)) addViolation(out, 'em_dash', field, text.match(EM_DASH_RE)?.[0], 'warning', '...');
    for (const term of brandHandoff.forbidden_terms || []) {
      if (text.toLowerCase().includes(term.toLowerCase())) addViolation(out, 'forbidden_term', field, term, 'critical', '...');
    }
    for (const phrase of brandHandoff.prohibited_phrases || []) {
      if (text.toLowerCase().includes(phrase.toLowerCase())) addViolation(out, 'prohibited_phrase', field, phrase, 'critical', '...');
    }
  });

  // Marker-word verbatim check (per emission.content)
  if (emission.content?.emphasis_run?.word && emission.content?.headline) {
    const mw = emission.content.emphasis_run.word;
    const headline = emission.content.headline;
    const re = new RegExp(`\\b${escapeRegex(mw)}\\b`, 'i');
    if (!re.test(headline)) addViolation(out, 'marker_word_mismatch', 'content.emphasis_run.word', mw, 'critical', '...');
  }

  // Fact-ref shape check
  for (const ref of emission.content?._fact_refs || []) {
    if (!FACT_REF_PREFIX_RE.test(ref)) addViolation(out, 'fact_ref_shape_invalid', 'content._fact_refs', ref, 'critical', '...');
  }

  // Image palette hex check
  for (const palette of emission.content?.image?.palette_references || []) {
    if (HEX_COLOR_RE.test(palette)) addViolation(out, 'image_palette_hex', 'content.image.palette_references', palette, 'warning', '...');
  }

  // Google RSA-specific
  if (slot.format === 'google_rsa') {
    for (const h of emission.headlines || []) {
      if (h.text.includes('!')) addViolation(out, 'rsa_exclamation', 'headlines[].text', h.text, 'critical', '...');
      if (ALL_CAPS_WORD_RE.test(h.text)) addViolation(out, 'rsa_all_caps', 'headlines[].text', h.text, 'critical', '...');
    }
    const seen = new Set();
    for (const h of emission.headlines || []) {
      const key = h.text.toLowerCase().trim();
      if (seen.has(key)) addViolation(out, 'rsa_duplicate', 'headlines[].text', h.text, 'critical', '...');
      seen.add(key);
    }
  }

  // Char caps + word counts (look up contract via slotContracts and assert)
  // ...

  out.passed = out.summary.critical === 0;
  return out;
}
```

---

## Test fixtures (for any future smoke test)

The gate should be unit-testable with hand-crafted emission fixtures.
A minimal smoke set:

- a perfectly-clean brutalist post emission → passed=true
- the same emission with `—` injected into headline → 1 warning
- the same emission with `'agency'` in body when `brand.forbidden_terms = ['agency']` → 1 critical
- a brutalist post with `emphasis_run.word='subrogation'` and headline `'Recover claims fast'` → 1 critical
- a Google RSA with one headline containing `!` → 1 critical
- a Google RSA with two duplicate headlines → 1 critical
- a brutalist carousel interior body missing `_fact_refs[]` → 1 critical

Hand-crafted because per-emission fixtures are small and the gate's
behaviour is deterministic.
