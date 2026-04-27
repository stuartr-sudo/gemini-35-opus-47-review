# Hook-Only Enrichment — Input/Output Contract

**For: the prompt you write yourself.**

This is the contract for the hook-only enrichment call. Triggered when
a script lands in `multi_pass_scripts` without the mandatory ≥5
`hook_variations[]`. The migration enforces the constraint, so this
call must run BEFORE save (not after) — the orchestrator wraps the
multiPassWriter response, checks for hook_variations[], fires this
enrichment if missing, then merges the result into the script row that
gets saved.

You write the prompt. I'm locking the inputs and outputs so the
orchestrator and the prompt agree.

---

## When this fires

```
multiPassWriter completes
  └── orchestrator inspects writer output
        ├── if writer_output.hook_variations is array of length ≥5:
        │     → no enrichment needed, save script as-is
        └── if missing or length < 5:
              → fire hook-only enrichment with the inputs below
              → merge result into writer_output.hook_variations
              → save script (now passes the CHECK constraint)
```

This is a **one-time-per-script** call. Once the script is saved with
hook_variations, the rewriter and all downstream tools read that
column directly. No re-enrichment.

The multi-pass writer enrichment work to produce hook_variations
natively is happening separately. Once the writer ships with
hook_variations[] always populated, this enrichment path becomes a
fallback for legacy scripts only. Still keep it in code — it's the
safety net.

---

## Inputs the call receives

```
{
  topic: {
    title: string,
    hook_concept: string | null,
    story_context: string | null,
    payoff: string | null,
    source_url: string | null
  },

  beats: [
    {
      beat_key: 'hook' | 'context' | 'escalation_1' | 'escalation_2' | 'climax' | 'kicker',
      prose: string,                              // the writer's rendered prose for this beat
      visual_prompts: [string],                   // 1-8 visual prompts (multi-shot, preserved from multiPassWriter)
      fact_refs: [string]                         // s:0 / f:0 / c:0 / p:0 / h:hat:0 references
    },
    ...
  ],

  research_snapshot: {                            // research_contexts.context_json shape
    source_excerpts: [{ source_url, full_text_cleaned, ... }, ...],
    case_law:        [{ case_name, verdict, snippet, ... }, ...],
    forum_snippets:  [{ subreddit, snippet, source_url, ... }, ...],
    paa_questions:   [{ question, ... }, ...],
    market_signals:  { ... }
  },

  audience_summary: {                             // brand_profiles.audience_research
    summary: string,
    recommended_pairings: [{ hat, awareness, rationale }],
    hats: {
      white:  { coverage, summary, findings: [{ raw_ammunition?, magnitude?, claim, source_url }, ...] },
      red:    { ... },
      black:  { ... },
      yellow: { ... },
      green:  { ... },
      blue:   { ... }
    }
  },

  vocab_filters: {
    forbidden_terms:    [string],
    preferred_terms:    [string],
    prohibited_phrases: [string]
  }
}
```

Keep the call cheap by trimming `research_snapshot` if it's large —
top 6 source_excerpts (≤900 chars each), top 8 case_law, top 8 forum
snippets, top 5 hat findings per hat.

---

## Required output shape

The call produces a structured tool_use:

```json
{
  "hook_variations": [
    {
      "variation_index": 0,
      "material_lead": "extreme_numeric_contrast",
      "text": "The $9 dog leash that bankrupted a business…",
      "visual_prompt": "30-60 word visual description for this hook's image",
      "source_beat": "hook",
      "source_refs": ["c:0", "s:1"],
      "rationale": "1 sentence: why this lead choice fits the topic + audience"
    },
    {
      "variation_index": 1,
      "material_lead": "single_concrete_number",
      "text": "...",
      "visual_prompt": "...",
      "source_beat": "hook",
      "source_refs": [...],
      "rationale": "..."
    },
    {
      "variation_index": 2,
      "material_lead": "named_entity_with_stakes",
      "text": "...",
      ...
    },
    {
      "variation_index": 3,
      "material_lead": "verbatim_audience_language",
      "text": "...",
      ...
    },
    {
      "variation_index": 4,
      "material_lead": "concrete_scenario",
      "text": "...",
      ...
    }
  ]
}
```

Exactly 5 entries. Each with a different `material_lead`. The
`material_lead` enum:

| material_lead | Description |
|---|---|
| `extreme_numeric_contrast` | Two numbers that should not coexist (a $9 input → $millions outcome) |
| `single_concrete_number` | One specific number in the audience's currency / unit (cost, time, count) |
| `named_entity_with_stakes` | A real, named person / company / case + a specific stake |
| `verbatim_audience_language` | A quote (≤25 words) pulled verbatim from forum_snippets / hat findings |
| `concrete_scenario` | A specific moment / scene the audience can picture in 2-3 seconds |

Required: every variation must include either `source_refs[]` (≥1 ref
matching `s:i / f:i / c:i / p:i / h:hat:i`) OR a clear comment in
`rationale` that the lead derives from `audience_summary` (no raw
research available).

The `text` field is the **raw hook line** (the open loop) — not yet
translated into any specific style register. The rewriter will do
that per-style. Aim for 80-150 chars.

---

## What the prompt must enforce

- **Open Loop discipline.** Every hook creates an information gap the
  reader must close. Pattern: contrast + specificity + withheld answer.
- **Material-lead diversity.** All 5 leads must be distinct (one per
  enum value).
- **Truth discipline.** No fabrication. Every concrete number, name,
  or quote in a hook must be sourced from `beats[]` or
  `research_snapshot` or `audience_summary`. Mark sources via
  `source_refs[]` where applicable.
- **No style register applied here.** The hooks are register-neutral.
  Rewriters translate per-style.
- **Vocab filter respected.** No `forbidden_terms`. No
  `prohibited_phrases`. Use `preferred_terms` when an alternative
  exists.

---

## Anti-patterns

- Generating hooks that all use the same lead type → fail.
- Inventing facts not present in beats / research / audience → fail.
- Applying brutalist / quiet / duotone register here → wrong
  layer; rewriter does that.
- Writing 6+ hooks → exceeds schema constraint (must be exactly 5).
- Skipping the `material_lead` field → orchestrator can't dispatch
  correctly.

---

## Cost estimate

- 1 Sonnet 4.6 or Opus 4.7 call (Sonnet probably sufficient).
- ~$0.10-0.30 per enrichment.
- Triggered rarely (once per script that comes in without
  hook_variations[] — i.e. legacy scripts only once writer enrichment
  ships). Not a hot path.
