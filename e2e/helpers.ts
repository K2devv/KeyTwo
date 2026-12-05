import { expect, type Page } from '@playwright/test'

/** Fails the test on any uncaught error in the page. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.log(`[page error] ${err.message}
${err.stack ?? ''}`)
  })
  return errors
}

/** First start with the demo data loaded. */
export async function startWithDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore with demo data' }).click()
  await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible()
}

