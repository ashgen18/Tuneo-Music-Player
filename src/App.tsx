/**
 * App shell and routing.
 *
 * Layout is a single flex column: navigation + page + the always-visible player
 * bar. The queue docks as a right-hand column on desktop and slides up as a
 * sheet on mobile.
 */

import { clsx } from 'clsx'
import {
  Disc3,
  ListMusic,
  Music2,
  Settings as SettingsIcon,
  Upload as UploadIcon,
} from 'lucide-react'
import { Suspense, lazy, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router'
import { Toaster } from 'sonner'
import { PlayerBar } from './components/PlayerBar'
import { QueueDrawer } from './components/QueueDrawer'
import { UpdateBanner } from './components/UpdateBanner'
import { usePlayer } from './hooks/usePlayer'
import { useTheme } from './hooks/useTheme'
import NowPlaying from './pages/NowPlaying'
import PlaylistDetail from './pages/PlaylistDetail'
import Playlists from './pages/Playlists'
import Songs from './pages/Songs'

// music-metadata is a large parser that only the Upload route needs, and
// Settings pulls in the backup helpers; both are deferred off the first paint.
const Upload = lazy(() => import('./pages/Upload'))
const Settings = lazy(() => import('./pages/Settings'))

const NAV_ITEMS = [
  { to: '/songs', label: 'Songs', icon: Music2 },
  { to: '/playlists', label: 'Playlists', icon: ListMusic },
  { to: '/upload', label: 'Upload', icon: UploadIcon },
  { to: '/now-playing', label: 'Playing', icon: Disc3 },
] as const

export default function App() {
  const [queueOpen, setQueueOpen] = useState(false)
  const { error, dismissError } = usePlayer()
  // Applies the persisted theme and follows the OS when set to "system".
  useTheme()

  // On mobile the queue is a sheet covering the page, so navigating away should
  // dismiss it. Handled on the links themselves rather than in an effect: the
  // docked desktop column must stay open across navigation.
  const closeQueueOnMobile = () => {
    if (window.matchMedia('(max-width: 1023px)').matches) setQueueOpen(false)
  }

  return (
    <div className="bg-canvas flex h-full flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <UpdateBanner />

      {error ? (
        <div
          role="alert"
          className="bg-danger/15 text-danger flex items-center justify-center gap-3 px-4 py-2 text-sm"
        >
          <span>{error}</span>
          <button type="button" onClick={dismissError} className="underline underline-offset-2">
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <DesktopNav />

        <main
          id="main-content"
          tabIndex={-1}
          className="scroll-area min-w-0 flex-1 overflow-y-auto focus:outline-none"
        >
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Navigate to="/songs" replace />} />
              <Route path="/songs" element={<Songs />} />
              <Route path="/playlists" element={<Playlists />} />
              <Route path="/playlists/:playlistId" element={<PlaylistDetail />} />
              <Route path="/upload" element={<Upload />} />
              <Route path="/now-playing" element={<NowPlaying />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </main>

        <QueueDrawer open={queueOpen} onClose={() => setQueueOpen(false)} />
      </div>

      <PlayerBar
        queueOpen={queueOpen}
        onToggleQueue={() => setQueueOpen((open) => !open)}
        onNavigate={closeQueueOnMobile}
      />
      <MobileNav onNavigate={closeQueueOnMobile} />

      <Toaster
        position="top-center"
        richColors
        closeButton
        toastOptions={{ className: 'text-sm' }}
      />
    </div>
  )
}

function DesktopNav() {
  return (
    <nav
      aria-label="Main"
      className="border-line bg-surface hidden w-56 shrink-0 flex-col gap-1 border-r px-3 py-5 lg:flex"
    >
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <img src="/icons/icon.svg" alt="" width={32} height={32} className="rounded-lg" />
        <span className="text-ink text-lg font-bold tracking-tight">Tuneo</span>
      </div>

      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            clsx(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-accent/12 text-accent'
                : 'text-ink-muted hover:bg-surface-hover hover:text-ink',
            )
          }
        >
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          {label}
        </NavLink>
      ))}

      <div className="flex-1" />

      <NavLink
        to="/settings"
        className={({ isActive }) =>
          clsx(
            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
            isActive
              ? 'bg-accent/12 text-accent'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink',
          )
        }
      >
        <SettingsIcon className="size-5 shrink-0" aria-hidden="true" />
        Settings
      </NavLink>
    </nav>
  )
}

function MobileNav({ onNavigate }: { onNavigate: () => void }) {
  const items = [...NAV_ITEMS, { to: '/settings', label: 'Settings', icon: SettingsIcon }] as const

  return (
    <nav
      aria-label="Main"
      // `relative z-40` keeps the bar painted above the mobile queue sheet.
      className="border-line bg-surface relative z-40 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          className={({ isActive }) =>
            clsx(
              'flex flex-col items-center gap-1 py-2 text-[10px] font-medium transition-colors',
              isActive ? 'text-accent' : 'text-ink-subtle hover:text-ink',
            )
          }
        >
          <Icon className="size-5" aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

function RouteFallback() {
  return (
    <div className="grid h-full place-items-center py-24" role="status" aria-live="polite">
      <span className="border-line border-t-accent size-8 animate-spin rounded-full border-2" />
      <span className="sr-only">Loading</span>
    </div>
  )
}

function NotFound() {
  return (
    <div className="grid h-full place-items-center px-6 py-24 text-center">
      <div>
        <p className="text-ink text-2xl font-bold">Page not found</p>
        <p className="text-ink-muted mt-2 text-sm">
          That route doesn't exist. Head back to{' '}
          <NavLink to="/songs" className="text-accent underline underline-offset-2">
            your library
          </NavLink>
          .
        </p>
      </div>
    </div>
  )
}
