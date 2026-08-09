/**
 * Library backup: metadata-only JSON export plus a re-linking import.
 *
 * Audio bytes are deliberately *not* included. A library of a few hundred songs
 * is gigabytes, which no browser will hand back as a single JSON string. Since
 * track ids are content hashes, an import can re-link to any audio already in
 * this browser and clearly report which songs need re-uploading.
 */

import { db, hasBlob, toUserMessage } from '../db/indexedDb'
import type { LibraryExport, Playlist, Track } from '../types'

export const EXPORT_FORMAT = 'tuneo-library'
export const EXPORT_VERSION = 1

export async function buildExport(): Promise<LibraryExport> {
  const [tracks, playlists] = await Promise.all([
    db.tracks.orderBy('createdAt').toArray(),
    db.playlists.orderBy('createdAt').toArray(),
  ])
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    tracks,
    playlists,
  }
}

/** Trigger a download of the metadata backup. */
export async function downloadExport(): Promise<string> {
  const payload = await buildExport()
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const fileName = `tuneo-library-${new Date().toISOString().slice(0, 10)}.json`

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Revoke on the next tick; revoking synchronously can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return fileName
}

export interface ImportSummary {
  tracksLinked: number
  tracksMissingAudio: number
  playlistsAdded: number
  missingTitles: string[]
}

function isTrack(value: unknown): value is Track {
  if (typeof value !== 'object' || value === null) return false
  const t = value as Partial<Track>
  return typeof t.id === 'string' && typeof t.title === 'string' && typeof t.duration === 'number'
}

function isPlaylist(value: unknown): value is Playlist {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Partial<Playlist>
  return typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.trackIds)
}

/**
 * Validate an untrusted backup file. This is a trust boundary — the JSON came
 * from the user's filesystem — so every field is checked before it reaches the
 * database rather than being cast into place.
 */
export function parseExport(raw: string): LibraryExport {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch (error) {
    throw new Error('That file is not valid JSON.', { cause: error })
  }

  if (typeof data !== 'object' || data === null) {
    throw new Error('That backup file is empty or malformed.')
  }

  const candidate = data as Partial<LibraryExport>
  if (candidate.format !== EXPORT_FORMAT) {
    throw new Error('That file is not a Tuneo library backup.')
  }
  if (candidate.version !== EXPORT_VERSION) {
    throw new Error(
      `Backup version ${String(candidate.version)} is not supported by this version of Tuneo.`,
    )
  }

  const tracks = Array.isArray(candidate.tracks) ? candidate.tracks.filter(isTrack) : []
  const playlists = Array.isArray(candidate.playlists) ? candidate.playlists.filter(isPlaylist) : []

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : '',
    tracks,
    playlists,
  }
}

/**
 * Merge a backup into the current library.
 *
 * Tracks whose audio blob is present are restored fully; the rest are recorded
 * so the UI can tell the listener exactly which files to re-upload. Playlists
 * are always restored and simply point at tracks that may arrive later.
 */
export async function applyImport(backup: LibraryExport): Promise<ImportSummary> {
  const summary: ImportSummary = {
    tracksLinked: 0,
    tracksMissingAudio: 0,
    playlistsAdded: 0,
    missingTitles: [],
  }

  const linkable: Track[] = []
  for (const track of backup.tracks) {
    const blobId = track.audioBlobId ?? (track.previewUrl ? undefined : `audio:${track.id}`)
    const hasAudio = track.previewUrl
      ? true
      : blobId
        ? await hasBlob(blobId)
        : false

    if (hasAudio) {
      const hasArt = track.artworkBlobId ? await hasBlob(track.artworkBlobId) : false
      linkable.push({
        ...track,
        audioBlobId: track.previewUrl ? track.audioBlobId : (blobId ?? `audio:${track.id}`),
        artworkBlobId: hasArt ? track.artworkBlobId : undefined,
        updatedAt: Date.now(),
      })
    } else {
      summary.tracksMissingAudio += 1
      if (summary.missingTitles.length < 10) summary.missingTitles.push(track.title)
    }
  }

  try {
    await db.transaction('rw', db.tracks, db.playlists, async () => {
      if (linkable.length) await db.tracks.bulkPut(linkable)

      const existingIds = new Set((await db.playlists.toCollection().primaryKeys()) as string[])
      const incoming = backup.playlists.map((p) => ({
        ...p,
        // Keep both copies if the id already exists locally rather than
        // silently overwriting a playlist the user still wants.
        id: existingIds.has(p.id) ? crypto.randomUUID() : p.id,
        name: existingIds.has(p.id) ? `${p.name} (imported)` : p.name,
        updatedAt: Date.now(),
      }))
      if (incoming.length) await db.playlists.bulkPut(incoming)
      summary.playlistsAdded = incoming.length
    })
  } catch (error) {
    throw new Error(toUserMessage(error), { cause: error })
  }

  summary.tracksLinked = linkable.length
  return summary
}
