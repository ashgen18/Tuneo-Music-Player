/**
 * Pure helpers for iTunes preview import (no IndexedDB / fetch).
 * Kept separate so Node self-checks can run without browser APIs.
 */

export interface ChartHit {
  title: string
  artist: string
}

/** Well-known all-time hits used as search queries — not a licensed catalog. */
export const TOP_50_ALL_TIME: ChartHit[] = [
  { title: 'Bohemian Rhapsody', artist: 'Queen' },
  { title: 'Billie Jean', artist: 'Michael Jackson' },
  { title: 'Like a Rolling Stone', artist: 'Bob Dylan' },
  { title: 'Smells Like Teen Spirit', artist: 'Nirvana' },
  { title: 'Imagine', artist: 'John Lennon' },
  { title: "What's Going On", artist: 'Marvin Gaye' },
  { title: 'Respect', artist: 'Aretha Franklin' },
  { title: 'Hey Jude', artist: 'The Beatles' },
  { title: 'Good Vibrations', artist: 'The Beach Boys' },
  { title: 'Johnny B. Goode', artist: 'Chuck Berry' },
  { title: 'I Want to Hold Your Hand', artist: 'The Beatles' },
  { title: 'Purple Haze', artist: 'Jimi Hendrix' },
  { title: 'London Calling', artist: 'The Clash' },
  { title: 'Stairway to Heaven', artist: 'Led Zeppelin' },
  { title: 'Hotel California', artist: 'Eagles' },
  { title: "Sweet Child O' Mine", artist: "Guns N' Roses" },
  { title: 'Born to Run', artist: 'Bruce Springsteen' },
  { title: 'Superstition', artist: 'Stevie Wonder' },
  { title: 'My Girl', artist: 'The Temptations' },
  { title: 'God Only Knows', artist: 'The Beach Boys' },
  { title: 'A Day in the Life', artist: 'The Beatles' },
  { title: "Blowin' in the Wind", artist: 'Bob Dylan' },
  { title: "I Can't Get No Satisfaction", artist: 'The Rolling Stones' },
  { title: 'Yesterday', artist: 'The Beatles' },
  { title: "What'd I Say", artist: 'Ray Charles' },
  { title: 'Be My Baby', artist: 'The Ronettes' },
  { title: 'Hound Dog', artist: 'Elvis Presley' },
  { title: 'Bridge Over Troubled Water', artist: 'Simon & Garfunkel' },
  { title: 'Light My Fire', artist: 'The Doors' },
  { title: 'Waterloo Sunset', artist: 'The Kinks' },
  { title: "Rapper's Delight", artist: 'Sugarhill Gang' },
  { title: 'Thriller', artist: 'Michael Jackson' },
  { title: 'Every Breath You Take', artist: 'The Police' },
  { title: 'Lose Yourself', artist: 'Eminem' },
  { title: 'One', artist: 'U2' },
  { title: 'Wonderwall', artist: 'Oasis' },
  { title: 'Creep', artist: 'Radiohead' },
  { title: 'No Woman No Cry', artist: 'Bob Marley' },
  { title: 'Dancing Queen', artist: 'ABBA' },
  { title: 'I Will Always Love You', artist: 'Whitney Houston' },
  { title: 'Sweet Caroline', artist: 'Neil Diamond' },
  { title: "Don't Stop Believin'", artist: 'Journey' },
  { title: 'Africa', artist: 'Toto' },
  { title: 'Take On Me', artist: 'a-ha' },
  { title: 'September', artist: 'Earth, Wind & Fire' },
  { title: 'Shape of You', artist: 'Ed Sheeran' },
  { title: 'Blinding Lights', artist: 'The Weeknd' },
  { title: 'Uptown Funk', artist: 'Mark Ronson' },
  { title: 'Rolling in the Deep', artist: 'Adele' },
  { title: 'Someone Like You', artist: 'Adele' },
]

export function uniqueHits(hits: ChartHit[]): ChartHit[] {
  const seen = new Set<string>()
  const out: ChartHit[] = []
  for (const hit of hits) {
    const key = `${hit.artist.toLowerCase()}\0${hit.title.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(hit)
  }
  return out
}

export interface ItunesSong {
  trackId: number
  trackName: string
  artistName: string
  collectionName?: string
  previewUrl?: string
  artworkUrl100?: string
  trackTimeMillis?: number
  releaseDate?: string
  primaryGenreName?: string
  trackNumber?: number
}

export function previewTrackId(itunesTrackId: number): string {
  return `preview:itunes:${itunesTrackId}`
}

export function itunesSearchUrl(term: string, limit = 5): string {
  const params = new URLSearchParams({
    term,
    media: 'music',
    entity: 'song',
    limit: String(limit),
  })
  return `https://itunes.apple.com/search?${params}`
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Score a search hit against the requested title/artist; higher is better. */
export function scoreItunesMatch(hit: ChartHit, song: ItunesSong): number {
  if (!song.previewUrl) return -1
  const wantTitle = normalize(hit.title)
  const wantArtist = normalize(hit.artist)
  const gotTitle = normalize(song.trackName)
  const gotArtist = normalize(song.artistName)

  let score = 0
  if (gotTitle === wantTitle) score += 50
  else if (gotTitle.includes(wantTitle) || wantTitle.includes(gotTitle)) score += 25
  else return -1

  if (gotArtist === wantArtist) score += 40
  else if (gotArtist.includes(wantArtist) || wantArtist.includes(gotArtist)) score += 20
  else score += 5

  return score
}

export function pickBestItunesResult(hit: ChartHit, results: ItunesSong[]): ItunesSong | null {
  let best: ItunesSong | null = null
  let bestScore = 0
  for (const song of results) {
    const score = scoreItunesMatch(hit, song)
    if (score > bestScore) {
      bestScore = score
      best = song
    }
  }
  return best
}
