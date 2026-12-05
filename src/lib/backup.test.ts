import { describe, expect, it } from 'vitest'
import { makeBackup, validateBackup } from './backup'
import { defaultCategories } from './categories'

const base = () => ({
  app: 'keytwo',
  schemaVersion: 1,
  exportedAt: '2026-11-01T00:00:00.000Z',
  wallets: [
    { id: 'w1', name: 'Bank', kind: 'bank', theme: 'ocean', openingBalance: 1000, order: 0, archived: false },
    { id: 'w2', name: 'Cash', kind: 'cash', theme: 'gold', openingBalance: 0, order: 1, archived: false },
  ],
  transactions: [
    { id: 't1', type: 'expense', amount: 500, walletId: 'w1', category: 'Pets', date: '2026-10-02' },
    { id: 't2', type: 'transfer', amount: 200, walletId: 'w1', toWalletId: 'w2', category: 'Transfer', date: '2026-10-03' },
    { id: 't3', type: 'income', amount: 9000, walletId: 'w1', category: 'Salary', date: '2026-10-15', planned: { recurrence: 'semimonthly', anchor: '2026-10-15' } },
  ],
  settings: { displayName: 'Zo', theme: 'dark', balanceHidden: false, onboarded: true },
})

describe('validateBackup', () => {
  it('accepts a v1 backup and fills in v3 data, keeping custom categories in use', () => {
    const out = validateBackup(base())
    expect(out.wallets).toHaveLength(2)
    expect(out.budgets).toEqual([])
    expect(out.categories.some((c) => c.name === 'Pets' && c.type === 'expense')).toBe(true)
    expect(out.settings).toMatchObject({ displayName: 'Zo', theme: 'dark', onboarded: true, notifications: false })
  })

  it.each([
    ['a non-KeyTwo file', (d: ReturnType<typeof base>) => ({ ...d, app: 'other' }), /not a KeyTwo backup/],
    ['a newer format', (d: ReturnType<typeof base>) => ({ ...d, schemaVersion: 9 }), /newer version/],
    ['a negative amount', (d: ReturnType<typeof base>) => ((d.transactions[0].amount = -5), d), /invalid amount/],
    ['a fractional amount', (d: ReturnType<typeof base>) => ((d.transactions[0].amount = 1.5), d), /invalid amount/],
    ['an impossible date', (d: ReturnType<typeof base>) => ((d.transactions[0].date = '2026-02-31'), d), /bad date/],
    ['a missing wallet', (d: ReturnType<typeof base>) => ((d.transactions[0].walletId = 'nope'), d), /wallet that isn't in the backup/],
    ['a transfer to itself', (d: ReturnType<typeof base>) => ((d.transactions[1].toWalletId = 'w1'), d), /to itself/],
    ['an unknown repeat', (d: ReturnType<typeof base>) => (((d.transactions[2].planned as { recurrence: string }).recurrence = 'hourly'), d), /repeat/],
    ['an unknown wallet type', (d: ReturnType<typeof base>) => ((d.wallets[0].kind = 'crypto'), d), /unknown type/],
    ['duplicate ids', (d: ReturnType<typeof base>) => ((d.transactions[1].id = 't1'), d), /share the id/],
  ])('rejects %s with a readable message', (_label, mutate, message) => {
    expect(() => validateBackup(mutate(base()))).toThrow(message)
  })

  it('round-trips an export without the app lock', () => {
    const data = {
      ...validateBackup(base()),
      goals: [{ id: 'g', name: 'Trip', target: 5000, saved: 100, theme: 'sunset' as const, createdAt: '2026-01-01' }],
      debts: [{ id: 'd', person: 'Ana', direction: 'owe' as const, principal: 3000, date: '2026-10-01', payments: [{ id: 'p', date: '2026-10-05', amount: 1000 }] }],
      budgets: [{ category: 'Pets', limit: 2000 }],
      security: { pinHash: 'secret', salt: 'salt', autoLockMinutes: 5 },
    }
    const file = makeBackup(data)
    expect(file.schemaVersion).toBe(6)
    expect(JSON.stringify(file)).not.toContain('secret')
    const back = validateBackup(JSON.parse(JSON.stringify(file)))
    expect(back.goals).toEqual(data.goals)
    expect(back.debts).toEqual(data.debts)
    expect(back.budgets).toEqual(data.budgets)
    expect(back.transactions).toEqual(data.transactions)
  })

  it('round-trips split groups, paluwagan, wishes and sinking funds, and drops broken ones', () => {
    const groups = [
      {
        id: 'grp',
        name: 'Baguio trip',
        members: ['Me', 'Ana', 'Ben'],
        expenses: [{ id: 'e', label: 'Airbnb', amount: 900000, date: '2026-11-02', paidBy: 'Me', shares: ['Me', 'Ana', 'Ben'] }],
        settlements: [{ id: 's', from: 'Ana', to: 'Me', amount: 300000, date: '2026-11-05' }],
        createdAt: '2026-11-01',
      },
    ]
    const paluwagans = [{ id: 'p', name: 'Office', amount: 100000, frequency: 'monthly' as const, start: '2026-01-15', slots: 10, mySlot: 4, paid: [0, 1], received: false, createdAt: '2026-01-01' }]
    const wishes = [{ id: 'w', name: 'Rice cooker', price: 350000, target: 300000, history: [{ date: '2026-11-01', price: 350000 }], createdAt: '2026-11-01' }]
    const goals = [{ id: 'f', name: 'LTO registration', target: 200000, saved: 50000, deadline: '2027-03-01', theme: 'ocean' as const, createdAt: '2026-01-01', kind: 'fund' as const, repeat: 'yearly' as const }]
    const file = makeBackup({ ...validateBackup(base()), groups, paluwagans, wishes, goals, security: { autoLockMinutes: 5 } })
    const raw = JSON.parse(JSON.stringify(file))
    raw.groups.push({ id: 'bad', name: 'x', members: [] })
    raw.paluwagans.push({ id: 'bad', name: 'x', amount: 1, start: '2026-01-01', slots: 3, mySlot: 9 })
    const back = validateBackup(raw)
    expect(back.groups).toEqual(groups)
    expect(back.paluwagans).toEqual(paluwagans)
    expect(back.wishes).toEqual(wishes)
    expect(back.goals).toEqual(goals)
  })

  it('round-trips ipon challenges, the listahan and business and OFW settings', () => {
    const challenges = [
      { id: 'c1', kind: '52week' as const, name: '52-week ipon', start: '2026-01-05', step: 2000, weeks: [1, 2, 3], coins: [], createdAt: '2026-01-05' },
      { id: 'c2', kind: 'coin' as const, name: '₱50 coins', start: '2026-01-01', step: 5000, weeks: [], coins: ['2026-01-02', '2026-01-02'], target: 1000000, createdAt: '2026-01-01' },
    ]
    const customers = [{ id: 'k', name: 'Aling Nena', entries: [{ id: 'e1', date: '2026-11-02', amount: 12500, note: 'Load' }, { id: 'e2', date: '2026-11-05', amount: -5000 }], createdAt: '2026-11-01' }]
    const restored = validateBackup(base())
    const walletId = restored.wallets[0].id
    const settings = {
      ...restored.settings,
      business: { enabled: true, name: 'Tindahan', walletIds: [walletId, 'gone'] },
      ofw: { enabled: true, currency: 'AED', salary: 450000, channels: [{ id: 'ch', name: 'Remitly', fee: 0, rate: 15.6 }], familyCategories: ['Groceries'] },
    }
    const file = makeBackup({ ...restored, settings, challenges, customers, security: { autoLockMinutes: 5 } })
    const raw = JSON.parse(JSON.stringify(file))
    raw.challenges.push({ id: 'bad', kind: 'lottery', name: 'x', start: '2026-01-01' })
    raw.customers.push({ id: 'bad2', name: '' })
    const back = validateBackup(raw)
    expect(back.challenges).toEqual(challenges)
    expect(back.customers).toEqual(customers)
    expect(back.settings.business).toEqual({ enabled: true, name: 'Tindahan', walletIds: [walletId] })
    expect(back.settings.ofw).toEqual(settings.ofw)
  })

  it('keeps the default categories for old backups', () => {
    const names = validateBackup(base()).categories.map((c) => c.name)
    for (const c of defaultCategories()) expect(names).toContain(c.name)
  })
})
