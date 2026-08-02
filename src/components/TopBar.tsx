import { Moon, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from './Button'
import { useTheme } from '../hooks/useTheme'

export interface TopBarProps {
  title: string
  subtitle?: string
  /** Search field or filters rendered under the heading on small screens. */
  children?: ReactNode
  actions?: ReactNode
}

export function TopBar({ title, subtitle, children, actions }: TopBarProps) {
  const { resolved, toggleTheme } = useTheme()

  return (
    <header className="bg-canvas/85 sticky top-0 z-20 backdrop-blur-lg">
      <div className="flex flex-wrap items-center gap-3 px-4 pt-4 pb-3 sm:px-6 sm:pt-6">
        <div className="min-w-0 flex-1">
          <h1 className="text-ink truncate text-2xl font-bold tracking-tight sm:text-3xl">
            {title}
          </h1>
          {subtitle ? <p className="text-ink-muted mt-1 truncate text-sm">{subtitle}</p> : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <IconButton
            label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={toggleTheme}
          >
            {resolved === 'dark' ? (
              <Sun className="size-5" aria-hidden="true" />
            ) : (
              <Moon className="size-5" aria-hidden="true" />
            )}
          </IconButton>
        </div>
      </div>

      {children ? <div className="px-4 pb-3 sm:px-6">{children}</div> : null}
    </header>
  )
}
