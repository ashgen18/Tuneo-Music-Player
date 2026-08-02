/**
 * Surfaces background lifecycle events: a waiting service worker, the app
 * becoming offline-capable, and another tab upgrading the database schema.
 */

import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from './Button'
import { SW_EVENTS, reloadWithUpdate } from '../pwa'

export function UpdateBanner() {
  const [updateReady, setUpdateReady] = useState(false)

  useEffect(() => {
    const onUpdate = () => setUpdateReady(true)
    const onOfflineReady = () =>
      toast.success('Tuneo is ready to use offline', {
        description: 'Your library works without a connection from now on.',
      })
    const onDbOutdated = () =>
      toast.warning('Library upgraded in another tab', {
        description: 'Reload this tab to keep using Tuneo.',
        duration: Infinity,
        action: { label: 'Reload', onClick: () => window.location.reload() },
      })
    const onDbBlocked = () =>
      toast.warning('Close other Tuneo tabs', {
        description: 'An older tab is blocking a database upgrade.',
        duration: Infinity,
      })

    window.addEventListener(SW_EVENTS.updateReady, onUpdate)
    window.addEventListener(SW_EVENTS.offlineReady, onOfflineReady)
    window.addEventListener('tuneo:db-outdated', onDbOutdated)
    window.addEventListener('tuneo:db-blocked', onDbBlocked)

    return () => {
      window.removeEventListener(SW_EVENTS.updateReady, onUpdate)
      window.removeEventListener(SW_EVENTS.offlineReady, onOfflineReady)
      window.removeEventListener('tuneo:db-outdated', onDbOutdated)
      window.removeEventListener('tuneo:db-blocked', onDbBlocked)
    }
  }, [])

  if (!updateReady) return null

  return (
    <div
      role="status"
      className="bg-accent text-accent-ink flex flex-wrap items-center justify-center gap-3 px-4 py-2 text-sm"
    >
      <RefreshCw className="size-4" aria-hidden="true" />
      <span>A new version of Tuneo is ready.</span>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => void reloadWithUpdate()}
        className="bg-accent-ink text-accent border-0"
      >
        Reload now
      </Button>
      <button
        type="button"
        onClick={() => setUpdateReady(false)}
        className="underline underline-offset-2"
      >
        Later
      </button>
    </div>
  )
}
