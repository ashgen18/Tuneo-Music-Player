import { Play } from 'lucide-react'
import { Link } from 'react-router'
import { PlaylistArtwork } from './PlaylistArtwork'
import { useTracksByIds } from '../hooks/useIndexedDb'
import { formatTime } from '../lib/audio'
import type { Playlist } from '../types'

export interface PlaylistCardProps {
  playlist: Playlist
  onPlay: (playlist: Playlist) => void
}

export function PlaylistCard({ playlist, onPlay }: PlaylistCardProps) {
  // A 2x2 mosaic needs at most four covers, so only those are loaded.
  const preview = useTracksByIds(playlist.trackIds.slice(0, 4))
  const total = playlist.trackIds.length
  const duration = (preview ?? []).reduce((sum, track) => sum + track.duration, 0)

  return (
    <div className="group bg-surface hover:bg-surface-hover rounded-card relative p-4 transition-colors">
      <div className="bg-surface-hover relative mb-4 aspect-square overflow-hidden rounded-lg">
        <PlaylistArtwork
          playlist={playlist}
          tracks={preview ?? []}
          className="absolute inset-0"
        />
      </div>

      <h3 className="text-ink truncate font-semibold">
        {/* Stretched link: the whole card navigates, without nesting buttons in an anchor. */}
        <Link
          to={`/playlists/${playlist.id}`}
          className="after:absolute after:inset-0 after:content-['']"
        >
          {playlist.name}
        </Link>
      </h3>
      <p className="text-ink-muted mt-0.5 truncate text-xs">
        {total} {total === 1 ? 'song' : 'songs'}
        {duration > 0 && total <= 4 ? ` · ${formatTime(duration)}` : ''}
      </p>

      {total > 0 ? (
        <button
          type="button"
          onClick={() => onPlay(playlist)}
          aria-label={`Play ${playlist.name}`}
          className="bg-accent text-accent-ink absolute right-6 bottom-18 z-10 grid size-11 translate-y-2 place-items-center rounded-full opacity-0 shadow-lg transition-all group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100"
        >
          <Play className="size-5 translate-x-px fill-current" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}
