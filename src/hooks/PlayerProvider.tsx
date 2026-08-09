/**
 * The playback engine: one `<audio>` element, the queue reducer from
 * `lib/queue.ts`, Media Session wiring, and session persistence.
 *
 * Everything that mutates playback goes through here, so there is exactly one
 * owner of the audio element's state.
 *
 * Three deliberate choices shape the code below:
 *  - The audio element is rendered into the DOM and reached through a ref, so
 *    it is only ever touched from effects and event handlers, never in render.
 *  - The *current track* is a live query rather than state, so editing or
 *    deleting it (even in another tab) flows through automatically.
 *  - Loading and error flags are driven by media events rather than being set
 *    inside effects, leaving the element as the source of truth about itself.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PlayerContext, type PlayerContextValue } from './usePlayer'
import { useBlobUrl } from './useIndexedDb'
import type { RepeatMode } from '../types'
import {
  EMPTY_QUEUE,
  clearUpcoming,
  createQueue,
  currentTrackId,
  enqueue,
  nextIndex,
  playNext as insertNext,
  previousIndex,
  pruneMissing,
  removeAt,
  reorder,
  seekTo,
  setShuffle as applyShuffle,
} from '../lib/queue'
import { acquireObjectUrl, releaseObjectUrl } from '../lib/audio'
import { getBlob, getSettings, getTrack, patchSettings } from '../db/indexedDb'

/** Pressing "previous" past this point restarts the track instead of going back. */
const RESTART_THRESHOLD_SECONDS = 3

/**
 * How often the progress readout is committed to React state while playing.
 *
 * ponytail: a 10 Hz re-render of the provider is fine for a few hundred rows
 * because list rows are memoised. If libraries grow into the thousands, move
 * `currentTime` into its own context (or a `useSyncExternalStore` subscription)
 * so that only the seek bar re-renders.
 */
const PROGRESS_COMMIT_INTERVAL = 0.1

const MISSING_TRACK_MESSAGE =
  'That track is no longer in your library. Skip to the next one, or dismiss to remove it from the queue.'

