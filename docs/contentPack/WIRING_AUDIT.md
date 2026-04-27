# contentPack — End-to-End Wiring Audit

> Every code path traced from operator click → rendered image. If any link
> is broken at runtime, this doc is wrong; tell me.

Last verified: dummy smoke (`scripts/smoke-contentpack-dummy.mjs`) +
`node -e "import('./server.js')"` + `npm run build` after every edit in
the rebuild branch.

---

## Path 1: Operator submits a run (the generate path)

```
Frontend (WorkspacePage.jsx)
  │  POST /api/workspace/runs  { brand_kit_id, items: [...] }
  ▼
server.js  (line 1428-ish)
  │  app.all('/api/workspace/runs', authenticateToken, runs.js)
  ▼
api/workspace/runs.js  (POST !runId branch)
  │  - validates items shape
  │  - confirms brand_kit ownership
  │  - resolves brand_profile (active, has design_language_id, has output_formats)
  │  - INSERT INTO workspace_runs
  │  - setImmediate(() => runWorkspaceRun({runId, userId, username}))
  │  - returns { run_id, status: 'queued', total }
  ▼
api/lib/workspaceRunner.js  (runWorkspaceRun)
  │  for each item in run.items:
  │    - markRun status='researching'
  │    - researchTopic() → research_context  (Exa + SerpAPI)
  │    - INSERT INTO research_contexts (cached, 7-day TTL)
  │    - markRun status='distilling'
  │    - distillBrief({topic, brandKit, brandProfile, researchContext, ...})  (Sonnet 4.6)
  │    - markRun status='producing'
  │    - buildOutputConfig({brandKit, brandProfile, topic, brandHandoff})
  │    - contentPack.generate({ topic, brandKit, brandProfile, brandHandoff,
  │        researchContext, outputConfig, username, workspaceRunId, topicIndex,
  │        anthropicKey })
  │      ▼
  │    api/lib/contentPack/index.js  (generate)
  │      │  STAGE A: get the script
  │      │    - if scriptId provided: scriptStore.loadScript(scriptId)
  │      │    - else:
  │      │       generateProductionPackageAdvanced(...)  ← multiPassWriter (13-pass pipeline)
  │      │       beatTransform.transformBeats(writerOutput)  ← legacy → contentPack shape
  │      │       if hook_variations.length < 5: runHookEnrichment(...) (Sonnet 4.6)
  │      │       scriptStore.saveScript(transformed, {topic, brandProfile, research_id, research_snapshot})
  │      │         INSERT INTO multi_pass_scripts  (CHECK: ≥1 beat, ≥5 hooks)
  │      │  STAGE B: per-output rewriter loop
  │      │    for each slot in outputConfig.outputs:
  │      │       rewriteOneSlot({script, slot, styleLanguage, vocab_filters,
  │      │         brandKit, brandHandoff, topic, brandProfileId, scriptId, ...})
  │      │         ▼
  │      │       api/lib/contentPack/rewriter.js
  │      │         │  SELECT * FROM rewriter_prompts
  │      │         │    WHERE style_language=$1 AND format=$2 AND platform=$3 AND is_active=true
  │      │         │  interpolate user_prompt_template with userVars
  │      │         │  client.messages.stream(... cache_control: ephemeral ...)
  │      │         │  → tool_use input
  │      │         │  runMechanicalGate(emission)  → { passed, violations }
  │      │         │  if !passed: 1× retry with correction in user msg
  │      │         │  splitIntoVariations(emission) → rows
  │      │         │  INSERT INTO style_variations (status='pending')
  │      │         │  return { variations, gate, retries, emission }
  │      │       recordScriptUsage({scriptId, brandProfileId, format, platform, slot_key, runId})
  │      │         INSERT INTO script_usage
  │      │  return { script_id, variation_count }
  │      ▼
  │    workspaceRunner.js continues:
  │      for each slot in outputConfig.outputs:
  │         supabase.from('workspace_run_outputs').upsert({
  │           run_id, user_id, item_index, format, platform,
  │           placement_id, status: 'needs_review',
  │           error: 'awaiting operator approval — script_id=...'
  │         }, { onConflict: 'run_id,item_index,format,platform' })
  │  - cost_ledger summary
  │  - markRun status='completed' (or 'failed' if 0 usable outputs)
```

**Verified:**
- `runs.js` line 128 → `runWorkspaceRun({runId, userId, username})` ✓
- `workspaceRunner.js` line 33 → `import { buildOutputConfig } from './contentProducer/outputConfig.js'` ✓ (kept as infra)
- `workspaceRunner.js` line 34 → `import * as contentPack from './contentPack/index.js'` ✓
- `workspaceRunner.js` ~line 730 → `contentPack.generate({...})` call ✓
- `workspaceRunner.js` ~line 760 → placeholder row upsert per slot ✓
- DB cascade: deleting `multi_pass_scripts` cascades to `style_variations` and `script_usage` (FK ON DELETE CASCADE) ✓ (verified in dummy smoke)

