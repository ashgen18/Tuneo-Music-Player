/**
 * IndexedDB access layer (Dexie).
 *
 * IndexedDB is the single source of truth for the whole app: the service worker
 * caches the shell, but audio never leaves this database. Blobs live in their
 * own store so that listing the library does not deserialise megabytes of audio.
 */

import Dexie, { type Table } from 'dexie'
import type { AppSettings, BlobDoc, BlobKind, Playlist, Track } from '../types'

export const DB_NAME = 'tuneo'

/**
 * Schema history. To evolve the schema, append a new `version(n).stores({...})`
 * block below rather than editing an existing one — Dexie replays them in order
 * for users coming from any older version. Only list *indexed* properties here;
 * other fields are stored regardless.
 */
export class TuneoDatabase extends Dexie {
  tracks!: Table<Track, string>
  blobs!: Table<BlobDoc, string>
  playlists!: Table<Playlist, string>
  app!: Table<AppSettings, string>

  constructor() {
    super(DB_NAME)

    this.version(1).stores({
      tracks: 'id, title, artist, album, duration, createdAt, updatedAt',
      blobs: 'id, type',
      playlists: 'id, name, createdAt, updatedAt',
      app: 'id',
    })

    // Example of a future migration; keep as the template for schema changes.
    // this.version(2)
    //   .stores({ tracks: 'id, title, artist, album, duration, genre, createdAt, updatedAt' })
    //   .upgrade((tx) => tx.table('tracks').toCollection().modify((t) => { t.genre ??= 'Unknown' }))
  }
}

export const db = new TuneoDatabase()

/**
 * If another tab opens a newer schema, close this connection instead of
 * blocking it. The UI listens for `tuneo:db-outdated` and asks for a reload.
 */
db.on('versionchange', () => {
  db.close()
  window.dispatchEvent(new CustomEvent('tuneo:db-outdated'))
})

db.on('blocked', () => {
  window.dispatchEvent(new CustomEvent('tuneo:db-blocked'))
})

// --- error handling -------------------------------------------------------

export class StorageQuotaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StorageQuotaError'
  }
}

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  )
}

/** Turn Dexie/DOM failures into messages a listener can act on. */
export function toUserMessage(error: unknown): string {
  if (isQuotaError(error) || error instanceof StorageQuotaError) {
    return 'Out of browser storage. Delete some songs or free up disk space, then try again.'
  }
  if (error instanceof Dexie.DexieError) {
    switch (error.name) {
      case 'VersionError':
        return 'This library was created by a newer version of Tuneo. Reload the page to upgrade.'
      case 'DatabaseClosedError':
        return 'The database connection closed. Reload the page to continue.'
      case 'InvalidStateError':
        return 'Storage is unavailable. Private browsing windows often block IndexedDB.'
      default:
        return error.message
    }
  }
  return error instanceof Error ? error.message : 'Something went wrong.'
}

async function guardQuota<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (isQuotaError(error)) throw new StorageQuotaError(toUserMessage(error))
    throw error
  }
}