const DECODE_ERROR_MESSAGE =
  'This file could not be decoded. It may be corrupted or in a format this browser does not support.'

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null)

  const [queue, setQueue] = useState(EMPTY_QUEUE)
  const [isPlaying, setIsPlaying] = useState(false)
  const [audioLoading, setAudioLoading] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(1)
  const [muted, setMuted] = useState(false)
  const [repeat, setRepeat] = useState<RepeatMode>('off')
  const [playbackError, setPlaybackError] = useState<string | null>(null)
  const [restored, setRestored] = useState(false)

  // Whether the *next* track load should begin playing. Only read and written
  // from callbacks and effects, never during render.
  const shouldAutoPlayRef = useRef(false)
  // Position to restore once metadata for the resumed track arrives.
  const pendingSeekRef = useRef<number | null>(null)

  const activeId = currentTrackId(queue)

  // `useLiveQuery` keeps serving the previous result while the new one runs, so
  // the answer is tagged with the id it was computed for. Without this, moving
  // to a new track briefly reads the *old* track's result and, if that was
  // null, flashes "this track no longer exists".
  const trackResult = useLiveQuery(
    async () => ({ id: activeId, track: activeId ? ((await getTrack(activeId)) ?? null) : null }),
    [activeId],
  )

  // `undefined` while loading, `null` when the id has no matching row.
  const currentTrack = trackResult?.id === activeId ? trackResult.track : undefined
  const artworkUrl = useBlobUrl(currentTrack?.artworkBlobId)

  const trackMissing = Boolean(activeId) && currentTrack === null
  const isLoading = Boolean(activeId) && (currentTrack === undefined || audioLoading)
  const error = playbackError ?? (trackMissing ? MISSING_TRACK_MESSAGE : null)

  // --- queue mutations ----------------------------------------------------

  const advance = useCallback(
    (manual: boolean) => {
      const audio = audioRef.current
      const target = nextIndex(queue, repeat, manual)

      if (target === null) {
        shouldAutoPlayRef.current = false
        audio?.pause()
        return
      }
      if (target === queue.index) {
        // repeat-one: restart without reloading the blob.
        if (audio) {
          audio.currentTime = 0
          void audio.play().catch(() => undefined)
        }
        return
      }
      shouldAutoPlayRef.current = true
      setQueue((q) => seekTo(q, target))
    },
    [queue, repeat],
  )

  const next = useCallback(() => advance(true), [advance])

  const previous = useCallback(() => {
    const audio = audioRef.current
    if (audio && audio.currentTime > RESTART_THRESHOLD_SECONDS) {
      audio.currentTime = 0
      return
    }
    const target = previousIndex(queue, repeat)
    if (target < 0) return
    if (target === queue.index) {
      if (audio) audio.currentTime = 0
      return
    }
    shouldAutoPlayRef.current = true
    setQueue((q) => seekTo(q, target))
  }, [queue, repeat])

  const playTracks = useCallback((ids: string[], startIndex = 0) => {
    if (ids.length === 0) return
    shouldAutoPlayRef.current = true
    pendingSeekRef.current = null
    setPlaybackError(null)
    setQueue((q) => createQueue(ids, startIndex, q.shuffle))
  }, [])

  const addToQueue = useCallback((ids: string[]) => {
    setQueue((q) => {
      if (q.index === -1) shouldAutoPlayRef.current = true
      return enqueue(q, ids)
    })
  }, [])

  const queueNext = useCallback((ids: string[]) => {
    setQueue((q) => {
      if (q.index === -1) shouldAutoPlayRef.current = true
      return insertNext(q, ids)
    })
  }, [])

  const removeFromQueue = useCallback((position: number) => {
    setQueue((q) => {
      // Removing the track that is playing means the next one slides into its
      // place and should keep playing.
      if (position === q.index) shouldAutoPlayRef.current = true
      return removeAt(q, position)
    })
  }, [])

  const moveInQueue = useCallback((from: number, to: number) => {
    setQueue((q) => reorder(q, from, to))
  }, [])

  const clearQueue = useCallback(() => setQueue((q) => clearUpcoming(q)), [])

  const jumpTo = useCallback((position: number) => {
    shouldAutoPlayRef.current = true
    setPlaybackError(null)
    setQueue((q) => seekTo(q, position))
  }, [])

  const dropFromQueue = useCallback(
    (ids: string[]) => {
      const removed = new Set(ids)
      setQueue((q) => {
        if (removed.has(currentTrackId(q) ?? '')) shouldAutoPlayRef.current = isPlaying
        return pruneMissing(q, new Set(q.ids.filter((id) => !removed.has(id))))
      })
    },
    [isPlaying],
  )

  const toggleShuffle = useCallback(() => setQueue((q) => applyShuffle(q, !q.shuffle)), [])

  const cycleRepeat = useCallback(() => {
    setRepeat((mode) => (mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off'))
  }, [])

  // --- transport ----------------------------------------------------------

  const play = useCallback(() => {
    const audio = audioRef.current
    if (!audio?.getAttribute('src')) return
    shouldAutoPlayRef.current = true
    audio.play().catch((err: unknown) => {
      // Autoplay rejections are expected before the first gesture; only surface
      // failures meaning the audio itself is unusable.
      if (err instanceof DOMException && err.name === 'NotAllowedError') return
      setPlaybackError('Playback failed. The audio file may be corrupted.')
    })
  }, [])

  const pause = useCallback(() => {
    shouldAutoPlayRef.current = false
    audioRef.current?.pause()
  }, [])

  const togglePlay = useCallback(() => {
    if (isPlaying) pause()
    else play()
  }, [isPlaying, pause, play])

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current
    if (!audio || !Number.isFinite(seconds)) return
    const bounded = Math.min(Math.max(seconds, 0), audio.duration || seconds)
    audio.currentTime = bounded
    setCurrentTime(bounded)
  }, [])

  const setVolume = useCallback((value: number) => {
    const bounded = Math.min(Math.max(value, 0), 1)
    setVolumeState(bounded)
    setMuted(bounded === 0)
  }, [])

  const toggleMute = useCallback(() => setMuted((m) => !m), [])

  const dismissError = useCallback(() => {
    setPlaybackError(null)
    // A missing track keeps regenerating its message, so dismissing it also
    // drops the dead entry from the queue.
    if (trackMissing && activeId) dropFromQueue([activeId])
  }, [activeId, dropFromQueue, trackMissing])

  // --- restore the last session -------------------------------------------

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const settings = await getSettings()
        if (cancelled) return
        setRepeat(settings.repeat)
        setVolumeState(settings.volume)
        if (settings.lastQueue.length > 0) {
          // Resume paused: browsers block audio before a user gesture anyway.
          shouldAutoPlayRef.current = false
          pendingSeekRef.current = settings.lastPosition
          setQueue({
            ids: settings.lastQueue,
            index: Math.min(settings.lastQueueIndex, settings.lastQueue.length - 1),
            shuffle: settings.shuffle,
            origin: null,
          })
        }
      } finally {
        if (!cancelled) setRestored(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // --- load the active track ----------------------------------------------

  const previewUrl = currentTrack?.previewUrl
  const audioBlobId = currentTrack?.audioBlobId
  const currentTrackTitle = currentTrack?.title

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const tryAutoPlay = () => {
      if (!shouldAutoPlayRef.current) return
      audio.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError') return
        setPlaybackError(
          previewUrl
            ? 'Preview playback failed. Check your network connection.'
            : 'Playback failed. The audio file may be corrupted.',
        )
      })
    }

    // Remote 30s clips (iTunes etc.): play straight from the URL — no blob.
    if (previewUrl) {
      audio.src = previewUrl
      audio.load()
      setPlaybackError(null)
      tryAutoPlay()
      return () => {
        audio.removeAttribute('src')
        audio.load()
      }
    }

    if (!audioBlobId) {
      audio.removeAttribute('src')
      audio.load()
      return
    }

    let cancelled = false
    let acquired: string | null = null

    void getBlob(audioBlobId)
      .then((blob) => {
        if (cancelled) return
        if (!blob) {
          setPlaybackError(
            `"${currentTrackTitle ?? 'That track'}" is missing its audio data. Re-import the file to fix it.`,
          )
          return
        }
        acquired = audioBlobId
        audio.src = acquireObjectUrl(acquired, blob)
        audio.load()
        setPlaybackError(null)
        tryAutoPlay()
      })
      .catch(() => {
        if (!cancelled) setPlaybackError('Could not read that track from storage.')
      })

    return () => {
      cancelled = true
      if (acquired) releaseObjectUrl(acquired)
    }
  }, [previewUrl, audioBlobId, currentTrackTitle])

  // --- audio element events -----------------------------------------------

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
    const onEnded = () => advance(false)
    const onLoadStart = () => setAudioLoading(true)
    const onCanPlay = () => setAudioLoading(false)

    const onEmptied = () => {
      setAudioLoading(false)
      setDuration(0)
      setCurrentTime(0)
    }

    const onDurationChange = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)

    const onLoadedMetadata = () => {
      setAudioLoading(false)
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
      const pending = pendingSeekRef.current
      if (pending != null && pending > 0 && pending < audio.duration) {
        audio.currentTime = pending
        setCurrentTime(pending)
      }
      pendingSeekRef.current = null
    }

    const onError = () => {
      setAudioLoading(false)
      setIsPlaying(false)
      // Clearing the source also raises `error` in some engines; ignore that.
      if (!audio.getAttribute('src')) return
      setPlaybackError(DECODE_ERROR_MESSAGE)
    }

    // `timeupdate` fires ~4x/sec and covers what the rAF loop cannot: while
    // paused, and while the tab is hidden and rAF is throttled to a stop.
    const onTimeUpdate = () => {
      if (!isPlaying) setCurrentTime(audio.currentTime)
    }

    const listeners: [string, EventListener][] = [
      ['play', onPlay],
      ['playing', onPlay],
      ['pause', onPause],
      ['ended', onEnded],
      ['loadstart', onLoadStart],
      ['canplay', onCanPlay],
      ['emptied', onEmptied],
      ['durationchange', onDurationChange],
      ['loadedmetadata', onLoadedMetadata],
      ['error', onError],
      ['timeupdate', onTimeUpdate],
    ]

    for (const [event, handler] of listeners) audio.addEventListener(event, handler)
    return () => {
      for (const [event, handler] of listeners) audio.removeEventListener(event, handler)
    }
  }, [advance, isPlaying])

  // --- smooth progress ----------------------------------------------------

  useEffect(() => {
    const audio = audioRef.current
    if (!isPlaying || !audio) return

    let frame = 0
    let lastCommitted = -1

    const tick = () => {
      const now = audio.currentTime
      if (Math.abs(now - lastCommitted) >= PROGRESS_COMMIT_INTERVAL) {
        lastCommitted = now
        setCurrentTime(now)
      }
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isPlaying])

  // --- volume -------------------------------------------------------------

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = volume
    audio.muted = muted
  }, [volume, muted])

  // --- Media Session ------------------------------------------------------

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession

    if (!currentTrack) {
      session.metadata = null
      session.playbackState = 'none'
      return
    }

    session.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: artworkUrl ? [{ src: artworkUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
    })
  }, [currentTrack, artworkUrl])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
  }, [isPlaying])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession

    const seekBy = (offset: number) => seek((audioRef.current?.currentTime ?? 0) + offset)

    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => play()],
      ['pause', () => pause()],
      ['stop', () => pause()],
      ['nexttrack', () => next()],
      ['previoustrack', () => previous()],
      ['seekbackward', (details) => seekBy(-(details.seekOffset ?? 10))],
      ['seekforward', (details) => seekBy(details.seekOffset ?? 10)],
      ['seekto', (details) => details.seekTime != null && seek(details.seekTime)],
    ]

    // Setting an action a browser does not know throws, so each is applied
    // individually and only the successful ones are cleaned up.
    const applied: MediaSessionAction[] = []
    for (const [action, handler] of handlers) {
      try {
        session.setActionHandler(action, handler)
        applied.push(action)
      } catch {
        /* unsupported in this browser */
      }
    }

    return () => {
      for (const action of applied) {
        try {
          session.setActionHandler(action, null)
        } catch {
          /* nothing to clean up */
        }
      }
    }
  }, [play, pause, next, previous, seek])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
    if (!duration || !Number.isFinite(duration)) return
    try {
      navigator.mediaSession.setPositionState({
        duration,
        position: Math.min(currentTime, duration),
        playbackRate: 1,
      })
    } catch {
      /* Safari throws if the position briefly exceeds duration */
    }
  }, [duration, currentTime])

  // --- persistence --------------------------------------------------------

  // Queue and settings changes are rare and cheap: write them straight through.
  useEffect(() => {
    if (!restored) return
    void patchSettings({
      lastQueue: queue.ids,
      lastQueueIndex: queue.index,
      lastTrackId: currentTrackId(queue),
      shuffle: queue.shuffle,
      repeat,
      volume,
    })
  }, [restored, queue, repeat, volume])

  // The position moves constantly, so it is sampled rather than written per tick.
  useEffect(() => {
    if (!restored) return

    const flush = () => {
      const audio = audioRef.current
      if (audio?.getAttribute('src')) void patchSettings({ lastPosition: audio.currentTime })
    }

    const interval = setInterval(flush, 5000)
    // `pagehide` is the reliable one on iOS, where `beforeunload` never fires.
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)

    return () => {
      clearInterval(interval)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [restored])

  const value = useMemo<PlayerContextValue>(
    () => ({
      queue,
      currentTrack: currentTrack ?? null,
      artworkUrl,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      volume,
      muted,
      repeat,
      shuffle: queue.shuffle,
      error,
      play,
      pause,
      togglePlay,
      next,
      previous,
      seek,
      setVolume,
      toggleMute,
      cycleRepeat,
      toggleShuffle,
      playTracks,
      addToQueue,
      queueNext,
      removeFromQueue,
      moveInQueue,
      clearQueue,
      jumpTo,
      dropFromQueue,
      dismissError,
    }),
    [
      queue,
      currentTrack,
      artworkUrl,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      volume,
      muted,
      repeat,
      error,
      play,
      pause,
      togglePlay,
      next,
      previous,
      seek,
      setVolume,
      toggleMute,
      cycleRepeat,
      toggleShuffle,
      playTracks,
      addToQueue,
      queueNext,
      removeFromQueue,
      moveInQueue,
      clearQueue,
      jumpTo,
      dropFromQueue,
      dismissError,
    ],
  )

  return (
    <PlayerContext value={value}>
      {/*
        The single audio element for the whole app. Rendered rather than
        constructed so React owns its lifetime and the ref is only ever read
        from effects and handlers.
      */}
      <audio ref={audioRef} preload="metadata" hidden />
      {children}
    </PlayerContext>
  )
}
