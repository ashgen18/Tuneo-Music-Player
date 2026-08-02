/**
 * The library: search, filter, sort, multi-select and bulk actions.
 */

import { ListPlus, Music2, Play, Shuffle, Trash2, X } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AddToPlaylistDialog } from '../components/AddToPlaylistDialog'
import { Button, LinkButton } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { SearchBar } from '../components/SearchBar'
import { SongList } from '../components/SongList'
import { TopBar } from '../components/TopBar'
import { deleteTracks, toUserMessage } from '../db/indexedDb'
import {
  useFilteredTracks,
  useTrackFacets,
  useTracks,
  type TrackFilter,
} from '../hooks/useIndexedDb'
import { usePlayer } from '../hooks/usePlayer'
import type { SortKey, Track } from '../types'

const SORT_OPTIONS: { value: `${SortKey}:${'asc' | 'desc'}`; label: string }[] = [
  { value: 'createdAt:desc', label: 'Recently added' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'title:asc', label: 'Title A–Z' },
  { value: 'title:desc', label: 'Title Z–A' },
  { value: 'artist:asc', label: 'Artist A–Z' },
  { value: 'album:asc', label: 'Album A–Z' },
  { value: 'duration:desc', label: 'Longest first' },
  { value: 'duration:asc', label: 'Shortest first' },
]

