/**
 * Runnable self-check for iTunes preview helpers: `npm test`.
 * No network — scores matching and id/url builders only.
 */

import assert from 'node:assert/strict'
import {
  TOP_50_ALL_TIME,
  itunesSearchUrl,
  pickBestItunesResult,
  previewTrackId,
  scoreItunesMatch,
  uniqueHits,
  type ChartHit,
  type ItunesSong,
} from './itunesPreviewCore.ts'

assert.equal(uniqueHits(TOP_50_ALL_TIME).length, 50, 'chart list must be 50 unique hits')

assert.equal(previewTrackId(12345), 'preview:itunes:12345')

const url = itunesSearchUrl('Queen Bohemian Rhapsody', 5)
assert.match(url, /^https:\/\/itunes\.apple\.com\/search\?/)
assert.match(url, /entity=song/)
assert.match(url, /term=Queen/)

const hits = uniqueHits([
  { title: 'A', artist: 'X' },
  { title: 'A', artist: 'X' },
  { title: 'B', artist: 'Y' },
])
assert.equal(hits.length, 2)

const query: ChartHit = { title: 'Bohemian Rhapsody', artist: 'Queen' }
const songs: ItunesSong[] = [
  {
    trackId: 1,
    trackName: 'Bohemian Rhapsody',
    artistName: 'Queen',
    previewUrl: 'https://example.com/a.m4a',
  },
  {
    trackId: 2,
    trackName: 'Bohemian Rhapsody (Live)',
    artistName: 'Somebody Else',
    previewUrl: 'https://example.com/b.m4a',
  },
  {
    trackId: 3,
    trackName: 'Another One Bites the Dust',
    artistName: 'Queen',
    previewUrl: 'https://example.com/c.m4a',
  },
]

assert.ok(scoreItunesMatch(query, songs[0]!) > scoreItunesMatch(query, songs[1]!))
assert.equal(scoreItunesMatch(query, songs[2]!), -1, 'wrong title must not match')

const best = pickBestItunesResult(query, songs)
assert.equal(best?.trackId, 1)

assert.equal(
  pickBestItunesResult(query, [{ trackId: 9, trackName: 'Bohemian Rhapsody', artistName: 'Queen' }]),
  null,
  'songs without previewUrl are rejected',
)

console.log('itunesPreview.selfcheck: ok')
