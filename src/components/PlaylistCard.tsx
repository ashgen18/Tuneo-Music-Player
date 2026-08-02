import { Music4, Play } from 'lucide-react'
import { Link } from 'react-router'
import { Artwork } from './Artwork'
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
      <div className="bg-surface-hover mb-4 aspect-square overflow-hidden rounded-lg">
        {preview && preview.length > 0 ? (
          <div className="grid size-full grid-cols-2 grid-rows-2">
            {Array.from({ length: 4 }, (_, i) => {
              const track = preview[i % preview.length]
              return track ? (
                <Artwork
                  key={i}
                  blobId={track.artworkBlobId}
                  seed={`${track.album}|${track.artist}`}
                  label={track.album}
                  className="size-full"
                  rounded="rounded-none"
                />
              ) : (
                <div key={i} className="bg-surface-hover" />
              )
            })}
          </div>
        ) : (
          <div className="text-ink-subtle grid size-full place-items-center">
            <Music4 className="size-8" aria-hidden="true" />
          </div>
        )}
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
