/**
 * Thin wrapper over the native `<dialog>` element.
 *
 * `showModal()` already provides the focus trap, the inert background, Escape
 * to dismiss and a stacking context above everything else — all the parts that
 * hand-rolled modals usually get wrong.
 */

import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { IconButton } from './Button'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  className?: string
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(event) => {
        // The dialog element itself fills the viewport; a click that lands on it
        // rather than on the inner panel is a backdrop click.
        if (event.target === dialogRef.current) onClose()
      }}
      className={clsx(
        'bg-surface text-ink rounded-card m-auto w-[min(30rem,calc(100vw-2rem))] p-0 shadow-2xl',
        'backdrop:bg-black/60 backdrop:backdrop-blur-sm',
        className,
      )}
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-ink text-lg font-semibold">{title}</h2>
          {description ? (
            <p className="text-ink-muted mt-1 text-sm leading-relaxed">{description}</p>
          ) : null}
        </div>
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>

      <div className="px-5 py-4">{children}</div>

      {footer ? (
        <div className="border-line flex justify-end gap-2 border-t px-5 py-4">{footer}</div>
      ) : null}
    </dialog>
  )
}
