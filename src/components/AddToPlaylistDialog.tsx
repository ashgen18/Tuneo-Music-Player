import { Check, ListMusic, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from './Button'
import { Modal } from './Modal'
import { addTracksToPlaylist, createPlaylist, toUserMessage } from '../db/indexedDb'
import { usePlaylists } from '../hooks/useIndexedDb'

export interface AddToPlaylistDialogProps {
  open: boolean
  onClose: () => void
  /** Tracks to add; empty closes the dialog as a no-op. */
  trackIds: string[]
}

export function AddToPlaylistDialog({ open, onClose, trackIds }: AddToPlaylistDialogProps) {
  const playlists = usePlaylists()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const count = trackIds.length
  const noun = `${count} ${count === 1 ? 'song' : 'songs'}`

  const close = () => {
    setCreating(false)
    setName('')
    onClose()
  }

  const addTo = async (playlistId: string, playlistName: string) => {
    setBusy(true)
    try {
      const added = await addTracksToPlaylist(playlistId, trackIds)
      if (added === 0) {
        toast.info(`Already in "${playlistName}"`)
      } else {
        toast.success(`Added ${added} ${added === 1 ? 'song' : 'songs'} to "${playlistName}"`)
      }
      close()
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const createAndAdd = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setBusy(true)
    try {
      const playlist = await createPlaylist(trimmed, trackIds)
      toast.success(`Created "${playlist.name}" with ${noun}`)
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
      title="Add to playlist"
      description={`${noun} will be added to the playlist you pick.`}
    >
      {creating ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void createAndAdd()
          }}
          className="flex flex-col gap-3"
        >
          <label className="text-ink-muted text-sm font-medium" htmlFor="new-playlist-name">
            Playlist name
          </label>
          <input
            id="new-playlist-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Late night drive"
            maxLength={80}
            autoFocus
            className="bg-canvas border-line text-ink focus:border-accent h-10 rounded-lg border px-3 text-sm focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Back
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
              Create and add
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="hover:bg-surface-hover flex items-center gap-3 rounded-lg px-2 py-2.5 text-left"
          >
            <span className="bg-accent/15 text-accent grid size-10 shrink-0 place-items-center rounded-lg">
              <Plus className="size-5" aria-hidden="true" />
            </span>
            <span className="text-ink text-sm font-medium">New playlist</span>
          </button>

          {playlists === undefined ? (
            <p className="text-ink-muted px-2 py-4 text-sm">Loading playlists…</p>
          ) : playlists.length === 0 ? (
            <p className="text-ink-muted px-2 py-4 text-sm">
              You don't have any playlists yet. Create your first one above.
            </p>
          ) : (
            <ul className="scroll-area max-h-72 overflow-y-auto">
              {playlists.map((playlist) => {
                const already = trackIds.every((id) => playlist.trackIds.includes(id))
                return (
                  <li key={playlist.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void addTo(playlist.id, playlist.name)}
                      className="hover:bg-surface-hover flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left disabled:opacity-50"
                    >
                      <span className="bg-surface-hover text-ink-subtle grid size-10 shrink-0 place-items-center rounded-lg">
                        <ListMusic className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="text-ink block truncate text-sm font-medium">
                          {playlist.name}
                        </span>
                        <span className="text-ink-muted block text-xs">
                          {playlist.trackIds.length}{' '}
                          {playlist.trackIds.length === 1 ? 'song' : 'songs'}
                        </span>
                      </span>
                      {already && count > 0 ? (
                        <Check className="text-accent size-4 shrink-0" aria-label="Already added" />
                      ) : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </Modal>
  )
}
