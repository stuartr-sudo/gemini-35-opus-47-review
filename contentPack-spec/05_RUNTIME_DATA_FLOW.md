# Runtime Data Flow

End-to-end trace of what happens when the operator triggers a content
pack run. Read after the migration SQL — references the 4 new tables.

---

## Two entry modes

```
Mode 1: NEW SCRIPT
  Operator searches for / creates a new topic
  → workspaceRunner triggers contentPack.generate({ topic, brandProfile, brandKit, outputConfig, scriptId: null, ... })

Mode 2: REUSE
  Operator picks an existing script from the dropdown UI
  → workspaceRunner triggers contentPack.generate({ topic: null, brandProfile, brandKit, outputConfig, scriptId: <existing>, ... })
```

In both modes, `outputConfig.outputs[]` lists the (format × platform)
slots to produce. `outputConfig.style_language` is read from
`brand_profiles.design_language_id` (preconfigured per brand). The
running `workspace_runs.design_language_id` snapshot is the value
the runner forwards to `contentPack.generate(...)`.

---

## Pipeline stages

```
┌────────────────────────────────────────────────────────────────────┐
│ STAGE A: get the script                                            │
└────────────────────────────────────────────────────────────────────┘

  if scriptId:
    ┌── scriptStore.loadScript(scriptId) ──┐
    │  → SELECT * FROM multi_pass_scripts  │
    │    WHERE id = $1                      │
    │  → return script                      │
    └───────────────────────────────────────┘
    (skip distill + writer; already done)
  else:
    ┌── briefDistiller.distillBrief({ topic, brandKit, brandProfile, researchContext, ... }) ──┐
    │  → existing Sonnet 4.6 call (untouched)                                                  │
    │  → returns BrandHandoff: { brand_context, research, topic, _meta }                       │
    │    (NOTE: research has no `_id` field — research_id propagates from researchContext)     │
    └──────────────────────────────────────────────────────────────────────────────────────────┘
    ┌── multiPassWriter.generateProductionPackageAdvanced({ topic, ... }) ─────────────────────┐
    │  → existing 13–16 LLM call pipeline (untouched)                                          │
    │  → returns LEGACY shape: { beats[{beat_type,voiceover,visual_prompts[],text_overlay}],   │
    │                            hook_variations? (often missing for legacy scripts), ... }    │
    └──────────────────────────────────────────────────────────────────────────────────────────┘
    ┌── beatTransform(writerOutput) ──┐    ← STEP 4.0 in build order
    │  → maps legacy beats to:        │
    │    { beat_key, prose,           │
    │      visual_prompts[],          │
    │      fact_refs[] }              │
    │  → preserves visual_prompts as  │
    │    array (multi-shot intact)    │
    └──────────────────────────────────┘
    ┌── if transformed.hook_variations is missing or < 5: ──┐
    │  → fire hook-only enrichment (see 03_HOOK_ENRICHMENT_INPUT_CONTRACT.md)
    │  → merge hook_variations into transformed
    └────────────────────────────────────────────────────────┘
    ┌── scriptStore.saveScript(transformed, { topic, brandProfile, research_id, research_snapshot }) ──┐
    │  → INSERT INTO multi_pass_scripts (...)                                                          │
    │  → CHECK constraints enforce: beats nonempty AND hook_variations.length >= 5                     │
    │  → return { script_id }                                                                          │
    │  → research_id and research_snapshot come from the caller's researchContext                      │
    │    (workspaceRunner already has it from topicResearcher.researchTopic)                           │
    └──────────────────────────────────────────────────────────────────────────────────────────────────┘

  ⇒ At end of Stage A: script object loaded into memory; script_id known.


┌────────────────────────────────────────────────────────────────────┐
│ STAGE B: per-output rewriter loop                                  │
└────────────────────────────────────────────────────────────────────┘

  for slot in outputConfig.outputs[]:                       # one iteration per (format, platform, slot_key)

    ┌── lookup the active prompt row ──────────────────────────────┐
    │  SELECT system_prompt, user_prompt_template, input_schema    │
    │  FROM rewriter_prompts                                       │
    │  WHERE style_language = brand_profile.design_language_id     │
    │    AND format         = slot.format                          │
    │    AND platform       = slot.platform                        │
    │    AND is_active      = true                                 │
    └──────────────────────────────────────────────────────────────┘
    │  (If no row found → fail this slot with                      │
    │   error="no rewriter_prompt for (style, format, platform)" — │
    │   indicates the prompt library is incomplete; stop and       │
    │   regenerate the missing prompts.)                           │

    ┌── interpolate user_prompt_template ──────────────────────────┐
    │  Substitute placeholders:                                    │
    │    {{topic.title}}, {{topic.hook_concept}}, ...              │
    │    {{script.beats}} → JSON.stringify(script.beats)           │
    │    {{script.hook_variations}} → JSON.stringify(...)          │
    │    {{slot.format}}, {{slot.platform}}, ...                   │
    │    {{vocab_filters.forbidden_terms}}, ...                    │
    │  → final user message string                                 │
    └──────────────────────────────────────────────────────────────┘

    ┌── fire one Opus 4.7 call ────────────────────────────────────┐
    │  client.messages.stream({                                    │
    │    model: 'claude-opus-4-7',                                 │
    │    max_tokens: 16000,                                        │
    │    system: [{                                                │
    │      type: 'text',                                           │
    │      text: system_prompt,                                    │
    │      cache_control: { type: 'ephemeral' }                    │
    │    }],                                                       │
    │    messages: [{ role: 'user', content: user_message }],      │
    │    tools: [{                                                 │
    │      name: 'emit_<format>_pack',                             │
    │      input_schema: jsonSchemaFor(slot)                       │
    │    }],                                                       │
    │    tool_choice: { type: 'tool', name: 'emit_<format>_pack' } │
    │  })                                                          │
    │  → response.content[0].input is the structured rewriter      │
    │    output (5 hook variations + 2 of each other beat)         │
    └──────────────────────────────────────────────────────────────┘

    ┌── split structured output into per-variation rows ───────────┐
    │  For each beat (hook + every other beat):                    │
    │    For each variation_index (0..4 for hook, 0..1 others):    │
    │      runMechanicalGate({ emission_for_this_variation, slot, │
    │                          brandKit, brandHandoff, topic })    │
    │                                                              │
    │      if gate.passed:                                         │
    │        INSERT INTO style_variations                          │
    │          (script_id, brand_profile_id, style_language,       │
    │           format, platform, slot_key, beat_key,              │
    │           variation_index, content, status='pending')        │
    │      else if gate.passed === false (critical violations):    │
    │        → fire ONE retry of the rewriter call with a          │
    │          correction block in the user message                │
    │        → re-run gate on retried output                       │
    │        if still failing:                                     │
    │          → INSERT row with status='pending' AND attach       │
    │            violations to its `content._gate_violations`      │
    │            field for operator visibility                     │
    │            (the operator sees the violations and decides:    │
    │            EDIT to fix, or DELETE to torch)                  │
    └──────────────────────────────────────────────────────────────┘

    ┌── record usage ──────────────────────────────────────────────┐
    │  INSERT INTO script_usage                                    │
    │    (script_id, brand_profile_id, style_language, format,     │
    │     platform, slot_key, run_id)                              │
    └──────────────────────────────────────────────────────────────┘

  ⇒ At end of Stage B: rows in style_variations for every (slot × beat × variation),
                       rows in script_usage for every slot.
                       Operator sees these in the approval UI.


┌────────────────────────────────────────────────────────────────────┐
│ STAGE C: human approval (UI, human-paced, async)                   │
└────────────────────────────────────────────────────────────────────┘

  Operator opens approval UI for this run / script.
  UI fetches:
    SELECT * FROM style_variations WHERE script_id = $1 ORDER BY (slot_key, beat_key, variation_index);

  UI groups by slot_key → beat_key. Per row, operator clicks:
    KEEP    → UPDATE style_variations SET status='keep', approved_at=now() WHERE id=$1
    EDIT    → UPDATE ... SET status='edited', edited_content={...} WHERE id=$1
    REWRITE → fire single-beat rewrite call
              → DELETE old row, INSERT new with same beat_key + variation_index, status='pending'
    DELETE  → DELETE FROM style_variations WHERE id=$1

  When operator hits "send to render" on a slot:
    Look up all keep/edited rows for (script_id, style_language, format, platform):
      SELECT * FROM style_variations
      WHERE script_id=$1 AND style_language=$2 AND format=$3 AND platform=$4
        AND status IN ('keep', 'edited')
      ORDER BY beat_key, variation_index;

    Group by beat_key → array of approved variations per beat.
    Compute cartesian product across beats:
      For brutalist post with: 3 hook variations kept, 1 body kept, 1 cta kept
        → 3 × 1 × 1 = 3 final compositions
      For brutalist carousel (8 beats): 2 cover kept, 1 of each interior
        → 2 × 1 × 1 × ... = 2 final compositions
    Insert one row in workspace_run_outputs per composition with status='ready_for_render'
    (or whatever the existing render trigger expects).


┌────────────────────────────────────────────────────────────────────┐
│ STAGE D: render (existing infrastructure, only on approved)        │
└────────────────────────────────────────────────────────────────────┘

  Renderer picks up workspace_run_outputs rows with status='ready_for_render':
    1. Generate images for each beat using one of script.beats[i].visual_prompts[]
       (the rewriter chose which prompt index to use for this composition;
        initial pass — one set of images per composition, not variants)
    2. Composite text + images per the format's compositor template
    3. Write final image_url(s) back to workspace_run_outputs
    4. Mark status='ready' (operator final review on rendered output)

  If operator hits "test images" on a beat:
    → Re-fire image generation for THAT beat only with seed/prompt variation
    → Append new image_url to a future image_urls jsonb array on workspace_run_outputs
      (out-of-scope migration; flag for later)

  If operator flags a layout issue (bleed, highlight position, text size):
    → Re-fire compositor with adjustment directives
    → No re-fire of writer or rewriter

  Final operator sign-off: status='approved' or 'published' (existing flow).
```

