/**
 * Scrub bar shared by the player bar and the Now Playing screen.
 *
 * While the user drags, the thumb follows the pointer from local state instead
 * of the audio element, so the ~10 Hz progress updates cannot yank it back
 * mid-gesture. The seek is committed once, on release.
 */

import { clsx } from 'clsx'
import { useState } from 'react'
import { formatTime, formatTimeSpoken } from '../lib/audio'

export interface SeekBarProps {
  currentTime: number
  duration: number
  onSeek: (seconds: number) => void
  disabled?: boolean
  /** Show the elapsed/remaining labels around the bar. */
  showTimes?: boolean
  className?: string
}

export function SeekBar({
  currentTime,
  duration,
  onSeek,
  disabled = false,
  showTimes = true,
  className,
}: SeekBarProps) {
  const [scrubbing, setScrubbing] = useState<number | null>(null)

  const max = Number.isFinite(duration) && duration > 0 ? duration : 0
  const value = Math.min(scrubbing ?? currentTime, max || 0)
  const percent = max > 0 ? (value / max) * 100 : 0

  const commit = () => {
    if (scrubbing === null) return
    onSeek(scrubbing)
    setScrubbing(null)
  }

  return (
    <div className={clsx('flex w-full items-center gap-2', className)}>
      {showTimes ? (
        <span className="text-ink-subtle w-10 shrink-0 text-right text-[11px] tabular-nums">
          {formatTime(value)}
        </span>
      ) : null}

      <input
        type="range"
        min={0}
        max={max || 1}
        step={0.1}
        value={value}
        disabled={disabled || max === 0}
        onChange={(event) => setScrubbing(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        style={{ ['--progress' as string]: `${percent}%` }}
        className="slider grow disabled:cursor-default disabled:opacity-50"
        aria-label="Seek"
        aria-valuetext={`${formatTimeSpoken(value)} of ${formatTimeSpoken(max)}`}
      />

      {showTimes ? (
        <span className="text-ink-subtle w-10 shrink-0 text-[11px] tabular-nums">
          {formatTime(max)}
        </span>
      ) : null}
    </div>
  )
}
