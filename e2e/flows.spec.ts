import { expect, test } from '@playwright/test'
import { startWithDemo, watchErrors } from './helpers'

test('first start: make a wallet, add an expense, see it in Activity', async ({ page, isMobile }) => {
  const errors = watchErrors(page)
  await page.goto('/')
  await page.getByPlaceholder('e.g. Zo').fill('Zo')
  await page.getByRole('textbox', { name: 'Wallet name' }).fill('GCash')
  await page.getByRole('textbox', { name: 'Starting balance' }).fill('1000')
  await page.getByRole('button', { name: 'Get started' }).click()
  await expect(page.getByRole('heading', { name: /^Hello, Zo/ })).toBeVisible()

  await page.getByRole('button', { name: 'Add transaction', exact: true }).last().click()
  const form = page.getByRole('dialog')
  // Phones get KeyTwo's number pad; computers type in the box.
  if (isMobile) for (const d of '150') await form.getByRole('button', { name: d, exact: true }).click()
  else await form.getByRole('textbox', { name: 'Amount' }).fill('150')
  await form.getByRole('button', { name: 'Transport' }).click()
  await form.getByRole('combobox', { name: 'Paid to / description' }).fill('Jeep')
  await form.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(/Expense of ₱150\.00 added/)).toBeVisible()

  await page.goto('/transactions')
  await expect(page.getByText('Jeep').first()).toBeVisible()
  await page.goto('/wallets')
  await expect(page.getByText('₱850.00').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('demo data: every main page opens without errors', async ({ page }) => {
  const errors = watchErrors(page)
  page.on('console', (m) => m.type() === 'error' && console.log(`[console] ${m.text()}`))
  await startWithDemo(page)
  for (const [path, heading] of [
    ['/wallets', 'Wallet'],
    ['/transactions', 'Transactions'],
    ['/income', 'Income'],
    ['/plan', 'Plan'],
    ['/reports', 'Reports'],
    ['/coach', 'Coach'],
    ['/tools', 'Tools'],
    ['/settings', 'Settings'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('tools: the new ones open and work with the demo data', async ({ page }) => {
  const errors = watchErrors(page)
  await startWithDemo(page)

  await page.goto('/tools/payoff')
  await expect(page.getByText('Debt-free').first()).toBeVisible()

  await page.goto('/tools/ipon')
  await page.getByRole('button', { name: 'New challenge' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: /Create|Start|Save/ }).first().click()
  await expect(page.getByText('52-week').first()).toBeVisible()

  await page.goto('/tools/gov')
  await expect(page.getByText('Monthly contributions').first()).toBeVisible()

  await page.goto('/tools/business')
  await expect(page.getByText(/Small business|Business/).first()).toBeVisible()

  await page.goto('/tools/ofw')
  await expect(page.getByText(/OFW|abroad/).first()).toBeVisible()

  await page.goto('/tools/wrapped')
  await expect(page.getByText(/Wrapped/).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('Filipino interface switches on and off', async ({ page }) => {
  await startWithDemo(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Filipino' }).click()
  await expect(page.getByRole('heading', { name: 'Itsura' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fil')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Itsura' })).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible()
})

test('download page links to every app', async ({ page }) => {
  await page.goto('/download/')
  for (const file of ['KeyTwo.apk', 'KeyTwo-Setup.exe', 'KeyTwo-arm64.dmg', 'KeyTwo-x64.dmg', 'KeyTwo.AppImage'])
    await expect(page.locator(`a[href$="/releases/latest/download/${file}"]`).first()).toBeAttached()
})
