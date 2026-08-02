import { Search, X } from 'lucide-react'
import { useId } from 'react'
import { clsx } from 'clsx'

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  label?: string
  className?: string
  /** Count announced to screen readers as the user types. */
  resultCount?: number
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search',
  label = 'Search',
  className,
  resultCount,
}: SearchBarProps) {
  const id = useId()

  return (
    <div className={clsx('relative', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden="true"
        className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className={clsx(
          'bg-surface border-line text-ink placeholder:text-ink-subtle h-10 w-full rounded-full border',
          'pr-9 pl-9 text-sm transition-colors',
          'hover:border-ink-subtle/50 focus:border-accent focus:outline-none',
        )}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="text-ink-subtle hover:text-ink absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full"
        >
          <X className="size-4" />
        </button>
      ) : null}

      {/* Announced politely so typing does not interrupt the screen reader. */}
      <output aria-live="polite" className="sr-only">
        {value && resultCount !== undefined
          ? `${resultCount} ${resultCount === 1 ? 'result' : 'results'} for ${value}`
          : ''}
      </output>
    </div>
  )
}
