/**
 * Browser-side metadata extraction.
 *
 * `music-metadata` reads ID3v1/ID3v2, Vorbis comments, MP4 atoms and more. When
 * a file carries no usable tags we fall back to parsing the filename, so an
 * untagged rip still lands in the library with a sensible title and artist.
 */

import { parseBlob, selectCover } from 'music-metadata'
import { readDurationFromBlob } from './audio'

export interface ParsedTrack {
  id: string
  title: string
  artist: string
  album: string
  duration: number
  year?: number
  genre?: string
  trackNo?: number
  fileName: string
  fileSize: number
  artwork?: Blob
}

export const UNKNOWN_ARTIST = 'Unknown artist'
export const UNKNOWN_ALBUM = 'Unknown album'

/** Audio types the importer accepts. Anything else is rejected up front. */
const ACCEPTED_PREFIX = 'audio/'
const ACCEPTED_EXTENSIONS = [
  '.mp3',
  '.m4a',
  '.aac',
  '.flac',
  '.ogg',
  '.oga',
  '.opus',
  '.wav',
  '.wma',
  '.aiff',
  '.aif',
]

export function isSupportedAudioFile(file: File): boolean {
  if (file.type.startsWith(ACCEPTED_PREFIX)) return true
  const lower = file.name.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

/**
 * Content hash used as the track id, which makes re-importing the same file a
 * no-op no matter what it is named.
 *
 * ponytail: hashes the whole file in one buffer — a ~100 MB file briefly costs
 * ~100 MB of memory. Upgrade path is an incremental digest over `file.stream()`
 * once `crypto.subtle` gains streaming support (or via a small wasm sha256).
 */
export async function hashFile(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (let i = 0; i < 16; i++) hex += bytes[i]!.toString(16).padStart(2, '0')
  return hex
}

/**
 * Recover artist/title from common filename shapes:
 * `Artist - Title`, `01 - Artist - Title`, `01. Title`, `01 Title`.
 */
export function parseFileName(fileName: string): {
  title: string
  artist?: string
  trackNo?: number
} {
  const withoutExt = fileName.replace(/\.[^./\\]+$/, '').trim()
  const cleaned = withoutExt.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()

  // Leading track number: "01 - ", "01. ", "01 "
  const numbered = cleaned.match(/^(\d{1,3})\s*[-.)\s]\s*(.+)$/)
  const trackNo = numbered ? Number(numbered[1]) : undefined
  const body = numbered ? numbered[2]!.trim() : cleaned

  const split = body.split(/\s+[-–—]\s+/)
  if (split.length >= 2) {
    const artist = split[0]!.trim()
    const title = split.slice(1).join(' - ').trim()
    if (artist && title) return { title, artist, trackNo }
  }

  return { title: body || fileName, trackNo }
}

function firstNonEmpty(...values: (string | undefined | null)[]): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim()
    if (trimmed) return trimmed
  }
  return undefined
}

/**
 * Parse one audio file into a `ParsedTrack`.
 *
 * Never throws for *tag* problems — a corrupt ID3 frame downgrades to filename
 * parsing rather than failing the import. It only throws if the file cannot be
 * read at all, which the caller reports per-file.
 */
export async function parseAudioFile(file: File): Promise<ParsedTrack> {
  const [id, parsed] = await Promise.all([hashFile(file), tryParseMetadata(file)])
  const fromName = parseFileName(file.name)

  const common = parsed?.common
  const format = parsed?.format

  let duration = format?.duration ?? 0
  if (!duration || !Number.isFinite(duration)) {
    duration = await readDurationFromBlob(file)
  }

  const picture = common?.picture ? selectCover(common.picture) : null
  const artwork = picture
    ? new Blob([picture.data as unknown as BlobPart], { type: picture.format || 'image/jpeg' })
    : undefined

  return {
    id,
    title: firstNonEmpty(common?.title, fromName.title) ?? file.name,
    artist: firstNonEmpty(common?.artist, common?.albumartist, fromName.artist) ?? UNKNOWN_ARTIST,
    album: firstNonEmpty(common?.album) ?? UNKNOWN_ALBUM,
    duration,
    year: common?.year && common.year > 0 ? common.year : undefined,
    genre: firstNonEmpty(common?.genre?.[0]),
    trackNo: common?.track?.no ?? fromName.trackNo ?? undefined,
    fileName: file.name,
    fileSize: file.size,
    artwork,
  }
}

async function tryParseMetadata(file: File) {
  try {
    return await parseBlob(file, { duration: true, skipPostHeaders: true })
  } catch {
    // Unsupported container or damaged tag block: filename parsing takes over.
    return null
  }
}
