/**
 * Album art with a deterministic fallback.
 *
 * Most personal MP3 rips have no embedded cover, so rather than showing a grey
 * box the fallback derives a stable gradient and initials from the album name
 * — the same album always looks the same, with nothing extra stored.
 */

import { clsx } from 'clsx'
import { memo } from 'react'
import { useBlobUrl } from '../hooks/useIndexedDb'
import { initialsFor, placeholderGradient } from '../lib/audio'

export interface ArtworkProps {
  blobId?: string | null
  /** Stable string the placeholder colours are derived from (album, then title). */
  seed: string
  /** Text the placeholder shows initials for. */
  label: string
  className?: string
  /** Placeholder initials scale with the tile; set for large renders. */
  textClassName?: string
  rounded?: string
  /**
   * `cover` (default) fills and crops — good for album tiles.
   * `contain` shows the whole image letterboxed — use for playlist covers with text.
   */
  fit?: 'cover' | 'contain'
}

export const Artwork = memo(function Artwork({
  blobId,
  seed,
  label,
  className,
  textClassName = 'text-xs',
  rounded = 'rounded-md',
  fit = 'cover',
}: ArtworkProps) {
  const url = useBlobUrl(blobId)

  if (url) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className={clsx(
          'h-full w-full max-h-full max-w-full object-center',
          fit === 'contain' ? 'bg-black object-contain' : 'bg-surface object-cover',
          rounded,
          className,
        )}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      style={{ backgroundImage: placeholderGradient(seed) }}
      className={clsx(
        'grid place-items-center font-semibold tracking-wide text-white/90 select-none',
        rounded,
        textClassName,
        className,
      )}
    >
      {initialsFor(label)}
    </div>
  )
})