---

## What the orchestrator (`api/lib/contentPack/index.js`) actually owns

```js
// api/lib/contentPack/index.js

import { distillBrief } from '../briefDistiller.js';
import { generateProductionPackageAdvanced } from '../fichteanWriter/core/multiPassWriter.js';
import { transformBeats } from './beatTransform.js';
import { saveScript, loadScript } from './scriptStore.js';
import { runMechanicalGate } from './mechanicalGate.js';
import { rewriteOneSlot } from './rewriter.js';
import { runHookEnrichment } from './hookEnrichment.js';

export async function generate({
  topic,
  brandProfile,
  brandKit,
  brandHandoff,                  // optional — distillBrief if missing
  researchContext,               // REQUIRED for new-script mode (passes through to distillBrief and saveScript)
  outputConfig,
  scriptId = null,               // if provided, skip distill + writer
  username,
  workspaceRunId,
  topicIndex,
  anthropicKey,
}) {
  // STAGE A: get the script
  let script;
  if (scriptId) {
    script = await loadScript(scriptId);
  } else {
    if (!researchContext) {
      throw new Error('contentPack.generate: researchContext required for new-script mode (caller already has it from topicResearcher).');
    }
    if (!brandHandoff) {
      brandHandoff = await distillBrief({
        topic, brandKit, brandProfile, researchContext, anthropicKey, username, workspaceRunId, topicIndex,
      });
    }

    const writerOutput = await generateProductionPackageAdvanced({
      topic, brandHandoff, brandProfile, /* ...other multiPass params per existing signature... */
    });

    // STEP 4.0 — translate legacy beat shape to contentPack shape.
    let transformed = transformBeats(writerOutput);

    if (!transformed.hook_variations || transformed.hook_variations.length < 5) {
      transformed.hook_variations = await runHookEnrichment({
        topic, beats: transformed.beats,
        research_snapshot: brandHandoff.research,
        audience_summary: brandProfile.audience_research,
        vocab_filters: pickVocabFilters(brandHandoff),
        anthropicKey,
      });
    }

    const persisted = await saveScript(transformed, {
      topic, brandProfile,
      research_id: researchContext.id || null,
      research_snapshot: researchContext.context_json || brandHandoff.research,
    });
    script = { ...transformed, id: persisted.id };
    scriptId = persisted.id;
  }

  // STAGE B: per-output rewriter loop
  const styleLanguage = brandProfile.design_language_id;
  const allVariations = [];

  for (const slot of outputConfig.outputs) {
    const variations = await rewriteOneSlot({
      script, slot, styleLanguage,
      vocab_filters: pickVocabFilters(brandHandoff),
      brandKit, brandHandoff, topic,
      anthropicKey, username, workspaceRunId, topicIndex,
    });
    allVariations.push(...variations);

    await recordScriptUsage({
      scriptId, brandProfileId: brandProfile.id,
      styleLanguage, format: slot.format, platform: slot.platform,
      slotKey: slot.slot_key, runId: workspaceRunId,
    });
  }

  return { script_id: scriptId, variation_count: allVariations.length };
}
```

