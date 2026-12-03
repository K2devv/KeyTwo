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
    // Pages are served from https://localhost inside the app. Wi-Fi sync talks to the desktop app over
    // plain HTTP on the home network (its messages are end-to-end encrypted), so allow that.
    allowMixedContent: true,
  },
}

export default config
