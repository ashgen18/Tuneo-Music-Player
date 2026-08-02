/// <reference lib="webworker" />

/**
 * Tuneo's service worker.
 *
 * Scope note: this worker caches the *app shell* only. Songs are never fetched
 * over the network — they live in IndexedDB and are read as blobs — so offline
 * playback depends on the database, not on this cache. What the worker buys us
 * is the ability to boot the app itself with no connection.
 */

import { clientsClaim } from 'workbox-core'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute, setCatchHandler } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'

declare let self: ServiceWorkerGlobalScope

const OFFLINE_FALLBACK_URL = '/offline.html'

// Injected at build time by vite-plugin-pwa with every hashed build asset.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

/**
 * SPA navigations resolve to the precached shell. Anything the server owns
 * (assets, the worker itself, the manifest) is excluded so it is never
 * swallowed by the fallback.
 */
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//, /\/[^/?]+\.[^/]+$/],
  }),
)

/**
 * Same-origin images (icons, screenshots, any future static art) are served
 * cache-first and capped, so a long session cannot grow the cache without
 * bound. Embedded album art does not pass through here: it is a blob URL.
 */
registerRoute(
  ({ request, sameOrigin }) => sameOrigin && request.destination === 'image',
  new CacheFirst({
    cacheName: 'tuneo-artwork',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 60 * 60 * 24 * 30,
        purgeOnQuotaError: true,
      }),
    ],
  }),
)

/** Fonts and stylesheets: fast from cache, refreshed quietly in the background. */
registerRoute(
  ({ request, sameOrigin }) =>
    sameOrigin && (request.destination === 'style' || request.destination === 'font'),
  new StaleWhileRevalidate({
    cacheName: 'tuneo-static',
    plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
)

/**
 * Last resort. Reaching this means even the precached shell is gone (cache
 * evicted, first visit made offline), so a static page explains the situation
 * rather than the browser's dinosaur.
 */
setCatchHandler(async ({ request }) => {
  if (request.mode === 'navigate') {
    const cached = await caches.match(OFFLINE_FALLBACK_URL, { ignoreSearch: true })
    if (cached) return cached
  }
  return Response.error()
})

// `registerType: 'prompt'` means the new worker waits until the user accepts
// the in-app update banner, which then posts this message.
self.addEventListener('message', (event: ExtendableMessageEvent) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') {
    void self.skipWaiting()
  }
})

clientsClaim()