The rewriter module (`rewriter.js`) handles:

- Looking up the active prompt row from `rewriter_prompts`
- Interpolating the user_prompt_template
- Firing the Opus call (with cache_control on system_prompt)
- Splitting the structured output into per-variation emissions
- Running mechanicalGate per emission
- Retrying once on critical violations (correction block in user message, system stays cached)
- Persisting `style_variations` rows

---

## Cost shape (estimated)

| Stage | Calls | Approx cost |
|---|---|---|
| Distill | 1 Sonnet 4.6 | ~$0.05 |
| multiPassWriter | 13–16 LLM (mostly Sonnet, 1–2 Opus) | ~$3–5 |
| Hook enrichment (when needed) | 1 Opus or Sonnet | ~$0.10–0.30 |
| Persist script | 0 (Supabase write) | ~$0 |
| Rewriter (per output) | 1 Opus, system cached after first call | ~$0.50–1.00 each |
| Mechanical gate | 0 (local) | ~$0 |
| Mechanical retry (when needed) | 1 Opus, cache hit | ~$0.30 each |
| Record usage | 0 | ~$0 |

For a typical pack (post + carousel + ad on 1 platform each, no
retries): ~$3–5 (writer) + ~$1.50 (3 rewriters) = **~$5–7 per pack**.

