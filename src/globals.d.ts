/** App version from package.json, injected by Vite (see vite.config.ts). */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** Full URL of the Coach endpoint, for builds not served from the Vercel site (the Android app). */
  readonly VITE_COACH_URL?: string
}
