# Gotchas

Project-wide footguns, quirks, and non-obvious behavior. Grouped by area. Subsystem-specific gotchas live in their subsystem docs — this file is the catch-all for cross-cutting concerns.

## Dead code (don't route to or extend)

- **Pages**: `src/pages/SetupKeys.jsx`, `src/pages/ShortsWizardPage.jsx`
- **Storyboard modals**: `src/components/modals/StoryboardPlannerModal.jsx`, `src/components/storyboard/StoryboardEditor.jsx`, `src/components/modals/StoryboardPlannerWizard.jsx`
- **Old framework system**: `src/lib/builderFrameworks.js`, `api/lib/frameworkMatcher.js`, `data/framework-embeddings.json`, `scripts/compute-framework-embeddings.js` — superseded by `nicheBlueprints.js` + `productionEngine.js`
- **Video Style Frameworks** (`api/lib/videoStyleFrameworks.js`): LEGACY 76 structural frameworks, superseded by the Production Engine's Fichtean Curve beat structure + niche blueprints
- **Legacy script generator** (`api/lib/scriptGenerator.js` + `api/lib/narrativeGenerator.js`): used by old workbench drafts only
- **Old ads prompts** in `api/ads/generate.js` (LINKEDIN_SYSTEM, GOOGLE_RSA_SYSTEM, META_SYSTEM): dead code — generation routes through `generateAdCopy()` now
- **Old discovery page**: `AdDiscoveryPage.jsx` and `api/ads/discover.js` are deprecated — both routes redirect to `/ads/intelligence`

Active pages:
- Shorts: `ShortsBuilderPage.jsx` at `/shorts/workbench`. `/shorts/new` and `/shorts/builder` both redirect there.
- Storyboards: `StoryboardWorkspace.jsx` at `/storyboards/:id`
- Shorts draft review: `/shorts/draft/:draftId`

## Unused dependencies (safe to remove)

5 Radix UI packages installed but unused: `react-dropdown-menu`, `react-progress`, `react-slider`, `react-switch`, `react-tooltip`.

## Database & migrations

- Migrations are loose SQL files at project root (`supabase-migration.sql`, `supabase-migration-v2.sql` through `v8`, plus `-tags`, `-storyboard-presets`, `-shorts-overhaul`, `-linkedin`, `-app-source`, `-library-metadata`, `-proposal-media`, `-storyboard-system`, `-carousel`, `-carousel-video`, `-ads`), in `api/migrations/`, and in `supabase/migrations/` (newer, date-prefixed format like `20260401_lora_training_model.sql`). Not managed by Supabase CLI.
- Tag tables (`image_tags`, `image_tag_links`) require migration `supabase-migration-tags.sql`. Without it, the library shows 404/500 errors on tag queries.
- The `jobs` table stores `campaign_id` inside the `input_json` JSONB column, not as a top-level column. Query via `.eq('input_json->>campaign_id', id)`. The `ad_drafts` table DOES have a top-level `campaign_id` column — don't confuse the two.

## Environment / config

- `.env` lines must each have their own newline — concatenated lines silently break dotenv parsing.
- `server.js` uses `dotenv.config({ override: true })` — this is intentional. Without `override`, env vars set (even as empty string) in the shell environment take precedence over `.env` values, causing silent auth failures (e.g., `ANTHROPIC_API_KEY` appears loaded but is empty).
- Vite dev server runs on port 4390 (not the default 5173).

## Server routing

- Some routes return immediately and do background work (e.g., `generate-thumbnails`). Check for `res.json()` before async blocks.
- Tag routes in server.js must be registered in specificity order: `/api/library/tags/auto-tag`, `/api/library/tags/assign`, `/api/library/tags/unassign` BEFORE the catch-all `/api/library/tags`. Express matches first registered route.
- Storyboard script + preview generation routes must be registered BEFORE the `/api/storyboard/projects*` catch-all in server.js.

## Frontend API helper

`src/lib/api.js` `apiFetch` returns a **raw `fetch()` Response object** — callers MUST chain `.then(r => r.json())` to get parsed JSON. Without it, `data.results` is `undefined`. It also never checks `response.ok` — 4xx/5xx responses are silently parsed. Any new frontend code using `apiFetch` must include both `.then(r => r.json())` and check for `.error` in the parsed result.

