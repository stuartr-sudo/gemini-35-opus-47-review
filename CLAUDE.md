# CLAUDE.md

Guidance for Claude Code working in this repository. This file is kept intentionally lean (loads on every session). Subsystem deep-dives live under [`docs/subsystems/`](docs/subsystems/). Cross-cutting gotchas live in [`docs/gotchas.md`](docs/gotchas.md). Env vars live in [`.env.example`](.env.example) + [`docs/environment.md`](docs/environment.md).

## Coding Principles (Karpathy Guidelines)

**1. Think Before Coding** — State assumptions. If uncertain, ask. Present alternatives rather than silently picking. Push back when a simpler approach exists. Name what's confusing.

**2. Simplicity First** — Minimum code that solves the problem. No features beyond what was asked. No abstractions for single-use code. No "flexibility" that wasn't requested. No error handling for impossible scenarios. If 200 lines could be 50, rewrite it.

**3. Surgical Changes** — Touch only what you must. Don't "improve" adjacent code. Don't refactor what isn't broken. Match existing style. If you notice unrelated dead code, mention it — don't delete it. Remove imports/variables YOUR changes made unused.

**4. Goal-Driven Execution** — Transform tasks into verifiable goals ("Fix the bug" → "Reproduce it, then verify the fix"). For multi-step tasks, state a brief plan with verification at each step.

## Commands

```bash
npm run start      # Express API (port 3003) + Vite dev server (port 4390) concurrently
npm run server     # Express API only (port 3003)
npm run dev        # Vite frontend only (port 4390)
npm run build      # Production build → dist/
npm run preview    # Preview production build locally (Vite preview)
fly deploy         # Deploy to Fly.io (Sydney region)
```

No test runner or linter is configured.

## Architecture

Full-stack AI video ad creator. React 18 frontend + Express API backend, both backed by Supabase (Postgres + Auth + Storage). Video/image generation delegates to Wavespeed, FAL.ai, and OpenAI. TTS voiceover via Gemini TTS (default) or ElevenLabs, both through FAL.ai proxy.

**Frontend** (`src/`): Vite + React + Tailwind + Radix UI. Path alias `@` → `src/`. All API calls go through `src/lib/api.js` which injects Supabase JWT automatically. Auth via `src/contexts/AuthContext.jsx`. UI components follow shadcn/ui patterns (CVA + Radix) in `src/components/ui/`.

**Backend** (`server.js` + `api/`): Express server with JWT auth middleware (`authenticateToken`). Each API endpoint is a single file exporting `default async function handler(req, res)`. Routes registered in `server.js` — new handlers must be added there to be reachable. Two registration patterns coexist:
- Dynamic: `loadApiRoute('path/file.js')` inside an async route handler (most routes)
- Direct: `(await import('./api/path/file.js')).default` as the handler (campaigns block ~line 400)

Both work identically. Follow whichever pattern the surrounding routes use.

**Vite proxy**: `/api/*` requests proxy to `localhost:3003` with 180s timeout (configured in vite.config.js).

## Foundational infrastructure

- **API Key Resolution** (`api/lib/getUserKeys.js`): Queries `user_api_keys` table, falls back to server env vars if user email matches `OWNER_EMAIL` or appears in `SHARED_KEY_EMAILS`. Route handlers should call `getUserKeys()` instead of reading `process.env` directly for AI provider keys. Returns `{ falKey, wavespeedKey, openaiKey, elevenlabsKey, huggingfaceKey, anthropicKey, googleAiKey, exaKey, serpKey }` — note the `Key` suffix.
- **Model Registry** (`api/lib/modelRegistry.js`): Declarative config for all ~25 AI models. New models go here, not in if-else chains. See [`docs/subsystems/media-and-models.md`](docs/subsystems/media-and-models.md).
- **Media Generator** (`api/lib/mediaGenerator.js`): Generic dispatcher — `generateImageV2()` and `animateImageV2()` look up the model in the registry and handle provider-specific auth/polling.
- **Pipeline Helpers** (`api/lib/pipelineHelpers.js`): Shared polling logic for FAL.ai and Wavespeed. Also exports `uploadUrlToSupabase()`, `assembleShort()`, `extractLastFrame()`, etc.
- **Token Manager** (`api/lib/tokenManager.js`): Central OAuth token store via `platform_connections` table. Always resolve tokens via `loadTokens()` first for publishing.
- **Cost Logger** (`api/lib/costLogger.js`): Per-user API spend tracking. Call with `category` matching one of: `openai`, `fal`, `wavespeed`, `elevenlabs`.

## Subsystem index

Open the relevant doc when working on these areas — each is self-contained and has its own gotchas section.

