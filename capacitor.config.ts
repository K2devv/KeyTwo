import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android app wraps the same web build (dist/). Build it with `npm run android:sync`, then open
 * android/ in Android Studio, or let GitHub Actions build the APK (.github/workflows/android.yml).
 */
const config: CapacitorConfig = {
  appId: 'ph.keytwo.app',
  appName: 'KeyTwo',
  webDir: 'dist',
  android: {
    // The app's pages are served from https://localhost inside the app, like a secure website.
    allowMixedContent: false,
  },
}

export default config
