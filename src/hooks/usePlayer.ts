/**
 * The player's public surface: the context, its type, and the hook components
 * use to reach it. The implementation lives in `PlayerProvider.tsx`.
 */

import { createContext, use } from 'react'
import type { Queue, RepeatMode, Track } from '../types'

export interface PlayerContextValue {
  queue: Queue
  /** `null` when nothing is loaded or the track was deleted underneath us. */
  currentTrack: Track | null
  artworkUrl: string | null
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  volume: number
  muted: boolean
  repeat: RepeatMode
  shuffle: boolean
  error: string | null

  play: () => void
  pause: () => void
  togglePlay: () => void
  next: () => void
  previous: () => void
  seek: (seconds: number) => void
  setVolume: (value: number) => void
  toggleMute: () => void
  cycleRepeat: () => void
  toggleShuffle: () => void

  /** Replace the queue and start playing at `startIndex`. */
  playTracks: (ids: string[], startIndex?: number) => void
  addToQueue: (ids: string[]) => void
  queueNext: (ids: string[]) => void
  removeFromQueue: (position: number) => void
  moveInQueue: (from: number, to: number) => void
  /** Drop everything except the track currently playing. */
  clearQueue: () => void
  jumpTo: (position: number) => void
  /** Drop deleted tracks from the queue so playback never hits a dead id. */
  dropFromQueue: (ids: string[]) => void
  dismissError: () => void
}

export const PlayerContext = createContext<PlayerContextValue | null>(null)

export function usePlayer(): PlayerContextValue {
  const context = use(PlayerContext)
  if (!context) throw new Error('usePlayer must be used inside <PlayerProvider>')
  return context
}
