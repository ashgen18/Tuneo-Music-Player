/**
 * Import ~30s preview clips via Apple's public iTunes Search API.
 *
 * No API key. CORS-friendly. Previews stream from Apple's CDN (not stored as
 * audio blobs) — playback needs network. Artwork is fetched once and kept in
 * IndexedDB so the library still looks complete offline.
 */

import { addTrack, createPlaylist, trackExists } from '../db/indexedDb'
import {
  TOP_50_ALL_TIME,
  pickBestItunesResult,
  previewTrackId,
  itunesSearchUrl,
  uniqueHits,
  type ChartHit,
  type ItunesSong,
} from './itunesPreviewCore'

export type { ChartHit, ItunesSong } from './itunesPreviewCore'
export {
  TOP_50_ALL_TIME,
  itunesSearchUrl,
  pickBestItunesResult,
  previewTrackId,
  scoreItunesMatch,
  uniqueHits,
} from './itunesPreviewCore'

interface ItunesSearchResponse {
  resultCount: number
  results: ItunesSong[]
}

async function searchItunes(hit: ChartHit): Promise<ItunesSong | null> {
  const response = await fetch(itunesSearchUrl(`${hit.artist} ${hit.title}`))
  if (!response.ok) throw new Error(`iTunes search failed (${response.status})`)
  const data = (await response.json()) as ItunesSearchResponse
  return pickBestItunesResult(hit, data.results ?? [])
}

async function fetchArtwork(url: string): Promise<Blob | undefined> {
  try {
    const hiRes = url.replace(/100x100bb/, '300x300bb')
    const response = await fetch(hiRes)
    if (!response.ok) return undefined
    return await response.blob()
  } catch {
    return undefined
  }
}

export interface PreviewImportResult {
  added: number
  skipped: number
  missing: number
  missingTitles: string[]
}

/**
 * Search iTunes for each chart hit and add playable preview tracks.
 * Idempotent via stable `preview:itunes:<trackId>` ids.
 */
export async function importTop50PreviewClips(
  hits: ChartHit[] = TOP_50_ALL_TIME,
): Promise<PreviewImportResult> {
  const unique = uniqueHits(hits)
  const result: PreviewImportResult = {
    added: 0,
    skipped: 0,
    missing: 0,
    missingTitles: [],
  }
  const addedIds: string[] = []

  for (const hit of unique) {
    let song: ItunesSong | null
    try {
      song = await searchItunes(hit)
    } catch {
      result.missing += 1
      if (result.missingTitles.length < 10) result.missingTitles.push(`${hit.artist} — ${hit.title}`)
      continue
    }

    if (!song?.previewUrl) {
      result.missing += 1
      if (result.missingTitles.length < 10) result.missingTitles.push(`${hit.artist} — ${hit.title}`)
      continue
    }

    const id = previewTrackId(song.trackId)
    if (await trackExists(id)) {
      result.skipped += 1
      addedIds.push(id)
      continue
    }

    const year = song.releaseDate ? Number(song.releaseDate.slice(0, 4)) || undefined : undefined
    const artwork = song.artworkUrl100 ? await fetchArtwork(song.artworkUrl100) : undefined

    await addTrack({
      track: {
        id,
        title: song.trackName,
        artist: song.artistName,
        album: song.collectionName ?? 'Single',
        // Previews are ~30s regardless of full track length.
        duration: 30,
        year,
        genre: song.primaryGenreName ? `Preview · ${song.primaryGenreName}` : 'Preview',
        trackNo: song.trackNumber,
        previewUrl: song.previewUrl,
        fileName: `${song.artistName} - ${song.trackName}.m4a (preview)`,
        fileSize: 0,
      },
      artwork,
    })
    addedIds.push(id)
    result.added += 1

    // Be gentle with the public API.
    await new Promise((resolve) => setTimeout(resolve, 120))
  }

  if (result.added > 0 && addedIds.length > 0) {
    await createPlaylist('Top 50 — preview clips', addedIds)
  }

  return result
}