/**
 * Ask the browser to make storage persistent so eviction under pressure is less
 * likely. Best-effort: Safari and Firefox may decline or prompt.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function estimateStorage(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null
  const { usage = 0, quota = 0 } = await navigator.storage.estimate()
  return { usage, quota }
}

// --- settings -------------------------------------------------------------

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'settings',
  theme: 'system',
  repeat: 'off',
  shuffle: false,
  volume: 1,
  lastQueue: [],
  lastQueueIndex: -1,
  lastTrackId: null,
  lastPosition: 0,
  updatedAt: 0,
}

export async function getSettings(): Promise<AppSettings> {
  return (await db.app.get('settings')) ?? DEFAULT_SETTINGS
}

export async function patchSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<void> {
  await guardQuota(async () => {
    const current = await getSettings()
    await db.app.put({ ...current, ...patch, id: 'settings', updatedAt: Date.now() })
  })
}

// --- blobs ----------------------------------------------------------------

export function audioBlobId(trackId: string): string {
  return `audio:${trackId}`
}

export function artworkBlobId(trackId: string): string {
  return `art:${trackId}`
}

export function playlistArtworkBlobId(playlistId: string): string {
  return `art:playlist:${playlistId}`
}

export async function putBlob(id: string, type: BlobKind, blob: Blob): Promise<string> {
  await guardQuota(() =>
    db.blobs.put({
      id,
      type,
      blob,
      mimeType: blob.type || 'application/octet-stream',
      size: blob.size,
      createdAt: Date.now(),
    }),
  )
  return id
}

export async function getBlob(id: string): Promise<Blob | undefined> {
  const doc = await db.blobs.get(id)
  if (!doc) return undefined
  // A blob whose backing file vanished (disk cleanup, corrupted profile) reads
  // as size 0; treat it as missing so callers fall back to a placeholder.
  return doc.blob instanceof Blob && doc.blob.size > 0 ? doc.blob : undefined
}

export async function hasBlob(id: string): Promise<boolean> {
  return (await db.blobs.where('id').equals(id).count()) > 0
}

// --- tracks ---------------------------------------------------------------

export async function getTrack(id: string): Promise<Track | undefined> {
  return db.tracks.get(id)
}

export async function getTracksByIds(ids: string[]): Promise<Track[]> {
  if (ids.length === 0) return []
  const found = await db.tracks.bulkGet(ids)
  return found.filter((t): t is Track => Boolean(t))
}

export async function trackExists(id: string): Promise<boolean> {
  return (await db.tracks.where('id').equals(id).count()) > 0
}

export interface NewTrackInput {
  track: Omit<Track, 'createdAt' | 'updatedAt' | 'audioBlobId' | 'artworkBlobId'>
  /** Required unless `track.previewUrl` is set. */
  audio?: Blob
  artwork?: Blob
}

/**
 * Write a track and its blobs atomically, so a mid-import failure can never
 * leave a track row pointing at audio that was never stored.
 */
export async function addTrack({ track, audio, artwork }: NewTrackInput): Promise<Track> {
  if (!audio && !track.previewUrl) {
    throw new Error('Track needs local audio or a previewUrl.')
  }

  const now = Date.now()
  const record: Track = {
    ...track,
    audioBlobId: audio ? audioBlobId(track.id) : undefined,
    artworkBlobId: artwork ? artworkBlobId(track.id) : undefined,
    createdAt: now,
    updatedAt: now,
  }

  await guardQuota(() =>
    db.transaction('rw', db.tracks, db.blobs, async () => {
      if (audio && record.audioBlobId) {
        await db.blobs.put({
          id: record.audioBlobId,
          type: 'audio',
          blob: audio,
          mimeType: audio.type || 'audio/mpeg',
          size: audio.size,
          createdAt: now,
        })
      }
      if (artwork && record.artworkBlobId) {
        await db.blobs.put({
          id: record.artworkBlobId,
          type: 'artwork',
          blob: artwork,
          mimeType: artwork.type || 'image/jpeg',
          size: artwork.size,
          createdAt: now,
        })
      }
      await db.tracks.put(record)
    }),
  )

  return record
}

export async function updateTrack(
  id: string,
  patch: Partial<Omit<Track, 'id' | 'createdAt'>>,
): Promise<void> {
  await guardQuota(() => db.tracks.update(id, { ...patch, updatedAt: Date.now() }))
}

/** Delete a track plus its blobs, and unlink it from every playlist. */
export async function deleteTrack(id: string): Promise<void> {
  await db.transaction('rw', db.tracks, db.blobs, db.playlists, async () => {
    await db.blobs.bulkDelete([audioBlobId(id), artworkBlobId(id)])
    await db.tracks.delete(id)
    const affected = await db.playlists.filter((p) => p.trackIds.includes(id)).toArray()
    await Promise.all(
      affected.map((p) =>
        db.playlists.update(p.id, {
          trackIds: p.trackIds.filter((t) => t !== id),
          updatedAt: Date.now(),
        }),
      ),
    )
  })
}

export async function deleteTracks(ids: string[]): Promise<void> {
  for (const id of ids) await deleteTrack(id)
}

