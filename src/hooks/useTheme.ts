/**
 * Theme resolution and application.
 *
 * IndexedDB is the source of truth (so the choice round-trips through a library
 * export), but reading it is async, which would repaint the page in the wrong
 * colours on boot. The preference is therefore mirrored into `localStorage`,
 * which the inline script in `index.html` reads before first paint and which
 * this hook falls back to until the database answers.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { patchSettings } from '../db/indexedDb'
import { useSettings } from './useIndexedDb'
import type { ThemePreference } from '../types'

export const THEME_STORAGE_KEY = 'tuneo:theme'

const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)'

function subscribeToColorScheme(onChange: () => void): () => void {
  const media = window.matchMedia(COLOR_SCHEME_QUERY)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

const getSystemPrefersDark = () => window.matchMedia(COLOR_SCHEME_QUERY).matches

function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    // Private mode can block localStorage.
  }
  return 'system'
}

export function useTheme() {
  const settings = useSettings()
  // `useSettings` yields defaults until IndexedDB responds; until then the
  // pre-paint mirror is the better answer, otherwise the theme flickers.
  const preference = settings.updatedAt > 0 ? settings.theme : readStoredPreference()

  const systemPrefersDark = useSyncExternalStore(
    subscribeToColorScheme,
    getSystemPrefersDark,
    () => false,
  )

  const resolved: 'light' | 'dark' =
    preference === 'dark' || (preference === 'system' && systemPrefersDark) ? 'dark' : 'light'

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference)
    } catch {
      // The class above still applied; only the pre-paint hint is lost.
    }
  }, [resolved, preference])

  const setTheme = useCallback((next: ThemePreference) => {
    void patchSettings({ theme: next })
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme(resolved === 'dark' ? 'light' : 'dark')
  }, [resolved, setTheme])

  return { preference, resolved, setTheme, toggleTheme }
}