| Area | Doc |
|---|---|
| Shorts Builder (incl. Kinetic/Comic modes, Brand Mode, Voice, Captions, Audio Library, Draft System, Scene Repair, Workflow Engine) | [shorts-builder.md](docs/subsystems/shorts-builder.md) |
| **contentProducer** (Distiller → Writer → Render pipeline for /workspace runs) | [content-producer.md](docs/subsystems/content-producer.md) |
| Fichtean Writer + Audience Research Engine | [fichtean-writer.md](docs/subsystems/fichtean-writer.md) |
| Model Registry, JumpStart, Imagineer, Turnaround, 3D Viewer, Style Presets, Cohesive Prompt Builder | [media-and-models.md](docs/subsystems/media-and-models.md) |
| LoRA Training Studio (RunPod + FAL) | [lora-training.md](docs/subsystems/lora-training.md) |
| Content Studio Phase 2 (scheduling + orchestration) | [content-studio.md](docs/subsystems/content-studio.md) |
| LinkedIn Posting Tool, Carousel Builder, Storyboards | [content-tools.md](docs/subsystems/content-tools.md) |
| Paid Ads Manager + Ad Intelligence | [ads.md](docs/subsystems/ads.md) |
| Platform OAuth + Token Manager + Platform Publishers + YouTube | [publishing.md](docs/subsystems/publishing.md) |
| Brand Kit, Library, Review Widget, Proposal Pages, misc | [misc.md](docs/subsystems/misc.md) |
| Gotchas (cross-cutting) | [gotchas.md](docs/gotchas.md) |
| Environment variables | [environment.md](docs/environment.md) |

Design specs live in [`docs/superpowers/specs/`](docs/superpowers/specs/), implementation plans in [`docs/superpowers/plans/`](docs/superpowers/plans/). Check these before starting related work — they contain architecture decisions and reviewed requirements.

## Critical gotchas (top 10)

These recur often enough to warrant being in the lean file. The full list is in [gotchas.md](docs/gotchas.md).

1. **FAL CDN URLs expire within 24h**. Always `uploadUrlToSupabase()` generated media before storing URLs in the DB or showing them in production pages. The Shorts Builder auto-saves each clip to Supabase immediately after generation.
2. **`dotenv.config({ override: true })` in server.js is intentional**. Without it, empty shell env vars override `.env` values silently.
3. **`src/lib/api.js` `apiFetch` returns a raw `fetch()` Response object**. Callers MUST chain `.then(r => r.json())` and check for `.error` in the parsed result.
4. **`jobs.campaign_id` lives inside `input_json` JSONB**, not as a top-level column. Query via `.eq('input_json->>campaign_id', id)`. `ad_drafts` DOES have a top-level `campaign_id` — don't confuse them.
5. **Video model duration formats differ by provider**. Veo 3.1 / Veo 3.1 Lite accept ONLY `'4s'`, `'6s'`, `'8s'`. The model registry handles this — don't hardcode duration format.
6. **`generate_audio` gotchas**. Only supported by Kling v3/O3, Veo 3.1 / Veo 3.1 Lite, Grok R2V. Grok R2V and Veo 3.1 Lite both default to `true` if omitted — explicitly send `false` for Shorts. PixVerse V6 uses `generate_audio_switch` (different param name).
7. **Veo 3.1 R2V cannot handle plain white/blank reference backgrounds** — 422 `no_media_generated`. Use Grok R2V for white refs, or the Turnaround "Scene Environment" mode.
8. **`toast.success()` and `toast.info()` are silenced globally** in `App.jsx`. Only `toast.error()` and `toast.warning()` display. Don't add new success toasts expecting them to show up.
9. **Deploying restarts the Fly machine and KILLS any running pipeline mid-generation.** ALWAYS: `git push` first, THEN `fly deploy`. Never deploy during active generation — check Content Studio's `content_plan_items` for `status='generating'` too.
10. **`[BEAT]` markers in narration** → converted to TTS pauses per provider (`...` for Maya/Gemini/ElevenLabs, `<#0.8#>` for MiniMax). Don't strip them entirely (loses dramatic timing) or leave them literal (TTS speaks them).

## Verification Rules

Verification (build check, screenshot, snapshot, etc.) is **NOT required** for:
- Comment additions or removals, formatting/whitespace, import reordering
- Variable renaming with no logic change
- Documentation updates
- Data-only preset/style changes (adding styles, updating thumbnail URLs, adjusting prompt text)

Verification **IS required** for:
- Bug fixes, new features or endpoints
- Refactoring that changes logic
- Dependency changes, config changes that affect runtime behavior
- Database migrations or RLS policy changes

## Deployment

- **Primary**: Fly.io (`fly.toml`) — Sydney region, Express serves both API and built frontend on port 3000.
- **Domains**: `stitchstudios.app` (primary), `app.sewo.io` (alias). `sewo.io` redirects to `stitchstudios.app` via Express middleware in `server.js` (Namecheap DNS → Fly.io → 301 redirect). Don't remove the redirect middleware.
- **Fly.io only** — Never use Vercel.
- **CI/CD**: No auto-deploy. Must manually run `fly deploy` after pushing to `main`. A GitHub Actions workflow file exists (`.github/workflows/fly-deploy.yml`) but is not active.
- **Docker**: Multi-stage `Dockerfile` at project root (deps → builder → runner). Used by Fly.io builds. `docker/lora-trainer/` is a SEPARATE image for RunPod, NOT part of the Fly.io build.
- Fly.io deploys can fail with lease conflicts if a previous deploy is still rolling out. Wait ~60s and retry.
