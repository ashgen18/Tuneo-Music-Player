/**
 * Runnable self-check for the queue reducer: `npm run check`.
 *
 * Node >= 22.6 strips the types natively, so this needs no test runner, no
 * transpile step and no dependencies. It fails loudly (non-zero exit) if any
 * queue invariant breaks.
 */

import assert from 'node:assert/strict'
import {
  EMPTY_QUEUE,
  clearUpcoming,
  createQueue,
  currentTrackId,
  enqueue,
  nextIndex,
  playNext,
  previousIndex,
  pruneMissing,
  removeAt,
  reorder,
  setShuffle,
} from './queue.ts'

/** Deterministic RNG so shuffle assertions are stable. */
function seededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

const ids = ['a', 'b', 'c', 'd', 'e']
const q = createQueue(ids, 1)

// --- construction ---------------------------------------------------------
assert.equal(currentTrackId(q), 'b')
assert.equal(currentTrackId(EMPTY_QUEUE), null)
assert.equal(createQueue([], 3).index, -1, 'empty queue has no cursor')
assert.equal(createQueue(ids, 99).index, 4, 'start index is clamped')

// --- enqueue / play next --------------------------------------------------
assert.deepEqual(enqueue(q, ['f']).ids, [...ids, 'f'])
assert.equal(enqueue(EMPTY_QUEUE, ['x']).index, 0, 'enqueueing into empty starts at 0')
assert.deepEqual(playNext(q, ['z']).ids, ['a', 'b', 'z', 'c', 'd', 'e'])
assert.equal(currentTrackId(playNext(q, ['z'])), 'b', 'play-next must not move the cursor')
assert.deepEqual(playNext(EMPTY_QUEUE, ['z']).ids, ['z'])

// --- removal --------------------------------------------------------------
assert.equal(currentTrackId(removeAt(q, 0)), 'b', 'removing an earlier track keeps the song')
assert.equal(currentTrackId(removeAt(q, 1)), 'c', 'removing the current track advances into it')
assert.equal(currentTrackId(removeAt(q, 3)), 'b', 'removing a later track is a no-op for playback')
assert.equal(removeAt(q, 99), q, 'out-of-range removal returns the same object')
assert.equal(removeAt(createQueue(['only'], 0), 0).index, -1, 'emptying clears the cursor')

// --- reorder --------------------------------------------------------------
const moved = reorder(q, 0, 4)
assert.deepEqual(moved.ids, ['b', 'c', 'd', 'e', 'a'])
assert.equal(currentTrackId(moved), 'b', 'cursor follows the playing track through a drag')
assert.equal(currentTrackId(reorder(q, 1, 4)), 'b', 'dragging the playing track keeps it current')
assert.equal(reorder(q, 2, 2), q, 'no-op drag returns the same object')

// --- clear ----------------------------------------------------------------
const cleared = clearUpcoming(q)
assert.deepEqual(cleared.ids, ['b'])
assert.equal(cleared.index, 0)
assert.deepEqual(clearUpcoming(EMPTY_QUEUE), EMPTY_QUEUE)

// --- advance / rewind -----------------------------------------------------
const last = createQueue(ids, 4)
assert.equal(nextIndex(q, 'off', false), 2)
assert.equal(nextIndex(last, 'off', false), null, 'stops at the end without repeat')
assert.equal(nextIndex(last, 'all', false), 0, 'repeat-all wraps to the start')
assert.equal(nextIndex(q, 'one', false), 1, 'repeat-one loops when a track ends')
assert.equal(nextIndex(q, 'one', true), 2, 'pressing next overrides repeat-one')
assert.equal(nextIndex(EMPTY_QUEUE, 'all', false), null)

const first = createQueue(ids, 0)
assert.equal(previousIndex(q, 'off'), 0)
assert.equal(previousIndex(first, 'off'), 0, 'previous on the first track restarts it')
assert.equal(previousIndex(first, 'all'), 4, 'repeat-all wraps backwards')

// --- shuffle --------------------------------------------------------------
const shuffledQueue = setShuffle(q, true, seededRng(42))
assert.equal(shuffledQueue.shuffle, true)
assert.equal(currentTrackId(shuffledQueue), 'b', 'shuffle never moves the current track')
assert.deepEqual(shuffledQueue.ids.slice(0, 2), ['a', 'b'], 'already-played head is preserved')
assert.deepEqual(
  [...shuffledQueue.ids].sort(),
  [...ids].sort(),
  'shuffle is a permutation: no tracks lost or duplicated',
)

const restored = setShuffle(shuffledQueue, false)
assert.deepEqual(restored.ids, ids, 'un-shuffling restores the original order')
assert.equal(currentTrackId(restored), 'b', 'un-shuffling keeps playing the same track')
assert.equal(restored.origin, null)
assert.equal(setShuffle(q, false), q, 'toggling to the current state is a no-op')

// A track added while shuffled must survive the round trip back to order.
const withAddition = enqueue(shuffledQueue, ['f'])
assert.ok(setShuffle(withAddition, false).ids.includes('f'), 'tracks added while shuffled persist')

// --- pruning deleted tracks ----------------------------------------------
const pruned = pruneMissing(q, new Set(['a', 'b', 'e']))
assert.deepEqual(pruned.ids, ['a', 'b', 'e'])
assert.equal(currentTrackId(pruned), 'b', 'pruning keeps playing the surviving track')
assert.equal(pruneMissing(q, new Set(ids)), q, 'pruning nothing returns the same object')
assert.equal(
  currentTrackId(pruneMissing(q, new Set(['a', 'c']))),
  'c',
  'pruning the playing track falls through to a neighbour',
)

console.log('queue self-check passed')
