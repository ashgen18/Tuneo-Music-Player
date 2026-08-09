/**
 * Shared domain models. Everything the app persists is described here.
 *
 * Ids are deterministic where possible: a track's id is the SHA-256 content
 * hash of its audio file, and its blob ids derive from that hash. That makes
 * de-duplication free and lets a metadata-only export re-link to blobs that are
 * already in the browser (see `lib/backup.ts`).
 */

export type BlobKind = 'audio' | 'artwork'

/** A binary payload kept out of the `tracks` store so list queries stay cheap. */
export interface BlobDoc {
  id: string
  type: BlobKind
  blob: Blob
  mimeType: string
  size: number
  createdAt: number
}

export interface Track {
  /** SHA-256 content hash of the audio file (hex, truncated to 32 chars). */
  id: string
  title: string
  artist: string
  album: string
  /** Seconds. `0` when the duration could not be determined. */
  duration: number
  year?: number
  genre?: string
  trackNo?: number
  /**
   * Local audio blob id. Optional when `previewUrl` is set (remote 30s clip).
   * At least one of `audioBlobId` / `previewUrl` must be present for playback.
   */
  audioBlobId?: string
  artworkBlobId?: string
  /**
   * Remote preview clip (typically ~30s from iTunes). Needs network; not
   * cached in IndexedDB. Preferred over `audioBlobId` when both exist.
   */
  previewUrl?: string
  fileName: string
  fileSize: number
  createdAt: number
  updatedAt: number
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  /** Optional custom cover; when set, cards prefer this over the track mosaic. */
  artworkBlobId?: string
  createdAt: number
  updatedAt: number
}

export type RepeatMode = 'off' | 'all' | 'one'
export type ThemePreference = 'light' | 'dark' | 'system'

/** Singleton row in the `app` store. */
export interface AppSettings {
  id: 'settings'
  theme: ThemePreference
  repeat: RepeatMode
  shuffle: boolean
  volume: number
  /** Persisted queue so a reload resumes where the listener left off. */
  lastQueue: string[]
  lastQueueIndex: number
  lastTrackId: string | null
  lastPosition: number
  updatedAt: number
}

/**
 * Play order plus a cursor. `origin` holds the pre-shuffle order so toggling
 * shuffle off is lossless rather than a re-sort.
 */
export interface Queue {
  ids: string[]
  /** `-1` when the queue is empty. */
  index: number
  shuffle: boolean
  origin: string[] | null
}

export type SortKey = 'title' | 'artist' | 'album' | 'duration' | 'createdAt'
export type SortDirection = 'asc' | 'desc'

export interface LibraryExport {
  format: 'tuneo-library'
  version: 1
  exportedAt: string
  /** Audio/artwork bytes are never inlined; blobs are re-linked by id. */
  tracks: Track[]
  playlists: Playlist[]
}

/** Outcome of importing one file, surfaced in the Upload page's report. */
export interface ImportResult {
  fileName: string
  status: 'added' | 'duplicate' | 'error'
  trackId?: string
  message?: string
}
