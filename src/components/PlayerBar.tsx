/**
 * The always-present transport bar: a compact strip on mobile, a full
 * three-column bar on desktop.
 */

import { clsx } from 'clsx'
import {
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Link } from 'react-router'
import { Artwork } from './Artwork'
import { IconButton } from './Button'
import { SeekBar } from './SeekBar'
import { usePlayer } from '../hooks/usePlayer'
import { formatTime } from '../lib/audio'

export interface PlayerBarProps {
  queueOpen: boolean
  onToggleQueue: () => void
  /** Lets the shell dismiss the mobile queue sheet when this bar navigates. */
  onNavigate: () => void
}

export function PlayerBar({ queueOpen, onToggleQueue, onNavigate }: PlayerBarProps) {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    muted,
    repeat,
    shuffle,
    queue,
    togglePlay,
    next,
    previous,
    seek,
    setVolume,
    toggleMute,
    cycleRepeat,
    toggleShuffle,
  } = usePlayer()

  const hasTrack = Boolean(currentTrack)
  const upcoming = Math.max(0, queue.ids.length - queue.index - 1)

  const repeatLabel =
    repeat === 'one'
      ? 'Repeat one — click to turn off'
      : repeat === 'all'
        ? 'Repeat all — click to repeat one'
        : 'Repeat off — click to repeat all'

  return (
    <section
      aria-label="Playback controls"
      // `relative z-40` keeps the bar painted above the mobile queue sheet.
      className="bg-surface/95 border-line supports-[backdrop-filter]:bg-surface/80 relative z-40 border-t backdrop-blur-lg"
    >
      {/* Mobile: a thin progress line above the compact bar. */}
      <div className="bg-line h-0.5 w-full sm:hidden" aria-hidden="true">
        <div
          className="bg-accent h-full transition-[width] duration-200"
          style={{ width: duration > 0 ? `${(currentTime / duration) * 100}%` : '0%' }}
        />
      </div>

      <div className="mx-auto flex max-w-[120rem] items-center gap-3 px-3 py-2 sm:gap-4 sm:px-4 sm:py-3">
        {/* --- Track identity --- */}
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:w-72 sm:flex-none lg:w-80">
          {currentTrack ? (
            <Link
              to="/now-playing"
              onClick={onNavigate}
              className="group flex min-w-0 items-center gap-3 rounded-lg"
              aria-label={`Open now playing: ${currentTrack.title} by ${currentTrack.artist}`}
            >
              <Artwork
                blobId={currentTrack.artworkBlobId}
                seed={`${currentTrack.album}|${currentTrack.artist}`}
                label={currentTrack.album}
                className="size-11 shrink-0 sm:size-14"
                rounded="rounded-lg"
              />
              <span className="min-w-0">
                <span className="text-ink block truncate text-sm font-medium group-hover:underline">
                  {currentTrack.title}
                </span>
                <span className="text-ink-muted block truncate text-xs">{currentTrack.artist}</span>
              </span>
            </Link>
          ) : (
            <div className="flex min-w-0 items-center gap-3">
              <div className="bg-surface-hover text-ink-subtle grid size-11 shrink-0 place-items-center rounded-lg sm:size-14">
                <ListMusic className="size-5" aria-hidden="true" />
              </div>
              <p className="text-ink-muted truncate text-sm">Nothing playing</p>
            </div>
          )}
        </div>

        {/* --- Transport --- */}
        <div className="flex flex-col items-center gap-1 sm:flex-1">
          <div className="flex items-center gap-1 sm:gap-2">
            <IconButton
              label={shuffle ? 'Shuffle on — click to turn off' : 'Shuffle off — click to turn on'}
              onClick={toggleShuffle}
              active={shuffle}
              size="sm"
              className="hidden sm:inline-flex"
              disabled={!hasTrack}
            >
              <Shuffle className="size-4" aria-hidden="true" />
            </IconButton>

            <IconButton label="Previous track" onClick={previous} disabled={!hasTrack} size="sm">
              <SkipBack className="size-5 fill-current" aria-hidden="true" />
            </IconButton>

            <button
              type="button"
              onClick={togglePlay}
              disabled={!hasTrack}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={clsx(
                'bg-ink text-canvas grid size-10 place-items-center rounded-full transition-transform',
                'hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-40',
              )}
            >
              {isLoading ? (
                <span
                  className="border-canvas/40 border-t-canvas size-4 animate-spin rounded-full border-2"
                  aria-hidden="true"
                />
              ) : isPlaying ? (
                <Pause className="size-5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-5 translate-x-px fill-current" aria-hidden="true" />
              )}
            </button>

            <IconButton label="Next track" onClick={next} disabled={!hasTrack} size="sm">
              <SkipForward className="size-5 fill-current" aria-hidden="true" />
            </IconButton>

            <IconButton
              label={repeatLabel}
              onClick={cycleRepeat}
              active={repeat !== 'off'}
              size="sm"
              className="hidden sm:inline-flex"
              disabled={!hasTrack}
            >
              {repeat === 'one' ? (
                <Repeat1 className="size-4" aria-hidden="true" />
              ) : (
                <Repeat className="size-4" aria-hidden="true" />
              )}
            </IconButton>
          </div>

          <SeekBar
            currentTime={currentTime}
            duration={duration}
            onSeek={seek}
            disabled={!hasTrack}
            className="hidden max-w-2xl sm:flex"
          />
        </div>

        {/* --- Volume + queue --- */}
        <div className="flex shrink-0 items-center gap-1 sm:w-72 sm:justify-end lg:w-80">
          <span className="text-ink-subtle hidden text-xs tabular-nums lg:inline">
            {hasTrack ? `${formatTime(currentTime)} / ${formatTime(duration)}` : ''}
          </span>

          <div className="hidden items-center gap-1 md:flex">
            <IconButton
              label={muted || volume === 0 ? 'Unmute' : 'Mute'}
              onClick={toggleMute}
              size="sm"
            >
              {muted || volume === 0 ? (
                <VolumeX className="size-4" aria-hidden="true" />
              ) : volume < 0.5 ? (
                <Volume1 className="size-4" aria-hidden="true" />
              ) : (
                <Volume2 className="size-4" aria-hidden="true" />
              )}
            </IconButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="Volume"
              aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)} percent`}
              style={{ ['--progress' as string]: `${(muted ? 0 : volume) * 100}%` }}
              className="slider w-24"
            />
          </div>

          <IconButton
            id="queue-toggle"
            label={queueOpen ? 'Hide queue' : 'Show queue'}
            onClick={onToggleQueue}
            active={queueOpen}
            aria-expanded={queueOpen}
            aria-controls="queue-panel"
            size="sm"
            className="relative"
          >
            <ListMusic className="size-5" aria-hidden="true" />
            {upcoming > 0 ? (
              <span className="bg-accent text-accent-ink absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full px-1 text-[10px] leading-4 font-semibold">
                {upcoming > 99 ? '99+' : upcoming}
              </span>
            ) : null}
          </IconButton>
        </div>
      </div>
    </section>
  )
}
