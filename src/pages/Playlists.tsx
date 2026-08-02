import { ListMusic, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Modal } from '../components/Modal'
import { PlaylistCard } from '../components/PlaylistCard'
import { TopBar } from '../components/TopBar'
import { createPlaylist, toUserMessage } from '../db/indexedDb'
import { usePlaylists } from '../hooks/useIndexedDb'
import { usePlayer } from '../hooks/usePlayer'
import type { Playlist } from '../types'

export default function Playlists() {
  const playlists = usePlaylists()
  const { playTracks } = usePlayer()
  const navigate = useNavigate()

  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setBusy(true)
    try {
      const playlist = await createPlaylist(trimmed)
      setCreating(false)
      setName('')
      toast.success(`Created "${playlist.name}"`)
      void navigate(`/playlists/${playlist.id}`)
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const play = (playlist: Playlist) => {
    if (playlist.trackIds.length === 0) return
    playTracks(playlist.trackIds, 0)
    toast.success(`Playing "${playlist.name}"`)
  }

  const count = playlists?.length ?? 0

  return (
    <>
      <TopBar
        title="Playlists"
        subtitle={
          playlists === undefined
            ? 'Loading…'
            : `${count} ${count === 1 ? 'playlist' : 'playlists'}`
        }
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New playlist
          </Button>
        }
      />

      <div className="px-4 pb-8 sm:px-6">
        {playlists === undefined ? (
          <p className="text-ink-muted py-12 text-center text-sm">Loading playlists…</p>
        ) : count === 0 ? (
          <EmptyState
            icon={<ListMusic className="size-7" aria-hidden="true" />}
            title="No playlists yet"
            description="Group your songs into playlists for different moods, workouts or road trips. Drag to reorder them any way you like."
            action={
              <Button variant="primary" size="lg" onClick={() => setCreating(true)}>
                Create a playlist
              </Button>
            }
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <PlaylistCard playlist={playlist} onPlay={play} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="New playlist"
        description="Give it a name — you can add songs from your library next."
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
          className="flex flex-col gap-3"
        >
          <label htmlFor="playlist-name" className="text-ink-muted text-sm font-medium">
            Playlist name
          </label>
          <input
            id="playlist-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Morning coffee"
            maxLength={80}
            autoFocus
            className="bg-canvas border-line text-ink focus:border-accent h-10 rounded-lg border px-3 text-sm focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
              Create
            </Button>
          </div>
        </form>
      </Modal>
    </>
  )
}