For reuse (script_id provided, no writer call): ~$1.50–2.50 per pack.

---

## What replaces the workspaceRunner's existing produceContent path

```diff
- const pack = await produceContent({ topic, brandKit, brandProfile, brandHandoff, outputConfig, ... });
+ const result = await contentPack.generate({ topic, brandKit, brandProfile, brandHandoff, outputConfig, scriptId, ... });
```

Drop the editorial-judge routing branches, the carousel-repair routing
branches, the mechanical-gate-pack-level routing. Keep:

- The per-slot failed-row writes when research is insufficient
- The usable-outputs gate before flipping run status
- The cost-summary reporting

The new flow returns `script_id` + variation count rather than a pack
of ready emissions. Render trigger moves to the operator's approval
action, not the workspaceRunner.

---

## Minimum-viable cutover order

0. Move `outputConfig.js`, `renderEmission.js`, `brandPalette.js` from
   `api/lib/contentProducer/` to `api/lib/`. Update imports in
   workspaceRunner. (These are the moved infra files.)
1. Apply migration (`01_MIGRATION.sql`).
2. Generate the ~60 prompt rows via the prompt-writing AI consuming
   `02_REWRITER_PROMPT_AUTHORING_BRIEF.md`. Insert into
   `rewriter_prompts`.