---

## Path 2: Operator approves variations (the approval path)

```
Frontend (WorkspaceRunPage.jsx)
  │  Link to: /workspace/runs/:id/approve
  ▼
WorkspaceApprovalPage.jsx
  │  on mount: GET /api/workspace/runs/:runId/variations
  ▼
server.js  (NEW route, before runs wildcard)
  │  app.all('/api/workspace/runs/*/variations', authenticateToken, variations.js)
  ▼
api/workspace/variations.js  (GET branch)
  │  - verify run.user_id == auth user
  │  - SELECT script_id FROM script_usage WHERE run_id = $runId
  │  - SELECT * FROM multi_pass_scripts WHERE id IN (...)
  │  - SELECT * FROM style_variations WHERE script_id IN (...) ORDER BY slot_key, beat_key, variation_index
  │  - derive `slots[]` summary (per-beat keep/total counts)
  │  - return { run, scripts, variations, slots }
  ▼
WorkspaceApprovalPage.jsx renders:
  │  Slot card per slot_key (collapsible)
  │  Per beat group (hook / context / climax / etc.)
  │  Per variation row: KEEP / EDIT / DELETE buttons
  │  "Send to Render" button per slot (enabled when every beat has ≥1 keep)
  ▼
On KEEP click:
  │  PATCH /api/workspace/variations/:id  { action: 'keep' }
  ▼
api/workspace/variations.js  (PATCH branch)
  │  - join check: variation.script_id → multi_pass_scripts.user_id == auth user
  │  - UPDATE style_variations SET status='keep', approved_at=now() WHERE id=$1
  │  - return { variation }

On EDIT click:
  │  modal opens with JSON.stringify(content, null, 2) in textarea
  │  on save: PATCH /api/workspace/variations/:id  { action: 'edit', edited_content: <parsed> }
  ▼
  same handler: UPDATE ... SET status='edited', edited_content=$2

On DELETE click:
  │  DELETE /api/workspace/variations/:id
  ▼
  same handler: DELETE FROM style_variations WHERE id=$1
```

**Verified:**
- App.jsx → `/workspace/runs/:id/approve` route imports WorkspaceApprovalPage ✓
- `npm run build` compiles cleanly with the new page ✓
- variations.js handles 4 endpoints (GET runs/:id/variations, PATCH variations/:id, DELETE variations/:id, POST runs/:id/compose) ✓
- Server routes registered BEFORE the runs.js wildcard so they take precedence ✓ (verified in server.js order)

---

## Path 3: Operator triggers render (the compose path)

```
WorkspaceApprovalPage.jsx — "Send to Render" button per slot
  │  POST /api/workspace/runs/:runId/compose  { slot_key, max_compositions: 16 }
  ▼
server.js → variations.js  (POST runs/:id/compose branch)
  │  - verify run.user_id == auth user
  │  - SELECT script_id, format, platform, slot_key FROM script_usage
  │      WHERE run_id=$runId AND slot_key=$slot_key
  │  - SELECT * FROM brand_kit, brand_profiles
  │  - buildOutputConfig({brandKit, brandProfile, topic, brandHandoff: null})
  │  - find outputConfig.outputs.find(s => s.slot_key === slot_key) → slot
  │  - getUserKeys(username) → { falKey, anthropicKey, ... }
  │  - composeApproved({scriptId, styleLanguage, format, platform, slotKey,
  │      placement, brandKit, brandProfile, runId, userId, itemIndex,
  │      item, keys, designLanguageId, username, maxCompositions})
  │    ▼
  │  api/lib/contentPack/compose.js  (composeApproved)
  │    │  SELECT * FROM style_variations
  │    │    WHERE script_id=$1 AND style_language=$2 AND format=$3 AND platform=$4
  │    │    AND status IN ('keep', 'edited')
  │    │    ORDER BY beat_key, variation_index
  │    │  group by beat_key
  │    │  cartesian product (capped at maxCompositions)
  │    │  for each composition:
  │    │     reassembleEmission(comp, format, platform, styleLanguage, slotKey)
  │    │     → { slot_key, format, platform, style_language, content/slides/variations, ... }
  │    │     renderEmission({emission, outputConfigSlot, brandKit, brandProfile,
  │    │       supabase, runId, userId, itemIndex, item, keys, designLanguageId, username})
  │    │       ▼
  │    │     api/lib/contentProducer/renderEmission.js  (kept as shared infra)
  │    │       │  upsert workspace_run_outputs row (status='generating')
  │    │       │  generatePostBackgroundImage (FAL)         [post + ad paths]
  │    │       │  generateCompositionPlan(...)              (Anthropic compositionPlanner)
  │    │       │  renderComposition / renderCarouselComposition (Puppeteer + Tailwind)
  │    │       │  upload to Supabase storage 'media' bucket
  │    │       │  update workspace_run_outputs SET image_url, status='ready', ...
  │    │  return { written_count, skipped_count_due_to_cap }
```

