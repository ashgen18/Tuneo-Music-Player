import {
  ArrowLeft,
  ImagePlus,
  ImageOff,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Artwork } from '../components/Artwork'
import { Button, IconButton } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Modal } from '../components/Modal'
import { PlaylistArtwork } from '../components/PlaylistArtwork'
import { SearchBar } from '../components/SearchBar'
import { SongRow } from '../components/SongList'
import { SortableList } from '../components/SortableList'
import {
  clearPlaylistArtwork,
  deletePlaylist,
  removeTrackFromPlaylist,
  renamePlaylist,
  setPlaylistArtwork,
  setPlaylistTrackIds,
  toUserMessage,
} from '../db/indexedDb'
import { usePlaylist, useTracks, useTracksByIds } from '../hooks/useIndexedDb'
import { usePlayer } from '../hooks/usePlayer'
import { formatTime } from '../lib/audio'
import type { Track } from '../types'

/** Keep playlist covers small enough for IndexedDB; anything bigger is almost certainly a photo dump. */
const MAX_COVER_BYTES = 8 * 1024 * 1024

export default function PlaylistDetail() {
  const { playlistId } = useParams<{ playlistId: string }>()
  const playlist = usePlaylist(playlistId)
  const navigate = useNavigate()
  const { playTracks, addToQueue, queueNext, togglePlay, currentTrack, isPlaying } = usePlayer()

  const [search, setSearch] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [addingSongs, setAddingSongs] = useState(false)
  const coverInputRef = useRef<HTMLInputElement>(null)

  const trackIds = useMemo(() => playlist?.trackIds ?? [], [playlist])
  const loadedTracks = useTracksByIds(trackIds)

  // Preserve the playlist's own ordering, which `bulkGet` does not guarantee
  // to survive once missing tracks are filtered out.
  const trackMap = useMemo(() => {
    const map = new Map<string, Track>()
    for (const track of loadedTracks ?? []) map.set(track.id, track)
    return map
  }, [loadedTracks])

  const orderedTracks = useMemo(
    () => trackIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)),
    [trackIds, trackMap],
  )

  const needle = search.trim().toLowerCase()
  const visibleTracks = useMemo(
    () =>
      needle
        ? orderedTracks.filter(
            (track) =>
              track.title.toLowerCase().includes(needle) ||
              track.artist.toLowerCase().includes(needle) ||
              track.album.toLowerCase().includes(needle),
          )
        : orderedTracks,
    [orderedTracks, needle],
  )

  const playableIds = useMemo(() => orderedTracks.map((t) => t.id), [orderedTracks])
  const totalDuration = orderedTracks.reduce((sum, track) => sum + track.duration, 0)

  if (playlist === null) {
    return (
      <div className="grid h-full place-items-center px-6 py-24 text-center">
        <div>
          <p className="text-ink text-xl font-semibold">Playlist not found</p>
          <p className="text-ink-muted mt-2 text-sm">
            It may have been deleted.{' '}
            <Link to="/playlists" className="text-accent underline underline-offset-2">
              Back to playlists
            </Link>
          </p>
        </div>
      </div>
    )
  }

  if (playlist === undefined) {
    return <p className="text-ink-muted py-16 text-center text-sm">Loading playlist…</p>
  }

  /**
   * Always starts from the full playlist, so playing a song found through the
   * search box still queues the rest of the playlist behind it.
   */
  const playFrom = (track: Track) => {
    if (currentTrack?.id === track.id) togglePlay()
    else playTracks(playableIds, Math.max(0, playableIds.indexOf(track.id)))
  }

  const reorder = async (from: number, to: number) => {
    const next = trackIds.slice()
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
    try {
      await setPlaylistTrackIds(playlist.id, next)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  const remove = async (track: Track) => {
    // Snapshot before the write so undo restores the exact previous order,
    // not just an append at the end.
    const before = trackIds.slice()
    try {
      await removeTrackFromPlaylist(playlist.id, track.id)
      toast.success(`Removed "${track.title}"`, {
        action: {
          label: 'Undo',
          onClick: () => void setPlaylistTrackIds(playlist.id, before),
        },
      })
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  const rename = async () => {
    const trimmed = draftName.trim()
    if (!trimmed) return
    try {
      await renamePlaylist(playlist.id, trimmed)
      setRenaming(false)
      toast.success('Playlist renamed')
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  const destroy = async () => {
    if (!window.confirm(`Delete the playlist "${playlist.name}"? Your songs are not affected.`)) {
      return
    }
    await deletePlaylist(playlist.id)
    toast.success(`Deleted "${playlist.name}"`)
    void navigate('/playlists')
  }

  const onCoverPicked = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Pick an image file (JPEG, PNG, WebP, …).')
      return
    }
    if (file.size > MAX_COVER_BYTES) {
      toast.error('That image is too large', {
        description: 'Playlist covers must be 8 MB or smaller.',
      })
      return
    }
    try {
      await setPlaylistArtwork(playlist.id, file)
      toast.success('Playlist cover updated')
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  const removeCover = async () => {
    try {
      await clearPlaylistArtwork(playlist.id)
      toast.success('Playlist cover removed')
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  return (
    <>
      {/* --- Header --- */}
      <header className="from-accent/20 bg-gradient-to-b to-transparent px-4 pt-4 pb-6 sm:px-6 sm:pt-6">
        <Link
          to="/playlists"
          className="text-ink-muted hover:text-ink mb-4 inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          All playlists
        </Link>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
          <div className="bg-surface relative size-36 shrink-0 overflow-hidden rounded-xl shadow-xl sm:size-48">
            <PlaylistArtwork
              playlist={playlist}
              tracks={orderedTracks.slice(0, 4)}
              className="absolute inset-0"
              large
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-ink-muted text-xs font-semibold tracking-wider uppercase">
              Playlist
            </p>
            <h1 className="text-ink mt-1 text-3xl font-bold tracking-tight break-words sm:text-4xl">
              {playlist.name}
            </h1>
            <p className="text-ink-muted mt-2 text-sm">
              {orderedTracks.length} {orderedTracks.length === 1 ? 'song' : 'songs'}
              {totalDuration > 0 ? ` · ${formatTime(totalDuration)}` : ''}
              {trackIds.length !== orderedTracks.length ? (
                <span className="text-danger">
                  {' '}
                  · {trackIds.length - orderedTracks.length} missing from your library
                </span>
              ) : null}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                onClick={() => playTracks(playableIds, 0)}
                disabled={playableIds.length === 0}
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                Play
              </Button>
              <Button
                onClick={() => {
                  if (playableIds.length === 0) return
                  playTracks(playableIds, Math.floor(Math.random() * playableIds.length))
                }}
                disabled={playableIds.length === 0}
              >
                <Shuffle className="size-4" aria-hidden="true" />
                Shuffle
              </Button>
              <Button onClick={() => setAddingSongs(true)}>
                <Plus className="size-4" aria-hidden="true" />
                Add songs
              </Button>
              <Button onClick={() => coverInputRef.current?.click()}>
                <ImagePlus className="size-4" aria-hidden="true" />
                {playlist.artworkBlobId ? 'Change cover' : 'Set cover'}
              </Button>
              {playlist.artworkBlobId ? (
                <IconButton label="Remove playlist cover" onClick={() => void removeCover()}>
                  <ImageOff className="size-4" aria-hidden="true" />
                </IconButton>
              ) : null}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  void onCoverPicked(file)
                  event.target.value = ''
                }}
              />
              <IconButton
                label="Rename playlist"
                onClick={() => {
                  setDraftName(playlist.name)
                  setRenaming(true)
                }}
              >
                <Pencil className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton
                label="Delete playlist"
                onClick={() => void destroy()}
                className="hover:text-danger"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        </div>
      </header>

      {/* --- Tracks --- */}
      <div className="px-2 pb-8 sm:px-4">
        {loadedTracks === undefined && trackIds.length > 0 ? (
          // Without this the empty state would flash before the query resolves.
          <p className="text-ink-muted py-12 text-center text-sm">Loading songs…</p>
        ) : orderedTracks.length === 0 ? (
          <EmptyState
            icon={<ListMusic className="size-7" aria-hidden="true" />}
            title="This playlist is empty"
            description="Add songs from your library, then drag them into whatever order you want."
            action={
              <Button variant="primary" size="lg" onClick={() => setAddingSongs(true)}>
                Add songs
              </Button>
            }
          />
        ) : (
          <>
            <div className="px-2 pb-2 sm:px-3">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search in this playlist"
                label="Search in this playlist"
                resultCount={visibleTracks.length}
                className="max-w-sm"
              />
              {needle ? (
                <p className="text-ink-subtle mt-2 text-xs">
                  Clear the search to drag songs into a new order.
                </p>
              ) : null}
            </div>

            {needle ? (
              <ul>
                {visibleTracks.map((track, index) => (
                  <li key={track.id}>
                    <SongRow
                      track={track}
                      index={index}
                      isCurrent={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      onPlay={() => playFrom(track)}
                      onQueueNext={() => {
                        queueNext([track.id])
                        toast.success(`"${track.title}" plays next`)
                      }}
                      onAddToQueue={() => {
                        addToQueue([track.id])
                        toast.success(`Added "${track.title}" to the queue`)
                      }}
                      onRemove={() => void remove(track)}
                      removeLabel="Remove from playlist"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <SortableList
                ids={playableIds}
                onReorder={(from, to) => void reorder(from, to)}
                describe={(id) => trackMap.get(id)?.title ?? 'track'}
                className="flex flex-col"
              >
                {(id, index, { handleProps, isDragging }) => {
                  const track = trackMap.get(id)
                  if (!track) return null
                  return (
                    <div className={isDragging ? 'bg-surface rounded-lg shadow-lg' : undefined}>
                      <SongRow
                        track={track}
                        index={index}
                        isCurrent={currentTrack?.id === track.id}
                        isPlaying={isPlaying}
                        dragHandle={handleProps}
                        onPlay={() => playFrom(track)}
                        onQueueNext={() => {
                          queueNext([track.id])
                          toast.success(`"${track.title}" plays next`)
                        }}
                        onAddToQueue={() => {
                          addToQueue([track.id])
                          toast.success(`Added "${track.title}" to the queue`)
                        }}
                        onRemove={() => void remove(track)}
                        removeLabel="Remove from playlist"
                      />
                    </div>
                  )
                }}
              </SortableList>
            )}
          </>
        )}
      </div>

      <Modal
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Rename playlist"
        description="Pick a new name for this playlist."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void rename()
          }}
          className="flex flex-col gap-3"
        >
          <label htmlFor="rename-playlist" className="text-ink-muted text-sm font-medium">
            Playlist name
          </label>
          <input
            id="rename-playlist"
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            maxLength={80}
            autoFocus
            className="bg-canvas border-line text-ink focus:border-accent h-10 rounded-lg border px-3 text-sm focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!draftName.trim()}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <AddSongsDialog
        open={addingSongs}
        onClose={() => setAddingSongs(false)}
        playlistId={playlist.id}
        playlistName={playlist.name}
        existingIds={trackIds}
      />
    </>
  )
}

/** Picker for adding library tracks that are not already in the playlist. */
function AddSongsDialog({
  open,
  onClose,
  playlistId,
  playlistName,
  existingIds,
}: {
  open: boolean
  onClose: () => void
  playlistId: string
  playlistName: string
  existingIds: string[]
}) {
  const tracks = useTracks()
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const present = useMemo(() => new Set(existingIds), [existingIds])
  const needle = search.trim().toLowerCase()

  const candidates = useMemo(
    () =>
      (tracks ?? [])
        .filter((track) => !present.has(track.id))
        .filter(
          (track) =>
            !needle ||
            track.title.toLowerCase().includes(needle) ||
            track.artist.toLowerCase().includes(needle) ||
            track.album.toLowerCase().includes(needle),
        ),
    [tracks, present, needle],
  )

  const close = () => {
    setPicked(new Set())
    setSearch('')
    onClose()
  }

  const confirm = async () => {
    if (picked.size === 0) return
    setBusy(true)
    try {
      // Preserve the order shown in the list rather than Set insertion order.
      const ordered = candidates.filter((track) => picked.has(track.id)).map((track) => track.id)
      await setPlaylistTrackIds(playlistId, existingIds.concat(ordered))
      toast.success(`Added ${ordered.length} ${ordered.length === 1 ? 'song' : 'songs'}`)
      close()
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Add songs to "${playlistName}"`}
      description="Only songs that aren't already in this playlist are listed."
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void confirm()}
            disabled={picked.size === 0 || busy}
          >
            Add {picked.size > 0 ? picked.size : ''} {picked.size === 1 ? 'song' : 'songs'}
          </Button>
        </>
      }
    >
      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search your library"
        label="Search songs to add"
        resultCount={candidates.length}
        className="mb-3"
      />

      {candidates.length === 0 ? (
        <p className="text-ink-muted py-6 text-center text-sm">
          {tracks && tracks.length === 0
            ? 'Your library is empty — import some songs first.'
            : 'Every matching song is already in this playlist.'}
        </p>
      ) : (
        <ul className="scroll-area max-h-80 overflow-y-auto">
          {candidates.map((track) => {
            const checked = picked.has(track.id)
            return (
              <li key={track.id}>
                <label className="hover:bg-surface-hover flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setPicked((previous) => {
                        const next = new Set(previous)
                        if (next.has(track.id)) next.delete(track.id)
                        else next.add(track.id)
                        return next
                      })
                    }
                    className="accent-accent size-4 shrink-0"
                  />
                  <Artwork
                    blobId={track.artworkBlobId}
                    seed={`${track.album}|${track.artist}`}
                    label={track.album}
                    className="size-9 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="text-ink block truncate text-sm">{track.title}</span>
                    <span className="text-ink-muted block truncate text-xs">{track.artist}</span>
                  </span>
                  <span className="text-ink-subtle shrink-0 text-xs tabular-nums">
                    {formatTime(track.duration)}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
