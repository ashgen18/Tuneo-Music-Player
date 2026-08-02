/**
 * The library list.
 *
 * Rows are memoised because the player provider re-renders ~10x/second while a
 * track plays; without this the whole list would re-render with it.
 */

import { clsx } from 'clsx'
import { GripVertical, ListEnd, ListPlus, Pause, Play, Trash2, Volume2 } from 'lucide-react'
import { memo } from 'react'
import { Artwork } from './Artwork'
import { formatTime, formatTimeSpoken } from '../lib/audio'
import type { Track } from '../types'
import type { DragHandleProps } from './SortableList'

export interface SongRowActions {
  onPlay: (track: Track, index: number) => void
  onQueueNext?: (track: Track) => void
  onAddToQueue?: (track: Track) => void
  onAddToPlaylist?: (track: Track) => void
  onRemove?: (track: Track, index: number) => void
  /** Wording for the remove button; playlists "remove", the library "deletes". */
  removeLabel?: string
}

export interface SongRowProps extends SongRowActions {
  track: Track
  index: number
  isCurrent: boolean
  isPlaying: boolean
  selected?: boolean
  onToggleSelect?: (track: Track, index: number, shiftKey: boolean) => void
  showAlbum?: boolean
  dragHandle?: DragHandleProps
}

export const SongRow = memo(function SongRow({
  track,
  index,
  isCurrent,
  isPlaying,
  selected = false,
  onToggleSelect,
  showAlbum = true,
  dragHandle,
  onPlay,
  onQueueNext,
  onAddToQueue,
  onAddToPlaylist,
  onRemove,
  removeLabel = 'Delete from library',
}: SongRowProps) {
  const playing = isCurrent && isPlaying

  return (
    <div
      className={clsx(
        'group hover:bg-surface-hover relative flex items-center gap-3 rounded-lg px-2 py-2 transition-colors',
        selected && 'bg-accent/10 hover:bg-accent/15',
        isCurrent && 'text-accent',
      )}
    >
      {dragHandle ? (
        <button
          {...dragHandle}
          type="button"
          aria-label={`Reorder ${track.title}`}
          className="text-ink-subtle hover:text-ink relative z-10 hidden size-7 cursor-grab touch-none place-items-center rounded active:cursor-grabbing sm:grid"
        >
          <GripVertical className="size-4" aria-hidden="true" />
        </button>
      ) : null}

      {onToggleSelect ? (
        <input
          type="checkbox"
          checked={selected}
          onChange={(event) =>
            onToggleSelect(track, index, (event.nativeEvent as MouseEvent).shiftKey)
          }
          aria-label={`Select ${track.title}`}
          className="accent-accent relative z-10 size-4 shrink-0 cursor-pointer"
        />
      ) : null}

      {/*
        The whole row is the play button: `::after` has no positioned ancestor
        of its own, so it stretches to fill the row. That keeps the click target
        large while the accessible name stays on a real button rather than a div
        with a role. Siblings that need their own clicks sit at `z-10`.
      */}
      <button
        type="button"
        onClick={() => onPlay(track, index)}
        aria-label={`${playing ? 'Pause' : 'Play'} ${track.title} by ${track.artist}`}
        className="shrink-0 after:absolute after:inset-0 after:content-['']"
      >
        <span className="relative block">
          <Artwork
            blobId={track.artworkBlobId}
            seed={`${track.album}|${track.artist}`}
            label={track.album}
            className="size-11"
          />
          <span
            className={clsx(
              'absolute inset-0 grid place-items-center rounded-md bg-black/55 transition-opacity',
              playing || isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
            )}
          >
            {playing ? (
              <Pause className="size-4 fill-white text-white" aria-hidden="true" />
            ) : (
              <Play className="size-4 fill-white text-white" aria-hidden="true" />
            )}
          </span>
        </span>
      </button>

      <div className="pointer-events-none min-w-0 flex-1">
        <p
          className={clsx('truncate text-sm font-medium', isCurrent ? 'text-accent' : 'text-ink')}
          title={track.title}
        >
          {track.title}
        </p>
        <p className="text-ink-muted truncate text-xs" title={track.artist}>
          {track.artist}
        </p>
      </div>

      {showAlbum ? (
        <p
          className="text-ink-muted pointer-events-none hidden min-w-0 flex-1 truncate text-xs lg:block"
          title={track.album}
        >
          {track.album}
        </p>
      ) : null}

      {isCurrent ? (
        <Volume2 className="text-accent size-4 shrink-0" aria-label="Now playing" />
      ) : null}

      <span
        className="text-ink-subtle pointer-events-none shrink-0 text-xs tabular-nums"
        aria-label={formatTimeSpoken(track.duration)}
      >
        {formatTime(track.duration)}
      </span>

      {/*
        Actions stay in the DOM (so they are reachable by keyboard) but are only
        visible on hover or focus, keeping long lists calm.
      */}
      <div className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
        {onQueueNext ? (
          <RowAction label={`Play ${track.title} next`} onClick={() => onQueueNext(track)}>
            <ListEnd className="size-4" aria-hidden="true" />
          </RowAction>
        ) : null}
        {onAddToQueue ? (
          <RowAction
            label={`Add ${track.title} to the queue`}
            onClick={() => onAddToQueue(track)}
            className="hidden sm:inline-grid"
          >
            <ListPlus className="size-4" aria-hidden="true" />
          </RowAction>
        ) : null}
        {onAddToPlaylist ? (
          <RowAction
            label={`Add ${track.title} to a playlist`}
            onClick={() => onAddToPlaylist(track)}
            className="hidden sm:inline-grid"
          >
            <span aria-hidden="true" className="text-base leading-none">
              +
            </span>
          </RowAction>
        ) : null}
        {onRemove ? (
          <RowAction
            label={`${removeLabel}: ${track.title}`}
            onClick={() => onRemove(track, index)}
            className="hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </RowAction>
        ) : null}
      </div>
    </div>
  )
})

function RowAction({
  label,
  onClick,
  children,
  className,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={clsx(
        'text-ink-subtle hover:text-ink hover:bg-surface relative z-10 inline-grid size-8 place-items-center rounded-full transition-colors',
        className,
      )}
    >
      {children}
    </button>
  )
}

export interface SongListProps extends SongRowActions {
  tracks: Track[]
  currentTrackId: string | null
  isPlaying: boolean
  selectedIds?: ReadonlySet<string>
  onToggleSelect?: (track: Track, index: number, shiftKey: boolean) => void
  showAlbum?: boolean
  /** Accessible name for the list, e.g. "All songs" or a playlist name. */
  label: string
}

export function SongList({
  tracks,
  currentTrackId,
  isPlaying,
  selectedIds,
  onToggleSelect,
  showAlbum = true,
  label,
  ...actions
}: SongListProps) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {tracks.map((track, index) => (
        <li key={track.id}>
          <SongRow
            track={track}
            index={index}
            isCurrent={track.id === currentTrackId}
            isPlaying={isPlaying}
            selected={selectedIds?.has(track.id) ?? false}
            onToggleSelect={onToggleSelect}
            showAlbum={showAlbum}
            {...actions}
          />
        </li>
      ))}
    </ul>
  )
}
