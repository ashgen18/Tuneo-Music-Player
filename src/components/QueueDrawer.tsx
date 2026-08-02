/**
 * The collapsible queue panel.
 *
 * Deliberately non-modal: a listener should be able to reorder what's coming up
 * while still reaching the transport bar, so this does not trap focus. It closes
 * on Escape and hands focus back to the toggle that opened it.
 */

import { clsx } from 'clsx'
import { ListMusic, X } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { Button, IconButton } from './Button'
import { QueueList } from './QueueList'
import { usePlayer } from '../hooks/usePlayer'

export interface QueueDrawerProps {
  open: boolean
  onClose: () => void
}

export function QueueDrawer({ open, onClose }: QueueDrawerProps) {
  const { queue, clearQueue } = usePlayer()
  const panelRef = useRef<HTMLElement>(null)

  const upcomingCount = Math.max(0, queue.ids.length - queue.index - 1)

  const closeAndRestoreFocus = useCallback(() => {
    onClose()
    document.getElementById('queue-toggle')?.focus()
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAndRestoreFocus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, closeAndRestoreFocus])

  useEffect(() => {
    if (open) panelRef.current?.focus()
  }, [open])

  return (
    <aside
      id="queue-panel"
      ref={panelRef}
      tabIndex={-1}
      aria-label="Play queue"
      // `inert` keeps the hidden panel out of the tab order and the a11y tree.
      inert={!open}
      className={clsx(
        'bg-surface border-line z-30 flex flex-col transition-transform duration-300 ease-out',
        // Desktop: a docked right-hand column. Mobile: a bottom sheet that sits
        // *under* the player bar and tab bar (both `z-40`), so transport stays
        // reachable while the queue is open.
        'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[70dvh] max-lg:rounded-t-2xl max-lg:border-t max-lg:pb-28 max-lg:shadow-2xl',
        'lg:w-88 lg:shrink-0 lg:border-l',
        open ? 'translate-y-0 lg:flex' : 'max-lg:translate-y-full lg:hidden',
      )}
    >
      <header className="border-line flex items-center gap-2 border-b px-4 py-3">
        <h2 className="text-ink flex-1 text-sm font-semibold">
          Queue
          {upcomingCount > 0 ? (
            <span className="text-ink-subtle ml-2 font-normal">{upcomingCount} up next</span>
          ) : null}
        </h2>
        {upcomingCount > 0 ? (
          <Button size="sm" variant="ghost" onClick={clearQueue}>
            Clear
          </Button>
        ) : null}
        <IconButton label="Close queue" size="sm" onClick={closeAndRestoreFocus}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </header>

      <div className="scroll-area flex-1 overflow-y-auto overscroll-contain px-2 py-3">
        <QueueList active={open} />
      </div>

      {queue.ids.length === 0 ? (
        <footer className="border-line text-ink-subtle flex items-center gap-2 border-t px-4 py-3 text-xs">
          <ListMusic className="size-4" aria-hidden="true" />
          Tracks you queue up will appear here.
        </footer>
      ) : null}
    </aside>
  )
}
