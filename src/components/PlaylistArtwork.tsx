/**
 * Playlist cover: custom image when set, otherwise a 2×2 mosaic of the first
 * tracks' artwork (or a music-note placeholder when the playlist is empty).
 */

import { ListMusic, Music4 } from 'lucide-react'
import { Artwork } from './Artwork'
import type { Playlist, Track } from '../types'

export interface PlaylistArtworkProps {
  playlist: Playlist
  /** First few tracks — only the first four are used for the mosaic. */
  tracks: Track[]
  className?: string
  /** Larger initials on the detail header. */
  large?: boolean
}

export function PlaylistArtwork({
  playlist,
  tracks,
  className = 'size-full',
  large = false,
}: PlaylistArtworkProps) {
  if (playlist.artworkBlobId) {
    return (
      <Artwork
        blobId={playlist.artworkBlobId}
        seed={playlist.name}
        label={playlist.name}
        className={className}
        rounded="rounded-none"
        textClassName={large ? 'text-2xl' : 'text-xs'}
      />
    )
  }

  if (tracks.length === 0) {
    return (
      <div className={`text-ink-subtle grid place-items-center ${className}`}>
        {large ? (
          <ListMusic className="size-10" aria-hidden="true" />
        ) : (
          <Music4 className="size-8" aria-hidden="true" />
        )}
      </div>
    )
  }

  return (
    <div className={`grid grid-cols-2 grid-rows-2 ${className}`}>
      {Array.from({ length: 4 }, (_, i) => {
        const track = tracks[i % tracks.length]
        return track ? (
          <Artwork
            key={i}
            blobId={track.artworkBlobId}
            seed={`${track.album}|${track.artist}`}
            label={track.album}
            className="size-full"
            rounded="rounded-none"
            textClassName={large ? 'text-base' : 'text-xs'}
          />
        ) : (
          <div key={i} className="bg-surface-hover" />
        )
      })}
    </div>
  )
}
