/**
 * Service worker registration.
 *
 * Registered with `registerType: 'prompt'` so a new build never swaps itself in
 * mid-song; the user is asked, and reloading is their call.
 */

import { registerSW } from 'virtual:pwa-register'

export const SW_EVENTS = {
  updateReady: 'tuneo:sw-update-ready',
  offlineReady: 'tuneo:sw-offline-ready',
} as const

let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null

export function registerServiceWorker(): void {
  if (import.meta.env.DEV && !import.meta.env.VITE_ENABLE_SW_IN_DEV) return

  applyUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent(SW_EVENTS.updateReady))
    },
    onOfflineReady() {
      window.dispatchEvent(new CustomEvent(SW_EVENTS.offlineReady))
    },
  })
}

/** Activate the waiting worker and reload. */
export async function reloadWithUpdate(): Promise<void> {
  if (!applyUpdate) {
    window.location.reload()
    return
  }
  await applyUpdate(true)
}
