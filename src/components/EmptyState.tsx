import type { ReactNode } from 'react'

export interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="bg-surface text-ink-subtle mb-5 grid size-16 place-items-center rounded-2xl">
        {icon}
      </div>
      <h2 className="text-ink text-lg font-semibold">{title}</h2>
      <p className="text-ink-muted mt-2 max-w-sm text-sm leading-relaxed text-balance">
        {description}
      </p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}
