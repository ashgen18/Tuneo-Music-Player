# AGENTS.md

## Cursor Cloud specific instructions

Tuneo is a **client-side-only** React 19 + TypeScript + Vite 8 PWA music player. There is no
backend, database service, or secret/env-var to configure — everything runs in the browser and
persists to IndexedDB. The repo's `README.md` covers scripts, data model, and manual acceptance
tests; this section only records the non-obvious cloud gotchas.

### Node version (important)

The base VM's default `node` (`/exec-daemon/node`) is v22.14.0, which is **too old** for this repo:
`react-router@8.3.0` requires Node >=22.22.0, and `npm test` relies on Node's unflagged TypeScript
stripping (Node >=22.18). Node 24 is installed via `nvm` and symlinked into `/usr/local/cargo/bin`
(`node`/`npm`/`npx`), which is ahead of `/exec-daemon` on `PATH`, so a plain `node`/`npm` already
resolves to v24 in fresh shells — no `nvm use` needed. If that ever regresses, run
`nvm use 24` or re-create the symlinks.

### Running / testing

- `npm run dev` — Vite dev server on http://localhost:5173 (HMR). The service worker is **off** in
  dev by default (set `VITE_ENABLE_SW_IN_DEV=true` to enable).
- `npm run preview` — serves the production build on http://localhost:4173; **this is the only way
  to test the service worker / offline behaviour** (see README "PWA" section).
- `npm run check` — the full gate: typecheck + lint + `prettier --check` + `npm test`.
- `npm test` — a dependency-free `node:assert` self-check of the queue reducer
  (`src/lib/queue.selfcheck.ts`), run through Node's native TS stripping (hence the Node 24 need).

### Exercising the app without MP3s

The app starts with an empty library. To get playable audio for a demo/test, open
**Settings → Developer tools → Seed demo library** (only visible in dev builds, or when
`VITE_ENABLE_DEMO_SEED=true`). It adds 8 synthesized tracks and 2 playlists, enough to test
import/library/queue/playback flows end to end.