3. Build `api/lib/contentPack/beatTransform.js` (legacy →
   contentPack beat shape).
4. Build `api/lib/contentPack/scriptStore.js` (saveScript, loadScript,
   listForBrand).
5. Build `api/lib/contentPack/mechanicalGate.js` per
   `04_MECHANICAL_GATE_SPEC.md`.
6. Write the hook-only enrichment prompt per
   `03_HOOK_ENRICHMENT_INPUT_CONTRACT.md`. Build
   `api/lib/contentPack/hookEnrichment.js`.
7. Build `api/lib/contentPack/rewriter.js` (DB lookup + interpolate +
   fire + split + gate + retry + persist).
8. Build `api/lib/contentPack/compose.js` (cartesian product of
   approved variations → calls renderEmission per composition).
9. Build `api/lib/contentPack/index.js` (orchestrator per pseudocode
   above).
10. Wire into `api/lib/workspaceRunner.js`: replace `produceContent`
    call with `contentPack.generate` call. Drop the cron-resume path
    (`processContentProducerBatchCompletion`) — multiPassWriter
    doesn't use Anthropic Batch API.
11. Delete `api/lib/contentProducer/` writer files (NOT outputConfig /
    renderEmission / brandPalette — those moved in step 0).
12. Smoke test (Phase 7).
13. Build the approval UI (separate frontend track; not blocking
    backend cutover).

## compose.js contract

```js
// api/lib/contentPack/compose.js
import { renderEmission } from '../renderEmission.js';

export async function composeApproved({
  scriptId, styleLanguage, format, platform,
  brandKit, brandProfile, supabase, runId, userId, itemIndex, item, keys, designLanguageId,
  maxCompositions = 16,
}) {
  // 1. Load all keep + edited variations for (script, style, format, platform)
  const { data: variations } = await supabase
    .from('style_variations')
    .select('*')
    .eq('script_id', scriptId)
    .eq('style_language', styleLanguage)
    .eq('format', format)
    .eq('platform', platform)
    .in('status', ['keep', 'edited'])
    .order('beat_key, variation_index');

  // 2. Group by beat_key → array of approved variation rows
  const byBeat = {};
  for (const v of variations) {
    (byBeat[v.beat_key] = byBeat[v.beat_key] || []).push(v.edited_content || v.content);
  }

  // 3. Cartesian product across beats. Cap at maxCompositions.
  let compositions = [{}];
  for (const [beat_key, options] of Object.entries(byBeat)) {
    compositions = compositions.flatMap((c) => options.map((o) => ({ ...c, [beat_key]: o })));
    if (compositions.length > maxCompositions) {
      compositions = compositions.slice(0, maxCompositions);
      break;
    }
  }

  // 4. For each composition, reassemble emission shape and call renderEmission
  let written = 0, skipped = Math.max(0, /* uncapped */ 0);
  for (const comp of compositions) {
    const emission = reassembleEmission(comp, format, platform, styleLanguage);
    // renderEmission handles upsert + render + update — same path the
    // workspaceRunner uses. NO new picker service.
    const r = await renderEmission({
      emission,
      outputConfigSlot: { /* synthesised from format/platform */ },
      brandKit, brandProfile, supabase, runId, userId, itemIndex, item, keys, designLanguageId,
      username: undefined,
    });
    if (r.ok) written++;
  }
  return { written_count: written, skipped_count_due_to_cap: skipped };
}
```

`reassembleEmission` is format-specific:
- `post`: collapses `{ hook: {...}, body: {...}, ... }` → `{ slot_key, format:'post', platform, content: {...}, caption, hashtags }`
- `carousel`: collapses cover + interior + cta variations → `{ ..., slides: [{content, card_role, card_index}, ...] }`
- `ad`: collapses ad sub-variations → `{ ..., variations: [...] }`


Steps 1–8 can ship without the UI; the variations sit in the database
awaiting an interface. Step 10 unblocks operator usage.
