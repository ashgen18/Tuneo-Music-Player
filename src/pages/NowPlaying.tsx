import { clsx } from 'clsx'
import {
  ChevronDown,
  Disc3,
  ListPlus,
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
import { useState } from 'react'
import { toast } from 'sonner'
import { AddToPlaylistDialog } from '../components/AddToPlaylistDialog'
import { Artwork } from '../components/Artwork'
import { IconButton, LinkButton } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { QueueList } from '../components/QueueList'
import { SeekBar } from '../components/SeekBar'
import { usePlayer } from '../hooks/usePlayer'
import { formatBytes } from '../lib/audio'

export default function NowPlaying() {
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
    clearQueue,
  } = usePlayer()

  const [queueOpen, setQueueOpen] = useState(true)
  const [addingToPlaylist, setAddingToPlaylist] = useState(false)

  if (!currentTrack) {
    return (
      <EmptyState
        icon={<Disc3 className="size-7" aria-hidden="true" />}
        title="Nothing is playing"
        description="Pick a song from your library and it'll show up here with full-size artwork and controls."
        action={
          <LinkButton to="/songs" variant="primary" size="lg">
            Browse your library
          </LinkButton>
        }
      />
    )
  }

  const upcomingCount = Math.max(0, queue.ids.length - queue.index - 1)
  const repeatLabel =
    repeat === 'one'
      ? 'Repeat one — click to turn off'
      : repeat === 'all'
        ? 'Repeat all — click to repeat one'
        : 'Repeat off — click to repeat all'

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 sm:px-6 lg:flex-row lg:gap-12 lg:py-10">
      {/* --- Player --- */}
      <section aria-label="Now playing" className="flex min-w-0 flex-1 flex-col items-center">
        <div className="w-full max-w-md">
          <Artwork
            blobId={currentTrack.artworkBlobId}
            seed={`${currentTrack.album}|${currentTrack.artist}`}
            label={currentTrack.album}
            className="aspect-square w-full shadow-2xl"
            rounded="rounded-2xl"
            textClassName="text-6xl"
          />

          <div className="mt-6 text-center">
            <h1 className="text-ink text-2xl font-bold tracking-tight text-balance sm:text-3xl">
              {currentTrack.title}
            </h1>
            <p className="text-ink-muted mt-1.5 text-base">{currentTrack.artist}</p>
            <p className="text-ink-subtle mt-0.5 text-sm">
              {currentTrack.album}
              {currentTrack.year ? ` · ${currentTrack.year}` : ''}
              {currentTrack.genre ? ` · ${currentTrack.genre}` : ''}
            </p>
          </div>

          <SeekBar currentTime={currentTime} duration={duration} onSeek={seek} className="mt-6" />

          {/* --- Transport --- */}
          <div className="mt-4 flex items-center justify-center gap-2 sm:gap-4">
            <IconButton
              label={shuffle ? 'Shuffle on — click to turn off' : 'Shuffle off — click to turn on'}
              onClick={toggleShuffle}
              active={shuffle}
            >
              <Shuffle className="size-5" aria-hidden="true" />
            </IconButton>

            <IconButton label="Previous track" onClick={previous} size="lg">
              <SkipBack className="size-7 fill-current" aria-hidden="true" />
            </IconButton>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className={clsx(
                'bg-accent text-accent-ink grid size-16 place-items-center rounded-full shadow-lg transition-transform',
                'hover:scale-105 active:scale-95',
              )}
            >
              {isLoading ? (
                <span
                  className="border-accent-ink/40 border-t-accent-ink size-6 animate-spin rounded-full border-2"
                  aria-hidden="true"
                />
              ) : isPlaying ? (
                <Pause className="size-7 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-7 translate-x-0.5 fill-current" aria-hidden="true" />
              )}
            </button>

            <IconButton label="Next track" onClick={next} size="lg">
              <SkipForward className="size-7 fill-current" aria-hidden="true" />
            </IconButton>

            <IconButton label={repeatLabel} onClick={cycleRepeat} active={repeat !== 'off'}>
              {repeat === 'one' ? (
                <Repeat1 className="size-5" aria-hidden="true" />
              ) : (
                <Repeat className="size-5" aria-hidden="true" />
              )}
            </IconButton>
          </div>

          {/* --- Secondary controls --- */}
          <div className="mt-6 flex items-center justify-center gap-3">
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
              className="slider w-32"
            />
            <IconButton
              label="Add this song to a playlist"
              onClick={() => setAddingToPlaylist(true)}
              size="sm"
            >
              <ListPlus className="size-4" aria-hidden="true" />
            </IconButton>
          </div>

          <p className="text-ink-subtle mt-6 text-center text-xs">
            {currentTrack.fileName} · {formatBytes(currentTrack.fileSize)}
          </p>
        </div>
      </section>

      {/* --- Collapsible queue --- */}
      <section
        aria-label="Up next"
        className="bg-surface rounded-card flex min-w-0 flex-col lg:w-88 lg:shrink-0 lg:self-start"
      >
        <div className="border-line flex items-center gap-2 border-b px-3 py-2.5">
          <button
            type="button"
            onClick={() => setQueueOpen((open) => !open)}
            aria-expanded={queueOpen}
            aria-controls="now-playing-queue"
            className="text-ink flex flex-1 items-center gap-2 text-sm font-semibold"
          >
            <ChevronDown
              className={clsx('size-4 transition-transform', queueOpen ? 'rotate-0' : '-rotate-90')}
              aria-hidden="true"
            />
            Queue
            {upcomingCount > 0 ? (
              <span className="text-ink-subtle font-normal">{upcomingCount} up next</span>
            ) : null}
          </button>
          {upcomingCount > 0 ? (
            <button
              type="button"
              onClick={() => {
                clearQueue()
                toast.success('Cleared the queue')
              }}
              className="text-ink-muted hover:text-ink px-2 py-1 text-xs"
            >
              Clear
            </button>
          ) : null}
        </div>

        <div
          id="now-playing-queue"
          hidden={!queueOpen}
          className="scroll-area max-h-[28rem] overflow-y-auto px-2 py-3 lg:max-h-[32rem]"
        >
          {/* The page header above already shows what's playing. */}
          <QueueList showNowPlaying={false} active={queueOpen} />
        </div>
      </section>

      <AddToPlaylistDialog
        open={addingToPlaylist}
        trackIds={[currentTrack.id]}
        onClose={() => setAddingToPlaylist(false)}
      />
    </div>
  )
}
