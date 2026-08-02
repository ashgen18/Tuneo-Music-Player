/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** Set to `'true'` to expose the demo-library seeder in a production build. */
  readonly VITE_ENABLE_DEMO_SEED?: string
  /** Set to `'true'` to register the service worker during `npm run dev`. */
  readonly VITE_ENABLE_SW_IN_DEV?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
