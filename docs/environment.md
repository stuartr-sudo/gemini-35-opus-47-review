# Environment Variables

All env vars are documented in `.env.example` — refer to that file for the full list with comments. Key things to know:

## Naming conventions

- `WAVESPEED_API_KEY` is the canonical name (never `WAVESPEED_KEY`)
- Frontend vars must be prefixed `VITE_` (e.g. `VITE_SUPABASE_URL`)

## API key resolution

- `OWNER_EMAIL` controls API key fallback in `getUserKeys()` — if the authenticated user's email matches, server env vars are used instead of the `user_api_keys` table
- `getUserKeys()` returns `{ openaiKey, falKey, wavespeedKey, elevenlabsKey, huggingfaceKey }` — note the `Key` suffix. Using `keys.openai` instead of `keys.openaiKey` silently passes `undefined` as the API key, causing auth failures with no error message.

## Search providers

- `SEARCHAPI_KEY` and `SERP_API_KEY` are interchangeable (code checks both). Two search API providers coexist: `serpapi.com` (older LinkedIn/image endpoints) and `searchapi.io` (newer carousel/command-center/intelligence endpoints). Both use the same env key. For new features, prefer `searchapi.io`.
- Exa API (`EXA_API_KEY`) is used for neural search — resolve via `resolveExaKey(userId)` from `api/lib/newsjackScorer.js` which checks `linkedin_config.exa_api_key` first, falls back to env var.

## TTS

Both Gemini TTS and legacy ElevenLabs TTS work through the FAL proxy (`FAL_KEY` only) — `ELEVENLABS_API_KEY` is optional for direct access.

## Infrastructure service keys (read from process.env directly, NOT through getUserKeys())

- `ANTHROPIC_API_KEY` — required for the Shorts Builder production engine (Claude Opus 4.7 script generation)
- `RUNPOD_API_KEY` and `RUNPOD_ENDPOINT_ID` — required for self-hosted LoRA training. The endpoint ID is the RunPod Serverless endpoint running the `docker/lora-trainer/` image
- `FIRECRAWL_API_KEY` — used by Brand Kit URL extraction (`api/brand/extract-url.js`)

## OAuth

- LinkedIn: `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI`
- Meta: `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`
- TikTok content: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI`
- YouTube: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`
- Google Ads: `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_REDIRECT_URI` (falls back to `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` if ads-specific vars not set)
- TikTok Ads (future): `TIKTOK_ADS_CLIENT_KEY`, `TIKTOK_ADS_CLIENT_SECRET` (separate from content posting app)