export default function Songs() {
  const tracks = useTracks()
  const { playTracks, addToQueue, queueNext, togglePlay, currentTrack, isPlaying, dropFromQueue } =
    usePlayer()

  const [search, setSearch] = useState('')
  const [artist, setArtist] = useState('')
  const [album, setAlbum] = useState('')
  const [sort, setSort] = useState<(typeof SORT_OPTIONS)[number]['value']>('createdAt:desc')
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [playlistDialogFor, setPlaylistDialogFor] = useState<string[] | null>(null)
  // Anchor for shift-click range selection.
  const lastClickedIndex = useRef<number | null>(null)

  const facets = useTrackFacets(tracks)

  const filter = useMemo<TrackFilter>(() => {
    const [sortKey, sortDirection] = sort.split(':') as [SortKey, 'asc' | 'desc']
    return {
      search,
      artist: artist || undefined,
      album: album || undefined,
      sortKey,
      sortDirection,
    }
  }, [search, artist, album, sort])

  const visible = useFilteredTracks(tracks, filter)
  const visibleIds = useMemo(() => visible.map((t) => t.id), [visible])

  const toggleSelect = useCallback(
    (track: Track, index: number, shiftKey: boolean) => {
      setSelected((previous) => {
        const next = new Set(previous)
        const anchor = lastClickedIndex.current

        if (shiftKey && anchor !== null) {
          const [from, to] = anchor < index ? [anchor, index] : [index, anchor]
          for (let i = from; i <= to; i++) {
            const id = visibleIds[i]
            if (id) next.add(id)
          }
        } else if (next.has(track.id)) {
          next.delete(track.id)
        } else {
          next.add(track.id)
        }

        lastClickedIndex.current = index
        return next
      })
    },
    [visibleIds],
  )

  const clearSelection = useCallback(() => {
    setSelected(new Set())
    lastClickedIndex.current = null
  }, [])

  const selectedIds = useMemo(
    () => visibleIds.filter((id) => selected.has(id)),
    [visibleIds, selected],
  )

  const handlePlay = useCallback(
    (track: Track, index: number) => {
      // Clicking the row that is already playing acts as play/pause rather than
      // restarting it, which is what the row's label promises.
      if (currentTrack?.id === track.id) togglePlay()
      else playTracks(visibleIds, index)
    },
    [currentTrack?.id, playTracks, togglePlay, visibleIds],
  )

  const handleDelete = useCallback(
    async (ids: string[], describe: string) => {
      if (ids.length === 0) return
      const confirmed = window.confirm(
        `Delete ${describe}? The audio is removed from this browser and cannot be recovered without re-importing.`,
      )
      if (!confirmed) return
      try {
        dropFromQueue(ids)
        await deleteTracks(ids)
        setSelected(new Set())
        toast.success(`Deleted ${describe}`)
      } catch (error) {
        toast.error(toUserMessage(error))
      }
    },
    [dropFromQueue],
  )

  const total = tracks?.length ?? 0
  const hasFilters = Boolean(search || artist || album)

  return (
    <>
      <TopBar
        title="All songs"
        subtitle={
          tracks === undefined
            ? 'Loading your library…'
            : `${total} ${total === 1 ? 'song' : 'songs'} stored on this device`
        }
        actions={
          total > 0 ? (
            <>
              <Button
                variant="primary"
                onClick={() => playTracks(visibleIds, 0)}
                disabled={visibleIds.length === 0}
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                Play all
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  if (visibleIds.length === 0) return
                  playTracks(visibleIds, Math.floor(Math.random() * visibleIds.length))
                  toast.info('Shuffling your library')
                }}
                disabled={visibleIds.length === 0}
                className="max-sm:hidden"
              >
                <Shuffle className="size-4" aria-hidden="true" />
                Shuffle
              </Button>
            </>
          ) : null
        }
      >
        {total > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search title, artist, album or genre"
              label="Search your library"
              resultCount={visible.length}
              className="min-w-56 flex-1"
            />

            <FilterSelect
              label="Artist"
              value={artist}
              onChange={setArtist}
              options={facets.artists}
              allLabel="All artists"
            />
            <FilterSelect
              label="Album"
              value={album}
              onChange={setAlbum}
              options={facets.albums}
              allLabel="All albums"
            />

            <label className="sr-only" htmlFor="sort-tracks">
              Sort songs
            </label>
            <select
              id="sort-tracks"
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              className="bg-surface border-line text-ink h-10 rounded-full border px-3 text-sm"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {hasFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('')
                  setArtist('')
                  setAlbum('')
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset
              </Button>
            ) : null}
          </div>
        ) : null}
      </TopBar>

      {/* Bulk action bar, shown only while a selection exists. */}
      {selectedIds.length > 0 ? (
        <div
          role="toolbar"
          aria-label="Actions for selected songs"
          className="bg-accent/12 border-accent/25 sticky top-[8.5rem] z-10 mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 sm:mx-6"
        >
          <span className="text-ink mr-1 text-sm font-medium">{selectedIds.length} selected</span>
          <Button size="sm" variant="primary" onClick={() => playTracks(selectedIds, 0)}>
            <Play className="size-3.5 fill-current" aria-hidden="true" />
            Play
          </Button>
          <Button
            size="sm"
            onClick={() => {
              addToQueue(selectedIds)
              toast.success(`Queued ${selectedIds.length} songs`)
            }}
          >
            <ListPlus className="size-3.5" aria-hidden="true" />
            Add to queue
          </Button>
          <Button size="sm" onClick={() => setPlaylistDialogFor(selectedIds)}>
            Add to playlist
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              void handleDelete(
                selectedIds,
                `${selectedIds.length} ${selectedIds.length === 1 ? 'song' : 'songs'}`,
              )
            }
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={clearSelection} className="ml-auto">
            Clear selection
          </Button>
        </div>
      ) : null}

      <div className="px-2 pb-8 sm:px-4">
        {tracks === undefined ? (
          <p className="text-ink-muted px-4 py-12 text-center text-sm">Reading your library…</p>
        ) : total === 0 ? (
          <EmptyState
            icon={<Music2 className="size-7" aria-hidden="true" />}
            title="Your library is empty"
            description="Import a few MP3s and they'll live right here in your browser — playable offline, on this device only."
            action={
              <LinkButton to="/upload" variant="primary" size="lg">
                Import your first songs
              </LinkButton>
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Music2 className="size-7" aria-hidden="true" />}
            title="No songs match"
            description="Try a different search term, or reset the artist and album filters."
            action={
              <Button
                onClick={() => {
                  setSearch('')
                  setArtist('')
                  setAlbum('')
                }}
              >
                Reset filters
              </Button>
            }
          />
        ) : (
          <SongList
            label="All songs"
            tracks={visible}
            currentTrackId={currentTrack?.id ?? null}
            isPlaying={isPlaying}
            selectedIds={selected}
            onToggleSelect={toggleSelect}
            onPlay={handlePlay}
            onQueueNext={(track) => {
              queueNext([track.id])
              toast.success(`"${track.title}" plays next`)
            }}
            onAddToQueue={(track) => {
              addToQueue([track.id])
              toast.success(`Added "${track.title}" to the queue`)
            }}
            onAddToPlaylist={(track) => setPlaylistDialogFor([track.id])}
            onRemove={(track) => void handleDelete([track.id], `"${track.title}"`)}
          />
        )}
      </div>

      <AddToPlaylistDialog
        open={playlistDialogFor !== null}
        trackIds={playlistDialogFor ?? []}
        onClose={() => setPlaylistDialogFor(null)}
      />
    </>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: string[]
  allLabel: string
}) {
  if (options.length < 2) return null

  return (
    <>
      <label className="sr-only" htmlFor={`filter-${label}`}>
        {label}
      </label>
      <select
        id={`filter-${label}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface border-line text-ink h-10 max-w-40 rounded-full border px-3 text-sm max-sm:hidden"
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </>
  )
}