// --- playlists ------------------------------------------------------------

function newId(): string {
  return crypto.randomUUID()
}

export async function createPlaylist(name: string, trackIds: string[] = []): Promise<Playlist> {
  const now = Date.now()
  const playlist: Playlist = {
    id: newId(),
    name: name.trim() || 'Untitled playlist',
    trackIds,
    createdAt: now,
    updatedAt: now,
  }
  await guardQuota(() => db.playlists.put(playlist))
  return playlist
}

export async function renamePlaylist(id: string, name: string): Promise<void> {
  await guardQuota(() =>
    db.playlists.update(id, { name: name.trim() || 'Untitled playlist', updatedAt: Date.now() }),
  )
}

/** Store (or replace) a custom cover image for a playlist. */
export async function setPlaylistArtwork(id: string, image: Blob): Promise<void> {
  const artId = playlistArtworkBlobId(id)
  await guardQuota(() =>
    db.transaction('rw', db.playlists, db.blobs, async () => {
      const playlist = await db.playlists.get(id)
      if (!playlist) throw new Error('Playlist not found.')
      await db.blobs.put({
        id: artId,
        type: 'artwork',
        blob: image,
        mimeType: image.type || 'image/jpeg',
        size: image.size,
        createdAt: Date.now(),
      })
      await db.playlists.update(id, { artworkBlobId: artId, updatedAt: Date.now() })
    }),
  )
}

/** Remove a custom playlist cover and free its blob. */
export async function clearPlaylistArtwork(id: string): Promise<void> {
  await db.transaction('rw', db.playlists, db.blobs, async () => {
    const playlist = await db.playlists.get(id)
    if (!playlist) return
    const artId = playlist.artworkBlobId ?? playlistArtworkBlobId(id)
    await db.blobs.delete(artId)
    // Dexie `update` ignores `undefined`, so rewrite the row without the field.
    const { artworkBlobId: _removed, ...rest } = playlist
    await db.playlists.put({ ...rest, updatedAt: Date.now() })
  })
}

export async function deletePlaylist(id: string): Promise<void> {
  await db.transaction('rw', db.playlists, db.blobs, async () => {
    const playlist = await db.playlists.get(id)
    if (playlist?.artworkBlobId) await db.blobs.delete(playlist.artworkBlobId)
    await db.blobs.delete(playlistArtworkBlobId(id))
    await db.playlists.delete(id)
  })
}

/** Append tracks, skipping ones already in the playlist. Returns how many stuck. */
export async function addTracksToPlaylist(id: string, trackIds: string[]): Promise<number> {
  return guardQuota(() =>
    db.transaction('rw', db.playlists, async () => {
      const playlist = await db.playlists.get(id)
      if (!playlist) return 0
      const existing = new Set(playlist.trackIds)
      const additions = trackIds.filter((t) => !existing.has(t))
      if (additions.length === 0) return 0
      await db.playlists.update(id, {
        trackIds: playlist.trackIds.concat(additions),
        updatedAt: Date.now(),
      })
      return additions.length
    }),
  )
}

export async function removeTrackFromPlaylist(id: string, trackId: string): Promise<void> {
  await db.transaction('rw', db.playlists, async () => {
    const playlist = await db.playlists.get(id)
    if (!playlist) return
    await db.playlists.update(id, {
      trackIds: playlist.trackIds.filter((t) => t !== trackId),
      updatedAt: Date.now(),
    })
  })
}

export async function setPlaylistTrackIds(id: string, trackIds: string[]): Promise<void> {
  await guardQuota(() => db.playlists.update(id, { trackIds, updatedAt: Date.now() }))
}

/** Wipe everything. Used by the danger-zone button in Settings. */
export async function clearLibrary(): Promise<void> {
  await db.transaction('rw', db.tracks, db.blobs, db.playlists, db.app, async () => {
    await Promise.all([db.tracks.clear(), db.blobs.clear(), db.playlists.clear()])
    await db.app.put({ ...DEFAULT_SETTINGS, updatedAt: Date.now() })
  })
}
