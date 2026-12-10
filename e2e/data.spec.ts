import { expect, test, type Page } from '@playwright/test'
import { addExpense, startWithDemo, watchErrors } from './helpers'

/** Every saved record in KeyTwo's IndexedDB, as one string. */
async function storedText(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const req = indexedDB.open('keytwo-store')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const all = db.transaction('records').objectStore('records').getAll()
          all.onsuccess = () => {
            db.close()
            resolve(JSON.stringify(all.result))
          }
          all.onerror = () => reject(all.error)
        }
      }),
  )
}

test('Mark paid: a planned bill is posted and moves to its next due date', async ({ page }) => {
  const errors = watchErrors(page)
  await startWithDemo(page)
  await page.goto('/transactions?view=upcoming')
  const row = page.getByRole('button', { name: 'Edit Home internet' }).first()
  await expect(row).toBeVisible()
  const dueBefore = await row.textContent()
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mark paid' }).click()
  const dialog = page.getByRole('dialog', { name: /Mark Home internet paid/ })
  await dialog.getByRole('button', { name: 'Mark paid' }).click()
  await expect(page.getByText('Paid Home internet · ₱1,699.00')).toBeVisible()
  // Still planned, a month later.
  await expect(page.getByRole('button', { name: 'Edit Home internet' }).first()).not.toHaveText(dueBefore ?? '')
  await page.goto('/transactions')
  await expect(page.getByRole('button', { name: 'Edit Home internet' }).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('import: a CSV and a PDF bank statement', async ({ page, browser }) => {
  const errors = watchErrors(page)
  await startWithDemo(page)
  await page.goto('/settings')
  const input = page.locator('input[type=file][accept*="csv"]')

  await input.setInputFiles({ name: 'bank.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n2026-11-20,Meralco bill,-1500.00\n2026-11-21,Freelance payment,3000\n') })
  await page.getByRole('dialog', { name: 'Import transactions from CSV' }).getByRole('button', { name: 'Import 2' }).click()
  await expect(page.getByText('Imported 2 transactions')).toBeVisible()
  await expect(page.getByText('Imported 2 transactions')).toBeHidden({ timeout: 15_000 })

  // A text PDF statement, printed by the browser itself.
  const printer = await browser.newPage()
  await printer.setContent(`<style>td{padding:2px 28px;font:12px sans-serif}</style>
    <p>Statement period Nov 1 - Nov 30, 2026</p>
    <table>
      <tr><td>BEGINNING BALANCE</td><td>10,000.00</td></tr>
      <tr><td>Nov 03</td><td>POS PURCHASE JOLLIBEE</td><td>250.00</td><td>9,750.00</td></tr>
      <tr><td>Nov 15</td><td>PAYROLL CREDIT ACME INC</td><td>20,000.00</td><td>29,750.00</td></tr>
    </table>`)
  const pdf = await printer.pdf({ format: 'A4' })
  await printer.close()
  await input.setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: pdf })
  const dialog = page.getByRole('dialog', { name: 'Import transactions from CSV' })
  await expect(dialog.getByText('statement.pdf')).toBeVisible({ timeout: 20_000 })
  await dialog.getByRole('button', { name: 'Import 2' }).click()
  await expect(page.getByText('Imported 2 transactions')).toBeVisible()

  await page.goto('/transactions?q=JOLLIBEE')
  await expect(page.getByText(/JOLLIBEE/i).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('two tabs: changes made in each end up in both', async ({ page, context, isMobile }) => {
  const errors = watchErrors(page)
  await startWithDemo(page)
  const other = await context.newPage()
  await other.goto('/transactions')
  await expect(other.getByRole('heading', { name: 'Transactions', exact: true })).toBeVisible()

  await addExpense(page, isMobile, '25', 'Taho')
  await expect(other.getByText('Taho').first()).toBeVisible()

  await other.goto('/')
  await addExpense(other, isMobile, '30', 'Fishball')
  await page.goto('/transactions')
  await expect(page.getByText('Taho').first()).toBeVisible()
  await expect(page.getByText('Fishball').first()).toBeVisible()

  // Neither tab overwrote the other's entry.
  await page.reload()
  await expect(page.getByText('Taho').first()).toBeVisible()
  await expect(page.getByText('Fishball').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('PIN encryption: data is unreadable on disk and opens with the PIN', async ({ page }) => {
  const errors = watchErrors(page)
  await startWithDemo(page)
  expect(await storedText(page)).toContain('Acme Corp')

  await page.goto('/settings')
  await page.getByRole('button', { name: 'Set a PIN' }).click()
  const pinDialog = page.getByRole('dialog', { name: 'Set a PIN' })
  await pinDialog.getByLabel('New PIN', { exact: true }).fill('2580')
  await pinDialog.getByLabel('Repeat new PIN').fill('2580')
  await pinDialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('App lock is on')).toBeVisible()

  await page.getByRole('switch', { name: 'Encrypt my data with the PIN' }).click()
  const enc = page.getByRole('dialog', { name: 'Encrypt my data' })
  await enc.getByLabel('Current PIN').fill('2580')
  await enc.getByRole('button', { name: 'Encrypt' }).click()
  await expect(page.getByText('Your data is now encrypted with your PIN')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => storedText(page), { timeout: 15_000 }).not.toContain('Acme Corp')

  await page.reload()
  const lock = page.getByRole('dialog', { name: 'KeyTwo is locked' })
  await expect(lock).toBeVisible()
  for (const d of '1111') await lock.getByRole('button', { name: d, exact: true }).click()
  await page.keyboard.press('Enter')
  await expect(lock.getByText('Wrong PIN')).toBeVisible({ timeout: 20_000 })
  for (const d of '2580') await lock.getByRole('button', { name: d, exact: true }).click()
  await page.keyboard.press('Enter')
  await expect(lock).toBeHidden({ timeout: 20_000 })
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  // In-app navigation: a reload would lock it again.
  await page.evaluate(() => {
    history.pushState({}, '', '/transactions?view=upcoming')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.getByText('Acme Corp').first()).toBeVisible()
  expect(errors).toEqual([])
})
