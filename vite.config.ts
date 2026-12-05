import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string; keytwo?: { releaseRepo?: string } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
