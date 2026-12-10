import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string; keytwo?: { releaseRepo?: string } }

/**
 * Writes /asset-manifest.json: every file of this build. The service worker (public/sw.js) uses it to
 * drop only files from older builds, so big features used now and then (the AI model's code, receipt
 * reading, PDF import) stay cached after their first use instead of downloading again every visit.
 */
function assetManifest(): Plugin {
  return {
    name: 'keytwo-asset-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).map((f) => '/' + f.replaceAll('\\', '/'))
      this.emitFile({ type: 'asset', fileName: 'asset-manifest.json', source: JSON.stringify({ version: pkg.version, files }) })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), assetManifest()],
  build: {
    // Bank / e-wallet logos are small enough that Vite would paste them into the JS as base64,
    // which put ~140 KB of images in the startup bundle. Keep them as separate, cacheable files.
    assetsInlineLimit: (file) => (/[\\/]assets[\\/]logos[\\/]/.test(file) ? false : undefined),
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Libraries change far less often than app code: a separate chunk stays cached across releases.
            // (motion isn't here: its animation features load after the first screen, see App.tsx.)
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|zustand)[\\/]/ },
          ],
        },
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __RELEASE_REPO__: JSON.stringify(pkg.keytwo?.releaseRepo ?? ''),
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['src/test/setup.ts'],
  },
})