## Toast / notifications

- `toast.success()` and `toast.info()` are silenced globally in `App.jsx` — only `toast.error()` and `toast.warning()` display to the user. Don't add new success/info toasts expecting them to appear.
- `SlideOverPanel` (`src/components/ui/slide-over-panel.jsx`) has an `onPointerDownOutside` handler that prevents the modal from closing when clicking floating elements (notifications, toasts) that render outside the dialog at `fixed bottom-*` positions. The "Image Generated" notification in `VideoAdvertCreator.jsx` also has `onPointerDown` stopPropagation for the same reason. Both are needed — removing either re-introduces the close-on-notification-click bug.

## Images & generation

- `fal-ai/nano-banana-2` (T2I generation) and `fal-ai/nano-banana-2/edit` (I2I composition with `image_urls[]`) are separate FAL endpoints. Same applies to Seedream. Don't confuse them — `api/imagineer/generate.js` hits the base endpoint, `api/imagineer/edit.js` hits the `/edit` variant.
- `nano-banana-2/edit` multi-image composition requires explicit composition prompts ("composite the character into the scene, matching lighting and perspective") — vague prompts produce sticker-on-background results rather than natural composites.
- The `/api/imagineer/result` poller uses a model-to-endpoint map and truncates FAL paths to 2 segments for queue URLs. Edit models get a `-edit` suffix appended to the model ID so the poller resolves the correct endpoint.
- Imagineer has its own `STYLE_PROMPTS` map (~86 styles) in `api/imagineer/generate.js` — separate from the 14 visual styles in `api/lib/visualStyles.js` (Shorts only). Don't confuse the two.
- In `ImagineerModal.jsx`, `isWavespeed` (line ~278) is misleadingly named — it actually means `multiImage` (true for nano-banana-2 too, not just Wavespeed models). The actual provider check is `isWavespeedModel = i2iModel.startsWith('wavespeed-')` on line ~465. When debugging I2I routing, check both variables.
- Multi-style bulk generation (Imagineer T2I, Imagineer I2I, Edit Image) uses `CONCURRENCY = 2` batching — firing all `build-cohesive` + generation calls simultaneously causes 502s from stacked OpenAI/provider API calls. Always batch with `Promise.allSettled` in groups of 2.

## Video generation

- All Veo 3.1 endpoints (`generate.js`, `extend.js`) use `auto_fix: true` so FAL rewrites prompts that trigger content policy (copyrighted brand names). The Cohesive Prompt Builder's storyboard system prompt also strips brand names (Pixar, Disney, DreamWorks, Cocomelon, etc.) proactively. All style preset files are brand-free. If Veo R2V returns 422 "no_media_generated", check for brand names in the prompt.
- FAL CDN URLs (`v3b.fal.media`, `fal.media`) are temporary and expire within 24 hours. Always upload generated media to Supabase storage via `uploadUrlToSupabase()` or the `/api/library/save` endpoint before storing URLs in the database or displaying them in production pages. The Shorts Builder auto-saves each clip to Supabase immediately after generation.
- Video model duration formats differ by provider: Veo 3.1 and Veo 3.1 Lite accept ONLY `'4s'`, `'6s'`, `'8s'` — any other value (including `'5s'`, `'7s'`) causes a 422 error. The `veoDuration()` function in modelRegistry.js maps: ≤4→4s, ≤6→6s, else→8s. Kling/Wan/PixVerse use `"5"`/`"10"` (string number), Wavespeed uses integer `5`/`8`, some models (Hailuo, Wan Pro) don't accept duration at all. The model registry handles this — don't hardcode duration format.
- `generate_audio` is only supported by Kling v3, Kling O3, Veo 3.1, Veo 3.1 Lite, and Grok R2V. Passing it to other video models will cause errors. The frontend toggle only shows for these models.
  - **Grok R2V defaults `generate_audio` to true if omitted** — always send `generate_audio: false` explicitly unless the user toggled audio on.
  - **Veo 3.1 Lite also defaults `generate_audio` to true** — must explicitly send `false` for Shorts clips.
