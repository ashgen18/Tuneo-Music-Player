/**
 * Drop target / file picker for importing audio.
 *
 * The visible control is a real `<input type="file">` label, so keyboard and
 * screen-reader users get the native picker; the drag handlers are an
 * enhancement layered on top rather than the only way in.
 */

import { clsx } from 'clsx'
import { FolderOpen, UploadCloud } from 'lucide-react'
import { useCallback, useId, useRef, useState, type DragEvent } from 'react'

export interface UploadDropzoneProps {
  onFiles: (files: File[]) => void
  disabled?: boolean
}

const ACCEPT = 'audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.wma,.aiff,.aif'

export function UploadDropzone({ onFiles, disabled = false }: UploadDropzoneProps) {
  const inputId = useId()
  const [dragging, setDragging] = useState(false)
  // dragenter/dragleave fire for every child element, so nesting is counted
  // rather than toggling a boolean that flickers as the pointer moves inside.
  const dragDepth = useRef(0)

  const reset = useCallback(() => {
    dragDepth.current = 0
    setDragging(false)
  }, [])

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      reset()
      if (disabled) return
      const files = Array.from(event.dataTransfer.files)
      if (files.length) onFiles(files)
    },
    [disabled, onFiles, reset],
  )

  return (
    <div
      onDragEnter={(event) => {
        event.preventDefault()
        dragDepth.current += 1
        if (!disabled) setDragging(true)
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        event.preventDefault()
        dragDepth.current -= 1
        if (dragDepth.current <= 0) reset()
      }}
      onDrop={onDrop}
      className={clsx(
        'rounded-card border-2 border-dashed p-8 text-center transition-colors sm:p-12',
        dragging
          ? 'border-accent bg-accent/10'
          : 'border-line hover:border-ink-subtle/60 bg-surface/50',
        disabled && 'pointer-events-none opacity-60',
      )}
    >
      <div
        className={clsx(
          'mx-auto mb-4 grid size-14 place-items-center rounded-2xl transition-colors',
          dragging ? 'bg-accent text-accent-ink' : 'bg-surface-hover text-ink-subtle',
        )}
      >
        <UploadCloud className="size-6" aria-hidden="true" />
      </div>

      <p className="text-ink text-base font-semibold">
        {dragging ? 'Drop to import' : 'Drag your music here'}
      </p>
      <p className="text-ink-muted mx-auto mt-1.5 max-w-sm text-sm text-balance">
        MP3, M4A, FLAC, OGG, Opus and WAV. Files stay on this device — nothing is uploaded to a
        server.
      </p>

      <div className="mt-6">
        <label
          htmlFor={inputId}
          className={clsx(
            'bg-accent text-accent-ink hover:bg-accent-hover inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-medium transition-colors',
            'focus-within:outline-accent focus-within:outline-2 focus-within:outline-offset-2',
          )}
        >
          <FolderOpen className="size-4" aria-hidden="true" />
          Choose files
          <input
            id={inputId}
            type="file"
            accept={ACCEPT}
            multiple
            disabled={disabled}
            className="sr-only"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              if (files.length) onFiles(files)
              // Reset so picking the same file twice still fires a change.
              event.target.value = ''
            }}
          />
        </label>
      </div>
    </div>
  )
}