**Verified:**
- compose.js imports `renderEmission` from `'../contentProducer/renderEmission.js'` ✓ (renderEmission was retained, not deleted in Phase 6)
- variations.js compose handler reconstructs full placement via buildOutputConfig (so renderer gets dimensions + char_limits, not just placement_id stub) ✓
- workspace_run_outputs upsert with onConflict 'run_id,item_index,format,platform' MERGES the placeholder row's status='needs_review' to 'generating' then to 'ready' ✓
- FAL key resolution via getUserKeys (per-user keys with OWNER_EMAIL fallback) ✓

---

## What is NOT yet wired (gaps the user will hit)

### G1. Multi-topic runs

The compose path assumes `itemIndex = 0` (first topic). Multi-topic runs (≥2 items) write multiple `script_usage` rows per slot_key (one per topic). The current GET /variations endpoint returns ALL of them but the UI doesn't yet group BY topic. Single-topic runs work cleanly; multi-topic UI is a future iteration.

### G2. Edited content schema validation

The PATCH /variations/:id `{action:'edit', edited_content}` endpoint accepts ANY object as edited_content. There's no Zod re-validation against the per-format slot contract. An operator could save invalid JSON and the renderer would crash. **Recommendation:** add a per-format Zod schema validation step, or require operator EDIT to satisfy the same input_schema as the rewriter's tool_use.

### G3. Render fan-out without compose retry logic

If `composeApproved` writes 16 workspace_run_outputs rows and 4 of them fail (FAL timeout, etc.), there's no retry. The operator would need to manually re-trigger. **Recommendation:** add a "Retry failed renders" button on the run page.

### G4. The approval UI doesn't show images

After Send to Render, the operator returns to `/workspace/runs/:id` to see the rendered images. The approval page doesn't show before/after. **Recommendation:** add an image preview alongside the variation rows once rendered.

### G5. The cron is disabled but not removed

`api/cron/process-content-producer-batches.js` is now a no-op handler. If your scheduler (Fly Machines, Vercel Crons, etc.) still pings it, it'll return 200 with `{disabled: true}`. **Recommendation:** drop the cron registration entirely.

### G6. Anthropic credits

The full E2E smoke (`scripts/smoke-contentpack.mjs`) hit a 400 "credit balance too low" — the pipeline reaches Anthropic's API correctly but no credits are available. Top up before running the live E2E.

---

## File map — what changed for the contentPack rebuild

```
NEW
  api/lib/contentPack/
    beatTransform.js
    compose.js
    hookEnrichment.js
    index.js                 (orchestrator)
    mechanicalGate.js
    rewriter.js
    scriptStore.js
  api/workspace/variations.js  (NEW: 4 endpoints for the approval surface)
  src/pages/WorkspaceApprovalPage.jsx
  scripts/seed-rewriter-prompts.mjs        (4 prompts seeded)
  scripts/seed-rewriter-prompts-batch2.mjs (6 prompts seeded — total 10)
  scripts/smoke-contentpack.mjs            (full E2E — needs credits)
  scripts/smoke-contentpack-dummy.mjs      (DB+gate+cartesian smoke, $0 spend)
  docs/contentPack/INPUTS_AND_VARIABLES.md (rewriter prompt-author contract)
  docs/contentPack/WIRING_AUDIT.md         (this file)
  contentPack-spec/                        (5-file design spec)
  supabase/migrations/contentpack_v1.sql   (4 tables: multi_pass_scripts,
                                            script_usage, style_variations,
                                            rewriter_prompts)

MODIFIED
  api/lib/workspaceRunner.js              (1218 → 1072 lines; produceContent → contentPack.generate)
  api/cron/process-content-producer-batches.js  (gutted to no-op)
  src/App.jsx                             (route /workspace/runs/:id/approve)
  src/pages/WorkspaceRunPage.jsx          (link to approval page)
  server.js                               (variations route registered before runs wildcard)

DELETED  (api/lib/contentProducer/)
  index.js  batch.js  systemPrompt.js  userPrompt.js
  qualityGates.js  packSchema.js  editorialJudge.js  repairCarouselEmission.js

RETAINED (api/lib/contentProducer/) as shared infra
  outputConfig.js  renderEmission.js  brandPalette.js  slotContracts.js
```

---

## To re-verify the wiring after any change

```bash
cd /Users/stuarta/stitch
node -e "import('./server.js').catch(e => { console.error(e.stack); process.exit(1) })"   # server imports
node -e "import('./api/lib/contentPack/index.js')"                                          # orchestrator imports
node -e "import('./api/workspace/variations.js')"                                           # variations API imports
npm run build                                                                                # frontend compiles
node scripts/smoke-contentpack-dummy.mjs                                                     # DB+gate+cartesian work
```

When credits are restored:
```bash
node scripts/smoke-contentpack.mjs   # full E2E, ~$3-5
```
