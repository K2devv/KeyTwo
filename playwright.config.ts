import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests: the built web app in a real browser, on a computer-sized and a phone-sized
 * screen. `npm run e2e` builds first. Locally it uses the Microsoft Edge that comes with Windows
 * (no browser download); CI installs Playwright's Chromium (PW_CHROMIUM=1).
 */
const channel = process.env.PW_CHROMIUM ? undefined : 'msedge'

export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