- **PixVerse V6 uses `generate_audio_switch`** (NOT `generate_audio`) for its audio parameter — a different param name than every other model. The model registry `buildBody()` and JumpStart handler both handle this correctly. Don't confuse with PixVerse v4.5 which has no audio support.
- Veo 3.1 R2V cannot handle reference images with plain white/blank backgrounds (e.g., standard turnaround sheets). References MUST have contextual scene backgrounds — white-background illustrated/cartoon art consistently fails with 422 `no_media_generated` after ~90s. Grok R2V handles white-background references fine. For turnaround images intended as R2V references, use the "Scene Environment" background mode in the Turnaround wizard.
- Grok Imagine Extend (`xai/grok-imagine-video/extend-video`) returns the original video + extension stitched together, not just the extension. Input video must be MP4 (H.264/H.265/AV1), 2-15s long. Extension duration: 2-10s (default 6). Unlike Veo 3.1 Extend, it has no audio support.
- Shorts Builder always forces `generate_audio: false` for video clips — it has its own voiceover + music.

## FAL specifics

- FAL `ffmpeg-api/compose` supports three track types: `'video'`, `'audio'`, and `'image'`. Static images MUST use `type: 'image'` — using `type: 'video'` with image URLs only renders the first frame. `assembleShort()` and `assembleCarouselVideo()` use `type: 'video'` (video clips); `assembleCarouselSlideshow()` uses `type: 'image'` (static images).
- `pollFalQueue` uses the full model endpoint path for queue URLs (e.g. `fal-ai/ffmpeg-api/compose`, not `fal-ai/ffmpeg-api`). Never truncate multi-segment FAL paths — it causes 404s.
- `extractLastFrame` uses `frame_type: 'last'` (not manual `frame_time` calculation). The FAL extract-frame API supports `'first'`, `'middle'`, `'last'`.
- `uploadUrlToSupabase` extension detection: falls back to URL extension and folder name when content-type is ambiguous. The `pipeline/finals` folder forces `.mp4`. Previously defaulted everything unknown to `.mp3` which broke video files.
- `api/lib/modelRegistry.js` image models use either `image_size` (Flux, SeeDream, Ideogram) or `aspect_ratio` (Imagen4, Kling Image, Grok) — check the registry's `buildBody()` before adding new models.
- Captions use `fal-ai/workflow-utilities/auto-subtitle` (NOT `fal-ai/auto-caption` which was replaced). Output is `output.video.url`.

## Claude / Anthropic SDK

- The Shorts Builder production engine uses Claude Opus 4.7 (`claude-opus-4-7`) via Anthropic SDK, NOT OpenAI. The old narrative generator used GPT. Don't mix up the SDKs when modifying `productionEngine.js`.
- The production engine's Zod schema is enforced via Claude tool_use (not OpenAI's `response_format`). The tool is named `production_package` and uses `zodToJsonSchema` to convert the Zod schema. If adding new fields to the schema, add them to both the Zod definition AND update the tool's `input_schema`.

## Fichtean Writer

- `fichteanWriter/core/deBonoSchwartz.js` exports a HAT_AWARENESS_MATRIX with 30-cell weights (0-5). Pairings with weight ≤1 are blocked by `validateHatAwarenessPairing()` unless `allowLowSignal: true` is passed. The format adapters call this before delegating to engines.
- All format adapters pass `_audienceFraming` to their underlying engines. When omitted (no research data), the system prompt is byte-identical to before — zero regression risk. When brand_profiles.audience_research is populated (via `POST /api/brands/research`), the Fichtean Writer dispatcher auto-populates `_audienceFraming` from stored data — no caller changes needed.
- `extractAudienceFraming()` in `audienceResearchEngine.js` maps emotional drivers to hats: fear→black, identity→red, curiosity→green, injustice→black, wonder→yellow. Manual overrides (passing `audienceAwareness`/`deBonoLens` explicitly) always take precedence over auto-population. v2 adds coverage checking — if the auto-selected hat has `coverage: 'insufficient'`, it falls back to the hat with best coverage. Only applies to auto-selection; explicit `hatKey` overrides skip the check.
- `runAudienceResearch()` v2 takes `{ brief, userId, username, depth }` — NOT a brand profile directly. Use `extractBriefFromProfile(brand)` to convert. The v1 signature `{ brand, userId, username }` is removed.

