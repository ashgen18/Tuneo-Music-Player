# Tuneo

An offline-first, Spotify-style music player for your own files. Import MP3s, Tuneo reads their
ID3 tags and embedded cover art, stores everything in IndexedDB, and plays it back with no server,
no account and no network.

Deployable to Vercel as a static site.

---

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Scripts](#scripts)
- [How it works](#how-it-works)
- [Data model](#data-model)
- [PWA: install and offline testing](#pwa-install-and-offline-testing)
- [Backup, export and import](#backup-export-and-import)
- [Deploying to Vercel](#deploying-to-vercel)
- [Accessibility](#accessibility)
- [Acceptance tests](#acceptance-tests)
- [Known limitations](#known-limitations)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)
- [Notes on the stack](#notes-on-the-stack)

---

## Features

**Import** — Drag and drop or pick files. Tags are parsed in the browser with
[`music-metadata`](https://github.com/Borewit/music-metadata) (ID3v1/v2, Vorbis comments, MP4
atoms and more). Untagged files fall back to filename parsing (`Artist - Title`, `01 - Title`,
`01. Title`). Every file is fingerprinted with a SHA-256 content hash, so re-importing the same
song is skipped even if you renamed it. Progress, per-file errors and a duplicate list are
reported as it runs.

**Library** — Search across title, artist, album and genre; filter by artist or album; sort eight
ways. Multi-select with `Shift`-click for ranges, then play, queue, add to a playlist or delete in
bulk.

**Playlists** — Create, rename, delete. Add songs from a searchable picker, remove with undo, and
reorder by dragging (mouse or keyboard). Search within a playlist.

**Player** — Play/pause, previous/next, scrubbing, volume, shuffle, and repeat off/all/one. The
queue is a first-class object: enqueue, "play next", remove, drag to reorder, and clear. Shuffle
only shuffles what's _upcoming_ so the current song never jumps, and turning it off restores the
original order exactly.

**Media Session** — Lock screen, notification shade and hardware media keys show the artwork and
metadata, and drive play/pause/next/previous/seek.

**Session resume** — The queue, position, volume, shuffle and repeat are persisted. Reopening the
tab puts you back where you were (paused, since browsers block autoplay before a gesture).

**Artwork** — Embedded covers are extracted and stored. Songs without one get a deterministic
gradient and initials, derived from the album name, so the same album always looks the same
without storing anything extra.

**PWA** — Installable, with a Workbox service worker that precaches the app shell. Once installed,
the whole app — library, playlists and playback — works with no connection.

**Backup** — Export your library metadata and playlists to JSON, and restore it later.

**Theming** — Light, dark or follow-the-system, applied before first paint so there is no flash.

---

## Screenshots

> Placeholders — drop your own captures in `docs/screenshots/` and they will render here.

| Library                                  | Now playing                                      | Playlists                                    |
| ---------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| ![All songs](docs/screenshots/songs.png) | ![Now playing](docs/screenshots/now-playing.png) | ![Playlists](docs/screenshots/playlists.png) |

| Import                                 | Queue                                | Mobile                                 |
| -------------------------------------- | ------------------------------------ | -------------------------------------- |
| ![Upload](docs/screenshots/upload.png) | ![Queue](docs/screenshots/queue.png) | ![Mobile](docs/screenshots/mobile.png) |

---

## Quick start

Requires **Node 20.19+ or 22.12+** (Vite 8). Node 22.6+ is needed for `npm test`, which relies on
Node's native TypeScript stripping.

```bash
npm install
npm run dev          # http://localhost:5173
```

No `.env` file and no backend are required.

**Don't have MP3s handy?** Open **Settings → Developer tools → Seed demo library**. It adds eight
short synthesised tracks — real, playable audio with generated cover art — plus two playlists, so
you can exercise the whole UI immediately. The button only appears in dev builds, or when
`VITE_ENABLE_DEMO_SEED=true`.

---

## Scripts

| Script              | What it does                                                       |
| ------------------- | ------------------------------------------------------------------ |
| `npm run dev`       | Vite dev server with HMR                                           |
| `npm run build`     | Typecheck all three TS projects, then build to `dist/`             |
| `npm run preview`   | Serve `dist/` locally — **use this to test the service worker**    |
| `npm run typecheck` | `tsc -b --force` across app, node and worker configs               |
| `npm run lint`      | ESLint (flat config, with `typescript-eslint` and the React rules) |
| `npm run format`    | Prettier over the repo                                             |
| `npm test`          | Runs the queue self-check (see below)                              |
| `npm run check`     | Typecheck + lint + format check + `npm test` — the full gate       |
| `npm run icons`     | Regenerates PWA icons from `public/icons/icon.svg`                 |

### The self-check

The queue reducer is the one piece of non-trivial logic that isn't obvious by inspection —
shuffling around a fixed cursor, repeat modes, reordering while a track plays, pruning deleted
songs. `src/lib/queue.selfcheck.ts` asserts all of it:

```bash
npm test   # -> "queue self-check passed", or a non-zero exit
```

It is plain `node:assert` run through Node's native TypeScript stripping. No test runner, no
config, no dependencies.

`npm run icons` needs `@vite-pwa/assets-generator`, which is **not** a saved dependency — it pulls
in `sharp` and a stack of native binaries that no one should carry to run a script once. The
generated icons are committed. To regenerate:

```bash
npx @vite-pwa/assets-generator --preset minimal-2023 public/icons/icon.svg
```

---

## How it works

```mermaid
flowchart LR
    A[Audio file] -->|drag & drop| B[Upload page]
    B --> C[music-metadata<br/>parse ID3 tags]
    B --> D[SHA-256 content hash]
    D -->|already present?| E{Duplicate}
    E -->|yes| F[Skip and report]
    E -->|no| G[(IndexedDB)]
    C --> G
    G --> H[Library / Playlists]
    H --> I[Queue]
    I --> J[Blob -> object URL]
    J --> K["&lt;audio&gt; element"]
    K --> L[Media Session API]
```

Three things are worth calling out:

**Audio never touches the network.** The service worker caches the app shell so Tuneo _boots_
offline; playback works offline because the bytes are in IndexedDB and are handed to the `<audio>`
element as an object URL. The cache and the library are independent.

**Blobs live in their own store.** Listing 500 songs must not deserialise 2 GB of audio, so
`tracks` holds only metadata and points at rows in `blobs`.

**Track ids are content hashes.** That gives free de-duplication, and it lets a metadata-only
backup re-link to audio that is already in the browser.

---

## Data model

Four IndexedDB object stores, managed by Dexie (`src/db/indexedDb.ts`):

```mermaid
erDiagram
    TRACKS ||--|| BLOBS_AUDIO : "audioBlobId"
    TRACKS |o--o| BLOBS_ART : "artworkBlobId"
    PLAYLISTS }o--o{ TRACKS : "trackIds[]"

    TRACKS {
        string id PK "SHA-256 of the file"
        string title
        string artist
        string album
        number duration "seconds"
        number year
        string genre
        number trackNo
        string audioBlobId FK
        string artworkBlobId FK "optional"
        string fileName
        number fileSize
        number createdAt
        number updatedAt
    }
    BLOBS_AUDIO {
        string id PK "audio:&lt;hash&gt;"
        string type "'audio'"
        Blob blob
        string mimeType
        number size
    }
    BLOBS_ART {
        string id PK "art:&lt;hash&gt;"
        string type "'artwork'"
        Blob blob
        string mimeType
        number size
    }
    PLAYLISTS {
        string id PK "uuid"
        string name
        string_array trackIds "ordered"
        number createdAt
        number updatedAt
    }
```

A fifth store, `app`, holds a single settings row:

```
app: { id: 'settings', theme, repeat, shuffle, volume,
       lastQueue[], lastQueueIndex, lastTrackId, lastPosition, updatedAt }
```

### Indexes

```
tracks     id, title, artist, album, duration, createdAt, updatedAt
blobs      id, type
playlists  id, name, createdAt, updatedAt
app        id
```

Substring search is done in memory rather than through an index: IndexedDB has no `LIKE`, the
whole library is already loaded for the list view, and a linear scan over a few thousand rows is
faster than round-tripping to the database.

### Migrations

Schema history is a list of `version(n).stores({...})` calls in `TuneoDatabase`. To change the
schema, **append a new version block** rather than editing an old one — Dexie replays them in
order for a user arriving from any older version. There is a commented template in the file.

Two lifecycle events are handled: `versionchange` (another tab opened a newer schema — this tab
closes its connection and prompts for a reload) and `blocked` (an older tab is holding the
upgrade — the user is told to close it).

---

## PWA: install and offline testing

The service worker is **not active in `npm run dev`** by default, because a caching worker during
development is a good way to lose an hour. Test it against a production build:

```bash
npm run build
npm run preview      # http://localhost:4173
```

(To register it in dev anyway, set `VITE_ENABLE_SW_IN_DEV=true`.)

### Installing

- **Chrome / Edge (desktop)** — an install icon appears at the right of the address bar.
- **Android Chrome** — ⋮ menu → _Install app_ / _Add to Home screen_.
- **iOS Safari** — Share → _Add to Home Screen_. (Safari has no install prompt; this is the only
  way, and it is also what unlocks a larger storage quota.)

### Verifying offline

1. `npm run build && npm run preview`, then open http://localhost:4173.
2. Import a few songs (or seed the demo library with `VITE_ENABLE_DEMO_SEED=true npm run build`).
3. DevTools → **Application → Service Workers** — confirm it is _activated and running_.
4. DevTools → **Application → Cache Storage** — you should see a `workbox-precache-*` cache with
   the shell, plus `tuneo-artwork` and `tuneo-static` once they are touched.
5. Tick **Offline** in Application → Service Workers (or the Network panel throttle dropdown).
6. **Hard reload.** The app should boot, list your songs, and play them.

The offline fallback page (`public/offline.html`) is the last resort — it only appears if even the
precached shell is unavailable, e.g. someone's very first visit happens while offline.

### Updates

`registerType: 'prompt'` means a new deployment never swaps itself in mid-song. A banner appears
offering _Reload now_ or _Later_; the waiting worker only activates when the user accepts.

---

## Backup, export and import

**Settings → Backup and restore.**

_Export_ downloads `tuneo-library-YYYY-MM-DD.json` containing every track's metadata and every
playlist. **Audio and artwork bytes are not included.** A few hundred songs is several gigabytes,
which is not something a browser will hand back as one JSON string.

_Restore_ reads that file back:

- A track whose audio blob is still in this browser is **re-linked and fully restored** — possible
  because the track id is the file's content hash.
- A track whose audio is absent is reported by name so you know exactly what to re-import. Import
  those files again and their metadata will already be waiting.
- Playlists are always restored. A playlist whose id already exists locally is imported as a copy
  named `... (imported)` rather than silently overwriting yours.

The file is untrusted input, so it is validated field by field before anything reaches the
database (`parseExport` in `src/lib/backup.ts`).

**Practical workflow for moving to a new device or browser:** export the JSON, copy your original
audio files across, import the audio on the new device, then restore the JSON. Your playlists,
metadata and ordering all come back.

---

## Deploying to Vercel

No server, no environment variables, no build-time secrets.

### Via the dashboard

1. Push this repository to GitHub.
2. In Vercel, **Add New → Project** and import the repo.
3. Vercel detects Vite. Confirm the defaults:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
   - Install command: `npm install`
4. **Deploy.**

### Via the CLI

```bash
npm i -g vercel
vercel          # preview deployment
vercel --prod   # production
```

`vercel.json` handles the parts that matter for a PWA:

- **SPA rewrites** send every non-asset path to `/index.html`, so deep links like
  `/playlists/<id>` work on a hard refresh. The regex deliberately excludes `/assets/`, `/icons/`,
  `sw.js`, `registerSW.js`, `workbox-*` and the manifest — rewriting those would break the worker.
- **`sw.js` is served `must-revalidate`** so updates are picked up instead of being cached.
- **Hashed assets** get a one-year immutable cache.

A service worker needs HTTPS, which Vercel provides on every deployment.

---

## Accessibility

- Every interactive element is reachable and operable by keyboard, with one consistent
  `:focus-visible` ring defined in `src/styles/tailwind.css`.
- A **skip link** jumps straight to the main content.
- Icon-only buttons all carry an `aria-label`; the `IconButton` component _requires_ one.
- Player controls announce their state, not just their name — the repeat button reads
  "Repeat all — click to repeat one" rather than "repeat".
- The seek bar and volume slider are real `<input type="range">` elements with `aria-valuetext`
  in spoken form ("2 minutes 14 seconds of 3 minutes 5 seconds").
- **Drag and drop works without a pointer.** Focus a grip handle, press `Space` to pick up, arrow
  keys to move, `Space` to drop, `Escape` to cancel — with live-region announcements at each step.
- The queue toggle exposes `aria-expanded` / `aria-controls`, and the collapsed panel is `inert`
  so it is out of the tab order and the accessibility tree.
- Search results and queue length are announced politely as they change.
- Dialogs use the native `<dialog>` element, which brings a real focus trap, an inert background
  and `Escape` to dismiss.
- `prefers-reduced-motion: reduce` disables animations and transitions globally.
- Colours use OKLCH and meet WCAG AA contrast in both themes.

---

## Acceptance tests

A manual pass covering the main flows. Start from a clean profile
(DevTools → Application → Storage → _Clear site data_).

### 1. Import → library → artwork

1. `npm run dev`, open http://localhost:5173 — you land on **All songs** with an empty state.
2. Go to **Upload**, drag in several MP3s (include at least one with embedded cover art and one
   without).
3. ✅ A progress bar names each file as it is parsed.
4. ✅ The summary reports how many were added; failures and duplicates are listed separately.
5. Go to **All songs**.
6. ✅ Every song shows a title, artist, album and duration.
7. ✅ Songs with embedded art show it; the rest show a coloured gradient with initials — and the
   _same album_ always gets the _same_ colour.
8. Drag the **same files in again**.
9. ✅ All are reported as duplicates and nothing is added twice.

### 2. Queue and playback

10. Click a song's artwork to play it.
11. ✅ The player bar shows the track, the pause icon appears, the seek bar advances.
12. Hover another row, click **Play next** — ✅ a toast confirms it.
13. Open the queue (list icon, bottom-right). ✅ The panel shows _Now playing_ and _Next up_, and
    the track you queued is first in _Next up_.
14. Drag a queued track to a different position. ✅ It moves, and the current song keeps playing.
15. Click the queue toggle again. ✅ It collapses; the toggle's pressed state and the badge count
    reflect it.
16. Let a track play to the end. ✅ The next one starts automatically.
17. Press **Next**, then **Previous** within 3 seconds. ✅ Previous restarts the current track
    rather than going back (press it again at the start to actually go back).
18. Toggle **Shuffle** on. ✅ The current song does not change; _Next up_ is reordered. Toggle it
    off — ✅ the original order returns and the same song is still playing.

### 3. Playlists

19. **Playlists → New playlist**, name it, **Create**.
20. **Add songs**, tick several, confirm. ✅ They appear in the order you saw them in the picker.
21. Drag a song by its grip handle to a new position. ✅ The order changes.
22. **Reload the page** and reopen the playlist. ✅ The new order persisted.
23. Repeat step 21 with the keyboard: `Tab` to a grip handle, `Space`, `↓`, `Space`. ✅ Same result.
24. Remove a song. ✅ A toast offers **Undo**, and undo restores it to its original position.

### 4. Offline

25. `npm run build && npm run preview`, open http://localhost:4173 and import a couple of songs.
26. DevTools → Application → Service Workers → tick **Offline**.
27. Hard reload.
28. ✅ The app loads, the library lists your songs, artwork renders, and playback works.
29. ✅ Uploading while offline still works — nothing was ever going to a server anyway.

### 5. Backup round trip

30. **Settings → Export library**. ✅ A JSON file downloads.
31. **Settings → Delete everything**, confirm. ✅ The library is empty.
32. **Restore from backup**, pick the file. ✅ It reports that no audio could be linked (you
    deleted the blobs) but the playlists come back.
33. Re-import the same audio files, then restore the backup again. ✅ Tracks re-link, and the
    playlists point at real songs.

---

## Known limitations

**Storage quota.** Browsers cap per-origin storage, typically at a percentage of free disk. Chrome
is generous (often tens of GB); Firefox allows up to 10 GB per group; **iOS Safari is the strict
one — roughly 1 GB, and it can evict data from sites that haven't been visited in a few weeks.**
Settings → _Request persistent storage_ asks the browser to exempt Tuneo from eviction; Chrome
usually grants it for installed apps, Safari usually declines. `QuotaExceededError` is caught and
surfaced with an actionable message rather than a stack trace.

**Clearing site data deletes your library.** There is no server copy. This is the trade-off for
not having an account. Export a backup and keep your original files.

**iOS Safari specifics.** No install prompt (use Share → Add to Home Screen). Audio cannot start
without a user gesture, so a resumed session always begins paused. Volume is fixed to the hardware
control and the in-app volume slider is ignored. Background playback in a _browser tab_ stops when
the tab is backgrounded — install to the home screen for reliable lock-screen playback.

**Firefox** does not implement the Media Session API's `setPositionState`, so the lock-screen
scrubber won't track position. Playback and the other actions work.

**Large files are hashed in one buffer.** A 100 MB file briefly costs ~100 MB of memory while its
SHA-256 is computed. Fine for music; it would need an incremental digest for anything larger. This
is marked in the source with a `ponytail:` comment.

**Imports are sequential** on purpose. Parsing a whole folder in parallel is a reliable way to get
the tab killed for memory. A few hundred files takes a minute or two.

**No audio transcoding.** Tuneo plays what the browser can decode. MP3, M4A/AAC and WAV are safe
everywhere; FLAC and Opus work in Chrome and Firefox but not in older Safari.

**No cross-device sync.** Every browser profile has its own library.

**Progress re-renders the provider at 10 Hz** while playing. List rows are memoised so this is
fine into the hundreds of tracks; a library in the thousands would want `currentTime` moved to its
own context. Also marked with a `ponytail:` comment.

---

## Troubleshooting

**Songs vanished.** Site data was cleared, or the browser evicted the origin under storage
pressure. Nothing can recover it locally — re-import your files, then restore your JSON backup to
get playlists and metadata back. Use _Request persistent storage_ to reduce the risk.

**"This file could not be decoded."** The browser cannot play that codec. Convert to MP3 or M4A.

**"Out of browser storage."** Delete some songs, free up disk space, or use a browser with a
larger quota. The Upload and Settings pages both show your current usage against the quota.

**Import is slow.** Expected: each file is fully hashed and its tags parsed, one at a time. Large
FLACs are the slowest.

**Service worker won't update.** Hard reload, or DevTools → Application → Service Workers →
_Unregister_, then reload. In development, disable it entirely (it is off by default).

**A stale version keeps loading after deploying.** Confirm `sw.js` is being served with
`Cache-Control: must-revalidate` — `vercel.json` sets this, but a CDN or proxy in front of Vercel
may override it.

**Deep links 404 on Vercel.** The rewrite in `vercel.json` isn't being applied. Check the file is
at the repository root and that the project's root directory is set correctly in Vercel.

**Drag and drop does nothing on touch.** Press and hold the grip handle for a moment before
moving — a short delay distinguishes a drag from a scroll.

---

## Project structure

```
.
├── index.html                  Shell + pre-paint theme script
├── vite.config.ts              React, Tailwind v4, vite-plugin-pwa (injectManifest)
├── vercel.json                 SPA rewrites + service-worker cache headers
├── eslint.config.js            Flat config (ESLint 10 removed .eslintrc)
├── .prettierrc
├── tsconfig.json               Project references ->
│   ├── tsconfig.app.json       Browser code (strict, DOM libs)
│   ├── tsconfig.node.json      Vite config + the Node self-check
│   └── tsconfig.worker.json    src/sw.ts (WebWorker libs)
├── public/
│   ├── manifest.webmanifest    Name, icons, shortcuts, standalone display
│   ├── offline.html            Last-resort fallback page
│   └── icons/                  icon.svg + generated PNGs and favicon
└── src/
    ├── main.tsx                Root render, router, provider, SW registration
    ├── App.tsx                 Shell layout, navigation, routes
    ├── pwa.ts                  Service worker registration and update prompt
    ├── sw.ts                   Workbox worker: precache, navigation fallback, caches
    ├── types.ts                Track, Playlist, BlobDoc, AppSettings, Queue
    ├── db/
    │   └── indexedDb.ts        Dexie schema, migrations, CRUD, quota handling
    ├── lib/
    │   ├── queue.ts            Pure queue reducer (shuffle, repeat, reorder)
    │   ├── queue.selfcheck.ts  Runnable assertions for the above
    │   ├── id3.ts              Tag parsing, filename fallback, content hashing
    │   ├── audio.ts            Time formatting, object-URL cache, placeholder art
    │   ├── backup.ts           Export/import with validation and re-linking
    │   └── demoSeed.ts         Synthesised demo library (dev flag)
    ├── hooks/
    │   ├── usePlayer.ts        Player context + hook
    │   ├── PlayerProvider.tsx  The playback engine
    │   ├── useIndexedDb.ts     Live queries, blob URLs, filtering and sorting
    │   └── useTheme.ts         Theme resolution and application
    ├── components/             PlayerBar, QueueDrawer, QueueList, SongList,
    │                           Artwork, SeekBar, SortableList, UploadDropzone,
    │                           TopBar, SearchBar, PlaylistCard, Modal,
    │                           AddToPlaylistDialog, EmptyState, Button,
    │                           UpdateBanner
    ├── pages/                  Upload, Songs, Playlists, PlaylistDetail,
    │                           NowPlaying, Settings
    └── styles/
        └── tailwind.css        Theme variables, base layer, component styles
```

---

## Notes on the stack

A few places where this deviates from a naive reading of the brief, and why:

**Tailwind v4, so there is no `tailwind.config.ts`.** v4 is CSS-first: the theme lives in
`@theme` inside `src/styles/tailwind.css`. A JS config file is legacy in v4 and adding one would
be strictly more moving parts.

**`eslint.config.js`, not `.eslintrc.cjs`.** ESLint 10 removed eslintrc support entirely. Flat
config is the only format that runs.

**`music-metadata`, not `music-metadata-browser`.** The separate browser package is deprecated;
v11 of the main package ships a browser entry point with `parseBlob`, which is what a bundler
resolves.

**Workbox via `vite-plugin-pwa` in `injectManifest` mode.** The worker in `src/sw.ts` is
hand-written — the plugin only injects the list of build assets to precache. That keeps control of
the navigation fallback and cache strategies while not hand-rolling precache invalidation.

**`@vite-pwa/assets-generator` is not a saved dependency.** It exists to run once; carrying
`sharp` and its native binaries in `devDependencies` for that is not worth the install time or the
audit noise. Icons are committed, and `npx` regenerates them.

**No component library.** shadcn/ui was an option in the brief, but this UI needs a handful of
primitives, and native `<dialog>` already provides the focus trapping that a dialog dependency is
usually pulled in for. Everything here is a small local component.

**The audio element is rendered, not constructed.** `new Audio()` held in a ref reads as mutable
state to React's newer lint rules, and they have a point: an `<audio>` node in the tree with a ref
touched only from effects and handlers is both idiomatic and easier to reason about.
