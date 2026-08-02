/**
 * Queue mechanics as pure functions.
 *
 * Every operation returns a new `Queue`; nothing here touches the DOM, the
 * database or the audio element, which is what makes it directly testable by
 * `queue.selfcheck.ts`.
 */

// Explicit extension: this module is also loaded directly by Node for
// `npm run check`, where extensionless specifiers do not resolve.
import type { Queue, RepeatMode } from '../types.ts'

export const EMPTY_QUEUE: Queue = { ids: [], index: -1, shuffle: false, origin: null }

/** `Math.random` by default; injectable so shuffling can be tested. */
export type Rng = () => number

const clampIndex = (ids: string[], index: number): number =>
  ids.length === 0 ? -1 : Math.min(Math.max(index, 0), ids.length - 1)

export function currentTrackId(queue: Queue): string | null {
  return queue.index >= 0 ? (queue.ids[queue.index] ?? null) : null
}

/** Fisher-Yates over a copy. */
function shuffled<T>(items: T[], rng: Rng): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    // Non-null: both indices are within bounds of `out`.
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * Replace the queue wholesale, e.g. "play this playlist from track 3".
 * Shuffle carries over so the toggle keeps its meaning between sources.
 */
export function createQueue(ids: string[], startIndex = 0, shuffle = false, rng?: Rng): Queue {
  const base: Queue = {
    ids: ids.slice(),
    index: clampIndex(ids, startIndex),
    shuffle: false,
    origin: null,
  }
  return shuffle ? setShuffle(base, true, rng) : base
}

/** Append to the end of the queue. Starts playback position if queue was empty. */
export function enqueue(queue: Queue, ids: string[]): Queue {
  if (ids.length === 0) return queue
  const next = queue.ids.concat(ids)
  return {
    ...queue,
    ids: next,
    index: queue.index === -1 ? 0 : queue.index,
    origin: queue.origin ? queue.origin.concat(ids) : null,
  }
}

/** Insert directly after the current track so it plays once this one ends. */
export function playNext(queue: Queue, ids: string[]): Queue {
  if (ids.length === 0) return queue
  if (queue.index === -1) return enqueue(queue, ids)
  const next = queue.ids.slice()
  next.splice(queue.index + 1, 0, ...ids)
  return {
    ...queue,
    ids: next,
    // `origin` is only used to restore ordering, so appending is close enough
    // and avoids guessing where the track "would have" sat unshuffled.
    origin: queue.origin ? queue.origin.concat(ids) : null,
  }
}

/**
 * Remove one entry. Removing the current track keeps the cursor in place so the
 * following track slides into the now-playing slot.
 */
export function removeAt(queue: Queue, position: number): Queue {
  if (position < 0 || position >= queue.ids.length) return queue
  const removedId = queue.ids[position]!
  const ids = queue.ids.slice()
  ids.splice(position, 1)

  let index = queue.index
  if (position < queue.index) index -= 1
  index = clampIndex(ids, index)

  return {
    ...queue,
    ids,
    index,
    origin: queue.origin ? removeFirst(queue.origin, removedId) : null,
  }
}

function removeFirst(ids: string[], id: string): string[] {
  const at = ids.indexOf(id)
  if (at === -1) return ids
  const out = ids.slice()
  out.splice(at, 1)
  return out
}

/** Drag-and-drop move; the cursor follows whichever track is playing. */
export function reorder(queue: Queue, from: number, to: number): Queue {
  if (from === to) return queue
  if (from < 0 || from >= queue.ids.length) return queue
  if (to < 0 || to >= queue.ids.length) return queue

  const playingId = currentTrackId(queue)
  const ids = queue.ids.slice()
  const [moved] = ids.splice(from, 1)
  ids.splice(to, 0, moved!)

  return { ...queue, ids, index: playingId ? ids.indexOf(playingId) : queue.index }
}

/** Drop everything except the track currently playing. */
export function clearUpcoming(queue: Queue): Queue {
  const playingId = currentTrackId(queue)
  if (!playingId) return EMPTY_QUEUE
  return { ...queue, ids: [playingId], index: 0, origin: queue.origin ? [playingId] : null }
}

/**
 * Next index for a track that finished, or `null` to stop.
 *
 * `manual` distinguishes a user pressing "next" from natural playback ending:
 * repeat-one loops the track only in the latter case.
 */
export function nextIndex(queue: Queue, repeat: RepeatMode, manual: boolean): number | null {
  if (queue.ids.length === 0 || queue.index === -1) return null
  if (repeat === 'one' && !manual) return queue.index
  if (queue.index + 1 < queue.ids.length) return queue.index + 1
  if (repeat === 'all') return 0
  // repeat-one via the Next button falls through to here on the last track.
  return null
}

/** Previous index. Never returns `null`: the worst case is "restart this one". */
export function previousIndex(queue: Queue, repeat: RepeatMode): number {
  if (queue.ids.length === 0 || queue.index === -1) return -1
  if (queue.index - 1 >= 0) return queue.index - 1
  if (repeat === 'all') return queue.ids.length - 1
  return 0
}

export function seekTo(queue: Queue, index: number): Queue {
  return { ...queue, index: clampIndex(queue.ids, index) }
}

/**
 * Toggle shuffle.
 *
 * Turning it on shuffles only the *upcoming* tracks, leaving the current one in
 * place, so the song you are listening to does not jump. Turning it off
 * restores the original order and re-finds the current track in it.
 */
export function setShuffle(queue: Queue, shuffle: boolean, rng: Rng = Math.random): Queue {
  if (shuffle === queue.shuffle) return queue

  if (!shuffle) {
    const origin = queue.origin
    if (!origin) return { ...queue, shuffle: false, origin: null }
    const playingId = currentTrackId(queue)
    const index = playingId ? origin.indexOf(playingId) : queue.index
    return {
      ids: origin.slice(),
      index: index === -1 ? clampIndex(origin, queue.index) : index,
      shuffle: false,
      origin: null,
    }
  }

  const origin = queue.ids.slice()
  if (queue.index === -1) {
    return { ids: shuffled(origin, rng), index: -1, shuffle: true, origin }
  }

  const head = queue.ids.slice(0, queue.index + 1)
  const tail = shuffled(queue.ids.slice(queue.index + 1), rng)
  return { ids: head.concat(tail), index: queue.index, shuffle: true, origin }
}

/** Drop ids that no longer exist in the library (e.g. after a delete). */
export function pruneMissing(queue: Queue, known: ReadonlySet<string>): Queue {
  if (queue.ids.every((id) => known.has(id))) return queue
  const playingId = currentTrackId(queue)
  const ids = queue.ids.filter((id) => known.has(id))
  const origin = queue.origin?.filter((id) => known.has(id)) ?? null
  const index =
    playingId && known.has(playingId) ? ids.indexOf(playingId) : clampIndex(ids, queue.index)
  return { ...queue, ids, index, origin }
}
