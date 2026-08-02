/**
 * Audio and artwork helpers: time formatting, object-URL lifecycle, and the
 * deterministic placeholder art used when an MP3 carries no cover image.
 */

// --- formatting -----------------------------------------------------------

/** `185` -> `"3:05"`, `3725` -> `"1:02:05"`. Guards NaN/Infinity from `<audio>`. */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n: number) => n.toString().padStart(2, '0')
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
}

/** Spoken form for screen readers: "3 minutes 5 seconds". */
export function formatTimeSpoken(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 seconds'
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  const parts: string[] = []
  if (mins) parts.push(`${mins} minute${mins === 1 ? '' : 's'}`)
  if (secs || !mins) parts.push(`${secs} second${secs === 1 ? '' : 's'}`)
  return parts.join(' ')
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

// --- object URL cache -----------------------------------------------------

interface CacheEntry {
  url: string
  refs: number
  lastUsed: number
}

const urlCache = new Map<string, CacheEntry>()

/**
 * Artwork thumbnails are created and dropped constantly while scrolling, so
 * unreferenced URLs are kept around briefly (cheap re-scroll) but capped.
 */
const IDLE_URL_LIMIT = 120

/**
 * Borrow an object URL for a blob. Every `acquireObjectUrl` must be paired with
 * a `releaseObjectUrl` (component cleanup), otherwise the blob stays pinned in
 * memory for the life of the document.
 */
export function acquireObjectUrl(key: string, blob: Blob): string {
  const existing = urlCache.get(key)
  if (existing) {
    existing.refs += 1
    existing.lastUsed = Date.now()
    return existing.url
  }
  const url = URL.createObjectURL(blob)
  urlCache.set(key, { url, refs: 1, lastUsed: Date.now() })
  return url
}

export function releaseObjectUrl(key: string): void {
  const entry = urlCache.get(key)
  if (!entry) return
  entry.refs = Math.max(0, entry.refs - 1)
  entry.lastUsed = Date.now()
  if (entry.refs === 0) evictIdleUrls()
}

/** Revoke the least-recently-used unreferenced URLs once past the cap. */
function evictIdleUrls(): void {
  const idle = [...urlCache.entries()].filter(([, e]) => e.refs === 0)
  if (idle.length <= IDLE_URL_LIMIT) return
  idle
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed)
    .slice(0, idle.length - IDLE_URL_LIMIT)
    .forEach(([key, entry]) => {
      URL.revokeObjectURL(entry.url)
      urlCache.delete(key)
    })
}

/** Force-revoke one URL, e.g. when its track is deleted. */
export function revokeObjectUrl(key: string): void {
  const entry = urlCache.get(key)
  if (!entry) return
  URL.revokeObjectURL(entry.url)
  urlCache.delete(key)
}

export function revokeAllObjectUrls(): void {
  urlCache.forEach((entry) => URL.revokeObjectURL(entry.url))
  urlCache.clear()
}

// --- placeholder artwork --------------------------------------------------

/** FNV-1a: small, stable across reloads, good enough to pick a hue. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * A stable two-tone gradient derived from the track identity, so the same album
 * always gets the same colours without storing anything.
 */
export function placeholderGradient(seed: string): string {
  const hash = hashString(seed)
  const hue = hash % 360
  const hue2 = (hue + 40 + (hash % 40)) % 360
  return `linear-gradient(135deg, oklch(0.62 0.17 ${hue}) 0%, oklch(0.45 0.15 ${hue2}) 100%)`
}

/** Up to two initials from the album/title, falling back to a music glyph. */
export function initialsFor(primary: string, secondary = ''): string {
  const source = (primary || secondary).trim()
  if (!source) return '♪'
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length === 0) return '♪'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return (words[0]![0]! + words[1]![0]!).toUpperCase()
}

// --- duration probing -----------------------------------------------------

/**
 * Last-resort duration read for files whose headers music-metadata cannot
 * measure (VBR without an Xing header, truncated files). Resolves to `0` rather
 * than rejecting, because a missing duration must not fail an import.
 */
export function readDurationFromBlob(blob: Blob, timeoutMs = 8000): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const audio = new Audio()
    let settled = false

    const finish = (value: number) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(value) && value > 0 ? value : 0)
    }

    const timer = setTimeout(() => finish(0), timeoutMs)
    audio.addEventListener('loadedmetadata', () => finish(audio.duration), { once: true })
    audio.addEventListener('error', () => finish(0), { once: true })
    audio.preload = 'metadata'
    audio.src = url
  })
}
