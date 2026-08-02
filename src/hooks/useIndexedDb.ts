/**
 * Reactive reads from IndexedDB.
 *
 * `useLiveQuery` re-runs a query whenever the underlying tables change, in this
 * tab *and* in others, so there is no cache to invalidate by hand.
 */

import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS, db, estimateStorage, getBlob } from '../db/indexedDb'
import { acquireObjectUrl, releaseObjectUrl } from '../lib/audio'
import type { AppSettings, Playlist, SortDirection, SortKey, Track } from '../types'

/** `undefined` while the first query is still resolving. */
export function useTracks(): Track[] | undefined {
  return useLiveQuery(() => db.tracks.orderBy('createdAt').reverse().toArray(), [])
}

export function useTrackCount(): number | undefined {
  return useLiveQuery(() => db.tracks.count(), [])
}

export function useTracksByIds(ids: string[]): Track[] | undefined {
  // The joined key keeps the query from re-running on every render, since a new
  // array literal counts as a new dependency each time.
  const key = ids.join(',')

  // `useLiveQuery` keeps serving the previous result while a new query runs, so
  // the answer is tagged with the ids it was computed for. Without this a
  // changed id list briefly reads as "these tracks do not exist".
  const result = useLiveQuery(async () => {
    if (!key) return { key, tracks: [] as Track[] }
    const found = await db.tracks.bulkGet(key.split(','))
    return { key, tracks: found.filter((t): t is Track => Boolean(t)) }
  }, [key])

  return result?.key === key ? result.tracks : undefined
}

export function usePlaylists(): Playlist[] | undefined {
  return useLiveQuery(() => db.playlists.orderBy('createdAt').reverse().toArray(), [])
}

export function usePlaylist(id: string | undefined): Playlist | undefined | null {
  return useLiveQuery(async () => (id ? ((await db.playlists.get(id)) ?? null) : null), [id])
}

export function useSettings(): AppSettings {
  return useLiveQuery(
    async () => (await db.app.get('settings')) ?? DEFAULT_SETTINGS,
    [],
    DEFAULT_SETTINGS,
  )
}

/**
 * Borrow an object URL for a stored blob for as long as the component lives.
 * Returns `null` while loading, or if the blob is missing/corrupted.
 */
export function useBlobUrl(blobId: string | undefined | null): string | null {
  // The resolved url is stored together with the id it belongs to. Returning it
  // only on a match means a change of blobId reads as "not loaded yet" rather
  // than briefly showing the previous track's artwork.
  const [resolved, setResolved] = useState<{ id: string; url: string } | null>(null)

  useEffect(() => {
    if (!blobId) return
    let cancelled = false
    let acquired: string | null = null

    void getBlob(blobId)
      .then((blob) => {
        if (cancelled || !blob) return
        acquired = blobId
        setResolved({ id: blobId, url: acquireObjectUrl(blobId, blob) })
      })
      .catch(() => {
        /* a missing or unreadable blob falls back to the placeholder */
      })

    return () => {
      cancelled = true
      if (acquired) releaseObjectUrl(acquired)
    }
  }, [blobId])

  return resolved && resolved.id === blobId ? resolved.url : null
}

export interface StorageUsage {
  usage: number
  quota: number
  percent: number
}

export function useStorageUsage(refreshKey: unknown = null): StorageUsage | null {
  const [usage, setUsage] = useState<StorageUsage | null>(null)

  useEffect(() => {
    let cancelled = false
    void estimateStorage().then((estimate) => {
      if (cancelled || !estimate) return
      setUsage({
        ...estimate,
        percent: estimate.quota > 0 ? (estimate.usage / estimate.quota) * 100 : 0,
      })
    })
    return () => {
      cancelled = true
    }
  }, [refreshKey])

  return usage
}

// --- client-side filtering/sorting ---------------------------------------

function matches(track: Track, needle: string): boolean {
  return (
    track.title.toLowerCase().includes(needle) ||
    track.artist.toLowerCase().includes(needle) ||
    track.album.toLowerCase().includes(needle) ||
    (track.genre?.toLowerCase().includes(needle) ?? false)
  )
}

export interface TrackFilter {
  search: string
  artist?: string
  album?: string
  genre?: string
  sortKey: SortKey
  sortDirection: SortDirection
}

/**
 * Search/filter/sort in memory. The whole library is already in memory from
 * `useTracks`, and IndexedDB has no substring index, so a linear pass is both
 * simpler and faster than round-tripping to the database.
 */
export function useFilteredTracks(tracks: Track[] | undefined, filter: TrackFilter): Track[] {
  return useMemo(() => {
    if (!tracks) return []
    const needle = filter.search.trim().toLowerCase()

    const filtered = tracks.filter((track) => {
      if (needle && !matches(track, needle)) return false
      if (filter.artist && track.artist !== filter.artist) return false
      if (filter.album && track.album !== filter.album) return false
      if (filter.genre && track.genre !== filter.genre) return false
      return true
    })

    const direction = filter.sortDirection === 'asc' ? 1 : -1
    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

    return filtered.sort((a, b) => {
      switch (filter.sortKey) {
        case 'duration':
          return (a.duration - b.duration) * direction
        case 'createdAt':
          return (a.createdAt - b.createdAt) * direction
        case 'artist':
          return (
            (collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title)) * direction
          )
        case 'album':
          return (
            (collator.compare(a.album, b.album) ||
              (a.trackNo ?? 0) - (b.trackNo ?? 0) ||
              collator.compare(a.title, b.title)) * direction
          )
        case 'title':
        default:
          return collator.compare(a.title, b.title) * direction
      }
    })
  }, [tracks, filter])
}

/** Distinct facet values for the filter dropdowns. */
export function useTrackFacets(tracks: Track[] | undefined) {
  return useMemo(() => {
    const artists = new Set<string>()
    const albums = new Set<string>()
    const genres = new Set<string>()
    for (const track of tracks ?? []) {
      artists.add(track.artist)
      albums.add(track.album)
      if (track.genre) genres.add(track.genre)
    }
    const sort = (values: Set<string>) => [...values].sort((a, b) => a.localeCompare(b))
    return { artists: sort(artists), albums: sort(albums), genres: sort(genres) }
  }, [tracks])
}
