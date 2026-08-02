/**
 * Demo library for testing the UI without hunting for MP3s.
 *
 * The audio is real, playable WAV — a few seconds of a synthesised tone — so
 * the transport, queue advance and Media Session can all be exercised. Each
 * track is ~100 KB, which keeps the whole seeded library around 1 MB.
 *
 * Gated behind a dev flag; see `isDemoSeedEnabled`.
 */

import { addTrack, createPlaylist, trackExists } from '../db/indexedDb'

export const isDemoSeedEnabled = (): boolean =>
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_SEED === 'true'

interface DemoSpec {
  title: string
  artist: string
  album: string
  genre: string
  year: number
  trackNo: number
  /** Base frequency in Hz, so each demo track sounds distinguishable. */
  frequency: number
  seconds: number
  withArtwork: boolean
}

const DEMO_TRACKS: DemoSpec[] = [
  {
    title: 'Signal Drift',
    artist: 'Nova Atlas',
    album: 'Low Orbit',
    genre: 'Ambient',
    year: 2021,
    trackNo: 1,
    frequency: 220,
    seconds: 7,
    withArtwork: true,
  },
  {
    title: 'Paper Lanterns',
    artist: 'Nova Atlas',
    album: 'Low Orbit',
    genre: 'Ambient',
    year: 2021,
    trackNo: 2,
    frequency: 262,
    seconds: 6,
    withArtwork: true,
  },
  {
    title: 'Copper Wire',
    artist: 'Nova Atlas',
    album: 'Low Orbit',
    genre: 'Ambient',
    year: 2021,
    trackNo: 3,
    frequency: 294,
    seconds: 8,
    withArtwork: true,
  },
  {
    title: 'Midnight Transit',
    artist: 'The Faraday Cage',
    album: 'Static Bloom',
    genre: 'Electronic',
    year: 2023,
    trackNo: 1,
    frequency: 330,
    seconds: 6,
    withArtwork: true,
  },
  {
    title: 'Neon Underpass',
    artist: 'The Faraday Cage',
    album: 'Static Bloom',
    genre: 'Electronic',
    year: 2023,
    trackNo: 2,
    frequency: 349,
    seconds: 7,
    withArtwork: false,
  },
  {
    title: 'Harbour Lights',
    artist: 'Meridian Slow',
    album: 'Tideline',
    genre: 'Folk',
    year: 2019,
    trackNo: 1,
    frequency: 392,
    seconds: 9,
    withArtwork: true,
  },
  {
    title: 'Saltwater Hymn',
    artist: 'Meridian Slow',
    album: 'Tideline',
    genre: 'Folk',
    year: 2019,
    trackNo: 2,
    frequency: 440,
    seconds: 6,
    withArtwork: false,
  },
  {
    title: 'Eight Below',
    artist: 'Kestrel Mono',
    album: 'Single',
    genre: 'Jazz',
    year: 2024,
    trackNo: 1,
    frequency: 494,
    seconds: 7,
    withArtwork: true,
  },
]

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
}

/**
 * Minimal 16-bit mono PCM WAV. 8 kHz is deliberate: it is the lowest rate every
 * browser decodes reliably, and it keeps the seeded library tiny.
 */
function synthesiseWav(frequency: number, seconds: number, sampleRate = 8000): Blob {
  const sampleCount = Math.floor(sampleRate * seconds)
  const dataBytes = sampleCount * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // format: PCM
  view.setUint16(22, 1, true) // channels: mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataBytes, true)

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate
    // Short fades stop the abrupt start/end from clicking in the speakers.
    const envelope = Math.min(1, t * 6, (seconds - t) * 6)
    const tone = Math.sin(2 * Math.PI * frequency * t) + 0.3 * Math.sin(4 * Math.PI * frequency * t)
    view.setInt16(44 + i * 2, Math.round(tone * 0.22 * envelope * 32767), true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

/** Draw a stand-in cover so artwork rendering can be tested end to end. */
async function renderArtwork(spec: DemoSpec): Promise<Blob | undefined> {
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 400
  const context = canvas.getContext('2d')
  if (!context) return undefined

  const hue = (spec.frequency * 3) % 360
  const gradient = context.createLinearGradient(0, 0, 400, 400)
  gradient.addColorStop(0, `hsl(${hue} 70% 58%)`)
  gradient.addColorStop(1, `hsl(${(hue + 55) % 360} 65% 32%)`)
  context.fillStyle = gradient
  context.fillRect(0, 0, 400, 400)

  context.fillStyle = 'rgba(255,255,255,0.92)'
  context.font = 'bold 190px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(spec.album.slice(0, 1).toUpperCase(), 200, 195)

  context.font = '500 26px system-ui, sans-serif'
  context.fillStyle = 'rgba(255,255,255,0.75)'
  context.fillText(spec.artist.slice(0, 22), 200, 340)

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/png'))
}

export interface SeedResult {
  added: number
  skipped: number
}

/** Idempotent: running it twice adds nothing the second time. */
export async function seedDemoLibrary(): Promise<SeedResult> {
  let added = 0
  let skipped = 0
  const byAlbum = new Map<string, string[]>()

  for (const [index, spec] of DEMO_TRACKS.entries()) {
    const id = `demo${String(index + 1).padStart(2, '0')}`

    const ids = byAlbum.get(spec.album) ?? []
    ids.push(id)
    byAlbum.set(spec.album, ids)

    if (await trackExists(id)) {
      skipped += 1
      continue
    }

    const audio = synthesiseWav(spec.frequency, spec.seconds)
    const artwork = spec.withArtwork ? await renderArtwork(spec) : undefined

    await addTrack({
      track: {
        id,
        title: spec.title,
        artist: spec.artist,
        album: spec.album,
        duration: spec.seconds,
        year: spec.year,
        genre: spec.genre,
        trackNo: spec.trackNo,
        fileName: `${spec.artist} - ${spec.title}.wav`,
        fileSize: audio.size,
      },
      audio,
      artwork,
    })
    added += 1
  }

  if (added > 0) {
    await createPlaylist('Demo — Ambient picks', byAlbum.get('Low Orbit') ?? [])
    await createPlaylist(
      'Demo — Mixed tape',
      DEMO_TRACKS.map((_, i) => `demo${String(i + 1).padStart(2, '0')}`).filter(
        (_, i) => i % 2 === 0,
      ),
    )
  }

  return { added, skipped }
}
