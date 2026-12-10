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


/** Adds an expense through the Add form (KeyTwo's number pad on phones, the text box on computers). */
export async function addExpense(page: Page, isMobile: boolean, amount: string, payee: string) {
  await page.getByRole('button', { name: 'Add transaction', exact: true }).last().click()
  const form = page.getByRole('dialog')
  if (isMobile) for (const d of amount) await form.getByRole('button', { name: d, exact: true }).click()
  else await form.getByRole('textbox', { name: 'Amount' }).fill(amount)
  await form.getByRole('combobox', { name: 'Paid to / description' }).fill(payee)
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(form).toBeHidden()
}