## Shorts pipeline

- `[BEAT]` markers in `narration_full` are converted to `...` pauses before sending to TTS. Do NOT strip them entirely (removes dramatic timing) or leave them literal (TTS fails/speaks them).
- Character reference blocks in visual prompts use the format `[role: physical description]`. The Cohesive Prompt Builder is instructed to preserve these VERBATIM — never paraphrase character descriptions, as identical wording produces consistent characters in AI image generation.
- `analyzeFrameContinuity()` accepts an optional `characterReferences` array as third parameter. When provided, it instructs GPT-4 vision to check character appearance against the references.
- `assembleShort()` accepts `sfxTracks` (positioned per-beat SFX) and `musicEvents` (volume automation). Both are optional — null falls back to legacy behavior (single SFX, flat music volume).
- Music must ALWAYS be instrumental (`lyrics_prompt: '[Instrumental]'`), never lyrics.

## Brand Mode

- Brand Mode uses `brand_profiles` table (content strategy) linked to `brand_kit` (visual identity) via `brand_kit_id`. They are separate tables. Brand Kit = how things look. Brand Profile = what things say.
- Brand profile `content_angles` is a JSONB array, not a separate table. Each angle has `preferred_niche` which overrides the brand's `primary_niche` when that angle is selected.
- `validateBrandContent()` runs after script generation in brand mode and returns violations, but does NOT block generation. Violations are shown as warnings in the UI — the user decides whether to fix them.
- Brand URL extraction (`extract-url.js`) returns `suggested_content_angles` (not `content_angles`) — the frontend maps these into `content_angles` format with auto-generated IDs in the `handleUrlExtract` function.
- `BRAND_WRITING_PRINCIPLES` is a large string constant injected into the system prompt only in brand mode. It stacks with (not replaces) the existing Fichtean Curve craft rules. If the system prompt gets too long, this is the first candidate for compression.
- `window.__brandTopicContext` is used as a bridge to pass story context from brand topic selection to the script generator. This is a temporary workaround — should be refactored to proper state.

## Cost Ledger

`cost_ledger` categories map to providers on the dashboard: `openai` → OpenAI, `fal` → FAL.ai, `wavespeed` → Wavespeed, `elevenlabs` → FAL.ai (goes through FAL proxy). Use these exact category strings when calling `logCost()`.

## Proposal Page

`ProposalPage` uses a `PasswordGate` → `ProposalContent` split. `useScrollAnimation` must run inside `ProposalContent` (not the parent), otherwise `[data-animate]` elements are invisible after unlock because the IntersectionObserver fires before content mounts.

## Turnaround

Turnaround `buildTurnaroundPrompt` expression conflict resolution (swapping Row 2 expressions when negative prompt conflicts) only runs for `poseSet === 'standard-24'`. Other pose sets define their own rows and skip this logic entirely.

## Style presets

`src/lib/stylePresets.js` uses a `T` object mapping key names to FAL CDN thumbnail URLs. When adding new thumbnails, ensure no duplicate keys exist in `T` — JS objects use last-defined key, silently overriding earlier definitions.

## Design specs

Design specs live in `docs/superpowers/specs/`, implementation plans in `docs/superpowers/plans/`. Check these before starting related work — they contain architecture decisions and reviewed requirements.

## Deploy hygiene

- After completing code changes, always check if a Fly.io deploy is needed (`git log origin/main..HEAD` for unpushed commits, then `fly deploy`). Previous sessions may have pushed code but not deployed.
- When resuming from a previous session, check `git log --oneline -5` before re-investigating — work may already be committed.
- **Deploying restarts the Fly machine and KILLS any running pipeline mid-generation.** Never deploy during active generation. ALWAYS: `git push` first, THEN `fly deploy`.
- Fly.io deploys can fail with lease conflicts if a previous deploy is still rolling out. Wait ~60s and retry `fly deploy`.
