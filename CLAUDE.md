# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Untangle is a mobile-first PWA (hackathon demo) for college students with ADHD in the Philippines: the user rambles out loud (often Taglish), the audio is transcribed, and Claude turns it into short notes, auto-filed into subject folders, with extracted deadlines/events, a calendar, "ask your notes", and start-by nudges. All user data lives in the browser's `localStorage`.

## Layout and running

- No build step, no package.json, no framework, no tests. The front end is plain static files: `index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.json`, `icon.svg`. Serve the folder with any static server (the author uses VS Code Live Server on `localhost`/`127.0.0.1`) and it is deployed to GitHub Pages.
- `worker/` is a separate Cloudflare Worker (`untangle-api`) that proxies AI calls so API keys never reach the browser:
  - Run locally: `cd worker && npx wrangler dev` (secrets for local dev go in `worker/.dev.vars`, git-ignored)
  - Deploy: `cd worker && npx wrangler deploy`
  - Secrets: `npx wrangler secret put OPENAI_KEY` / `npx wrangler secret put CLAUDE_KEY`
  - `ALLOWED_ORIGINS` in `worker/wrangler.toml` must list the GitHub Pages origin; localhost is always allowed.
- Formatting: Prettier per `.prettierrc` (4-space indent, single quotes, 100 cols, `arrowParens: avoid`). `worker/index.js` is not currently Prettier-formatted.

## Architecture (app.js)

Everything is in one global-scope script (no modules); inline `onclick="..."` handlers in rendered HTML call these globals directly, so functions referenced from templates must stay top-level.

- **State/storage**: a single `db` object (`{ v: 5, settings, subjects, notes, todos, packs, wins }`) persisted under `localStorage['untangle.v1']` via `save()`. Startup code migrates/cleans older versions (wipes anything not v2–v5, strips old in-browser API keys). If you change the shape, bump `v` and extend that migration block. `S()` returns settings.
- **Data model**: notes own their `deadlines` (`due`, `time`, `startBy`, `quote`, `done`) and `events` (`date`, `time`, `location`, `added`). There is no separate calendar store — `allDeadlines()`, `allEvents()` (only `added` events) and `agenda()` derive the calendar from notes. Dates are local `YYYY-MM-DD` strings (use `iso`/`parseISO`, not `toISOString`, to avoid timezone shifts); times are 24h `HH:MM`. `wins` maps each finished task's id to when it was finished; achievements count these, so they survive deleting the to-do or note.
- **Router/rendering**: `screens[name](params)` returns an HTML string; `go(screen, params)` / `back()` / `tabGo()` manage a manual history stack and `render()` replaces `#app.innerHTML`, then runs `afterRender[screen]` if defined. Always pass user/AI text through `esc()` when interpolating. Icons are `<symbol>`s in the sprite in `index.html`, used via `ic(id)`.
- **AI pipeline**: `startRecording` → `MediaRecorder` (with optional Web Speech live captions) → `stopRecording` → `transcribe()` (POST `${API_URL}/transcribe`, falls back to `gpt-4o-transcribe`) → `organizeAndSave()` sends the transcript + today's date + existing folder names to `claude()` with `ORGANIZE_SYSTEM` → `parseJSON()` extracts the first balanced `{...}` from the reply → `saveNote()` matches/creates the subject folder. `answerQuestion()` uses `ASK_SYSTEM` over the notes, with `localAnswer()` as an offline keyword fallback. The prompts define the JSON contract `saveNote` relies on — change both together.
- **Demo mode** (`settings.demoMode`) and the seeded/`SAMPLE` data let the app run without mic or AI server. The "Simulate 2 months of use" toggle (`toggleSim`) stores fake data under a separate key, `untangle.sim`; while that key exists the app reads and writes it instead of `untangle.v1`. `AI()` reports whether `API_URL` is configured.
- `API_URL` (top of the storage section) points at the deployed worker. The worker caps `max_tokens` at 4000, strips `stream`, and adds the Anthropic/OpenAI auth headers.

## Gotchas

- `sw.js` caches app files under a versioned name (`untangle-v3`) with network-first fetch; bump the cache name when changing which files are precached. It only registers on `https:`.
- `keys.js` is a git-ignored leftover from when keys lived in the browser; it is no longer loaded by `index.html`. Never commit it or reintroduce client-side keys.
- The Claude model id is a user-editable setting (`settings.claudeModel`, default in `defaultSettings`), stored per browser — changing the default doesn't affect existing users' saved settings.
