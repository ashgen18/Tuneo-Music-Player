/**
 * The queue's contents: what's playing, what's next, and drag-to-reorder.
 * Rendered inside the docked drawer and again on the Now Playing screen.
 */

import { clsx } from 'clsx'
import { GripVertical, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { Artwork } from './Artwork'
import { IconButton } from './Button'
import { SortableList } from './SortableList'
import { usePlayer } from '../hooks/usePlayer'
import { useTracksByIds } from '../hooks/useIndexedDb'
import { formatTime } from '../lib/audio'
import type { Track } from '../types'

export interface QueueListProps {
  /** Skip the "Now playing" block where the surrounding page already shows it. */
  showNowPlaying?: boolean
  /** Pass `false` while collapsed so a long queue is not fetched needlessly. */
  active?: boolean
  className?: string
}

export function QueueList({ showNowPlaying = true, active = true, className }: QueueListProps) {
  const { queue, currentTrack, moveInQueue, removeFromQueue, jumpTo } = usePlayer()

  const visibleIds = useMemo(
    () => (active ? Array.from(new Set(queue.ids)) : []),
    [active, queue.ids],
  )
  const tracks = useTracksByIds(visibleIds)
  // Distinguishes "still reading from IndexedDB" from "this track is gone", so
  // a slow query never renders as a list of missing tracks.
  const loading = tracks === undefined

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>()
    for (const track of tracks ?? []) map.set(track.id, track)
    return map
  }, [tracks])

  const upcomingOffset = queue.index + 1
  const upcoming = queue.ids.slice(upcomingOffset)

  // dnd-kit requires unique ids and a queue may hold the same track twice, so
  // the absolute position is folded into the key.
  const sortableIds = useMemo(
    () => upcoming.map((id, i) => `${upcomingOffset + i}:${id}`),
    [upcoming, upcomingOffset],
  )

  return (
    <div className={className}>
      {showNowPlaying && currentTrack ? (
        <>
          <h3 className="text-ink-subtle px-2 pb-2 text-[11px] font-semibold tracking-wider uppercase">
            Now playing
          </h3>
          <div className="bg-accent/10 mb-4 flex items-center gap-3 rounded-lg px-2 py-2">
            <Artwork
              blobId={currentTrack.artworkBlobId}
              seed={`${currentTrack.album}|${currentTrack.artist}`}
              label={currentTrack.album}
              className="size-10 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-accent truncate text-sm font-medium">{currentTrack.title}</p>
              <p className="text-ink-muted truncate text-xs">{currentTrack.artist}</p>
            </div>
            <span className="text-ink-subtle shrink-0 text-xs tabular-nums">
              {formatTime(currentTrack.duration)}
            </span>
          </div>
        </>
      ) : null}

      <h3 className="text-ink-subtle px-2 pb-2 text-[11px] font-semibold tracking-wider uppercase">
        Next up
      </h3>

      {upcoming.length === 0 ? (
        <p className="text-ink-muted px-2 py-6 text-center text-sm">
          {currentTrack
            ? 'Nothing queued after this track.'
            : 'Your queue is empty. Play something from your library to get started.'}
        </p>
      ) : (
        <SortableList
          ids={sortableIds}
          onReorder={(from, to) => moveInQueue(upcomingOffset + from, upcomingOffset + to)}
          describe={(id) => trackMap.get(id.slice(id.indexOf(':') + 1))?.title ?? 'track'}
          className="flex flex-col"
        >
          {(sortableId, relativeIndex, { handleProps, isDragging }) => {
            const trackId = sortableId.slice(sortableId.indexOf(':') + 1)
            const absoluteIndex = upcomingOffset + relativeIndex
            const track = trackMap.get(trackId)
            const name = track?.title ?? (loading ? 'track' : 'unavailable track')

            return (
              <div
                className={clsx(
                  'group hover:bg-surface-hover flex items-center gap-2 rounded-lg px-2 py-1.5',
                  isDragging && 'bg-surface-hover shadow-lg',
                )}
              >
                <button
                  {...handleProps}
                  type="button"
                  aria-label={`Reorder ${name}`}
                  className="text-ink-subtle hover:text-ink grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded active:cursor-grabbing"
                >
                  <GripVertical className="size-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => jumpTo(absoluteIndex)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  aria-label={`Play ${name} now`}
                >
                  {track ? (
                    <Artwork
                      blobId={track.artworkBlobId}
                      seed={`${track.album}|${track.artist}`}
                      label={track.album}
                      className="size-9 shrink-0"
                    />
                  ) : (
                    <span
                      className={clsx(
                        'bg-surface-hover size-9 shrink-0 rounded-md',
                        loading && 'animate-pulse',
                      )}
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    {track ? (
                      <>
                        <span className="text-ink block truncate text-sm">{track.title}</span>
                        <span className="text-ink-muted block truncate text-xs">
                          {track.artist}
                        </span>
                      </>
                    ) : loading ? (
                      <span className="bg-surface-hover block h-3 w-32 animate-pulse rounded" />
                    ) : (
                      <>
                        <span className="text-ink block truncate text-sm">Unavailable track</span>
                        <span className="text-ink-muted block truncate text-xs">
                          Missing from library
                        </span>
                      </>
                    )}
                  </span>
                  {track ? (
                    <span className="text-ink-subtle shrink-0 text-xs tabular-nums">
                      {formatTime(track.duration)}
                    </span>
                  ) : null}
                </button>

                <IconButton
                  label={`Remove ${name} from the queue`}
                  size="sm"
                  onClick={() => removeFromQueue(absoluteIndex)}
                  className="hover:text-danger shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-lg:opacity-100"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </IconButton>
              </div>
            )
          }}
        </SortableList>
      )}
    </div>
  )
}
