import { addDays, addMonths, endOfMonth, setDate, startOfDay, startOfMonth } from 'date-fns'
import type { Budget, CategoryRule, Debt, Favorite, Goal, Installment, Recurrence, Transaction, TxType, Wallet } from '../types'
import { toISODate } from './dates'
import { newId } from './id'
import { loanSchedule } from './loans'

/** Demo data built relative to `today`, so the dashboard always looks alive. */
export interface DemoData {
  wallets: Wallet[]
  transactions: Transaction[]
  budgets: Budget[]
  goals: Goal[]
  debts: Debt[]
  installments: Installment[]
  favorites: Favorite[]
  rules: CategoryRule[]
  /** Example exchange rate for the demo's dollar account. */
  rates: Record<string, number>
}

export function makeDemoData(today: Date = new Date()): DemoData {
  const t = startOfDay(today)
  const ago = (n: number) => toISODate(addDays(t, -n))

  const w = (name: string, kind: Wallet['kind'], theme: Wallet['theme'], opening: number, extra: Partial<Wallet> = {}): Wallet => ({
    id: newId(),
    name,
    kind,
    theme,
    openingBalance: opening,
    order: 0,
    archived: false,
    ...extra,
  })

  const wallets: Wallet[] = [
    w('Rewards Credit', 'credit', 'aurora', 0, {
      creditLimit: 8_000_000,
      last4: '4821',
      provider: 'bpi',
      // Statement closed ten days ago; payment due in eleven.
      statementDay: addDays(t, -10).getDate(),
      dueDay: addDays(t, 11).getDate(),
    }),
    w('Everyday Debit', 'debit', 'ocean', 1_250_000, { last4: '1180', provider: 'bdo' }),
    w('Travel Credit', 'credit', 'violet', -250_000, { creditLimit: 3_900_000, last4: '7702', provider: 'eastwest' }),
    w('GCash', 'ewallet', 'ocean', 300_000, { provider: 'gcash' }),
    w('Savings Vault', 'bank', 'forest', 3_400_000, { last4: '3307', provider: 'landbank' }),
    w('High-Yield Saver', 'bank', 'teal', 3_500_000, { last4: '9014', provider: 'gotyme' }),
    w('Emergency Fund', 'bank', 'crimson', 860_000),
    w('Cash on Hand', 'cash', 'gold', 650_000),
    w('Dollar Savings', 'bank', 'midnight', 120_000, { currency: 'USD', provider: 'wise' }),
    w('Time Deposit', 'investment', 'slate', 10_000_000, { interestRate: 5.75, maturityDate: toISODate(addMonths(t, 8)), provider: 'bdo' }),
    w('Car', 'asset', 'rose', 65_000_000),
  ].map((wallet, i) => ({ ...wallet, order: i }))

  const [rewards, everyday, travel, pocket, savings, highYield, , cash, dollars] = wallets

  const txs: Transaction[] = []
  const add = (type: TxType, amount: number, walletId: string, date: string, category: string, payee?: string, toWalletId?: string, extra: Partial<Transaction> = {}) =>
    txs.push({ id: newId(), type, amount, walletId, toWalletId, date, category, payee, ...extra })

  // Earlier months, so insights have a "usual" to compare with.
  for (let i = 1; i <= 3; i++) {
    const first = toISODate(startOfMonth(addMonths(t, -i)))
    add('expense', 150_000, cash.id, first, 'Food & Dining', 'Carinderia')
    add('expense', 600_000, rewards.id, first, 'Groceries', 'Puregold')
    add('expense', 120_000, pocket.id, first, 'Transport', 'Grab')
  }
  // The streaming plan's price went up.
  add('expense', 54_900, pocket.id, ago(36), 'Subscriptions', 'Music streaming')
  // One receipt split across two categories.
  add('expense', 323_000, rewards.id, ago(15), 'Groceries', 'Puregold', undefined, {
    splits: [
      { category: 'Groceries', amount: 245_000 },
      { category: 'Shopping', amount: 78_000 },
    ],
  })
  // Money abroad: a dollar account fed from pesos.
  add('transfer', 584_000, everyday.id, ago(18), 'Transfer', 'Buy dollars', dollars.id, { toNative: 10_000 })
  add('expense', 263_000, dollars.id, ago(7), 'Travel', 'Hotel booking', undefined, { native: 4_500, tags: ['japan trip'] })

  // Payday on the 15th and the last day of each month, for the last two months.
  for (let m = -1; m <= 0; m++) {
    const month = addMonths(t, m)
    for (const payday of [setDate(month, 15), endOfMonth(month)]) {
      if (payday <= t && payday > addDays(t, -45)) add('income', 2_250_000, everyday.id, toISODate(payday), 'Salary', 'Acme Corp')
    }
  }

  // A side gig so early-month dashboards aren't empty.
  add('income', 850_000, pocket.id, ago(6), 'Freelance', 'Logo design client')

  // Daily interest on the savings accounts for the last week.
  for (let d = 1; d <= 7; d++) {
    add('income', 232 + (d % 3) * 10, savings.id, ago(d), 'Interest', 'Earned interest')
    add('income', 232 + ((d + 1) % 3) * 10, highYield.id, ago(d), 'Interest', 'Earned interest')
  }

  const spend: [number, string, number, string, string][] = [
    [0, everyday.id, 18_500, 'Food & Dining', 'Lunch with team'],
    [1, pocket.id, 6_500, 'Transport', 'Ride home'],
    [2, rewards.id, 342_000, 'Groceries', 'Weekly groceries'],
    [3, cash.id, 12_000, 'Food & Dining', 'Coffee & pastry'],
    [4, everyday.id, 512_000, 'Bills & Utilities', 'Electricity'],
    [5, travel.id, 189_900, 'Travel', 'Bus tickets'],
    [6, pocket.id, 59_900, 'Subscriptions', 'Music streaming'],
    [8, rewards.id, 245_000, 'Shopping', 'Running shoes'],
    [9, everyday.id, 169_900, 'Bills & Utilities', 'Home internet'],
    [11, cash.id, 35_000, 'Transport', 'Fuel'],
    [12, everyday.id, 1_200_000, 'Rent', 'Apartment rent'],
    [14, rewards.id, 87_500, 'Entertainment', 'Movie night'],
    [16, pocket.id, 23_400, 'Food & Dining', 'Merienda'],
    [19, everyday.id, 150_000, 'Health', 'Pharmacy'],
    [22, rewards.id, 298_000, 'Groceries', 'Groceries'],
    [26, cash.id, 48_000, 'Food & Dining', 'Family dinner'],
  ]
  const tags: Record<string, string[]> = { 'Lunch with team': ['work'], 'Movie night': ['date night'], 'Bus tickets': ['japan trip'] }
  for (const [d, walletId, amount, category, payee] of spend) add('expense', amount, walletId, ago(d), category, payee, undefined, tags[payee] ? { tags: tags[payee] } : {})

  add('transfer', 500_000, everyday.id, ago(3), 'Transfer', 'Top up e-wallet', pocket.id)
  add('transfer', 1_000_000, everyday.id, ago(10), 'Transfer', 'Monthly savings', savings.id)
  add('transfer', 300_000, everyday.id, ago(13), 'Transfer', 'Pay card', rewards.id)

  // Upcoming items.
  const nextDay = (day: number) => {
    let d = setDate(t, Math.min(day, endOfMonth(t).getDate()))
    if (d <= t) d = setDate(addMonths(t, 1), Math.min(day, endOfMonth(addMonths(t, 1)).getDate()))
    return toISODate(d)
  }
  const plan = (type: TxType, amount: number, walletId: string, date: string, category: string, payee: string, recurrence: Recurrence) =>
    txs.push({ id: newId(), type, amount, walletId, date, category, payee, planned: { recurrence, anchor: date } })

  // Kinsenas/katapusan: one twice-a-month payday anchored on whichever comes first.
  const payday = [nextDay(15), nextDay(31)].sort()[0]
  plan('income', 2_250_000, everyday.id, payday, 'Salary', 'Acme Corp', 'semimonthly')
  plan('expense', 512_000, everyday.id, toISODate(addDays(t, 6)), 'Bills & Utilities', 'Electricity', 'monthly')
  plan('expense', 169_900, everyday.id, toISODate(addDays(t, 11)), 'Bills & Utilities', 'Home internet', 'monthly')
  plan('expense', 1_200_000, everyday.id, toISODate(addDays(t, 17)), 'Rent', 'Apartment rent', 'monthly')
  plan('expense', 59_900, pocket.id, toISODate(addDays(t, 24)), 'Subscriptions', 'Music streaming', 'monthly')

  const rewardsId = rewards.id
  for (const card of wallets) if (card.id === rewardsId) card.payFromWalletId = everyday.id

  const budgets: Budget[] = [
    { category: 'Food & Dining', limit: 600_000 },
    { category: 'Groceries', limit: 800_000 },
    { category: 'Transport', limit: 300_000 },
    { category: 'Shopping', limit: 250_000 },
  ]

  const goals: Goal[] = [
    {
      id: newId(),
      name: 'Japan trip',
      target: 8_000_000,
      walletId: highYield.id,
      saved: 0,
      deadline: toISODate(addMonths(t, 7)),
      theme: 'sunset',
      createdAt: new Date(t).toISOString(),
    },
    { id: newId(), name: 'New laptop', target: 6_500_000, saved: 1_800_000, theme: 'violet', createdAt: new Date(t).toISOString() },
  ]

  const loanTx = newId()
  const debtId = newId()
  txs.push({ id: loanTx, type: 'expense', amount: 300_000, walletId: pocket.id, date: ago(20), category: 'Debt & loans', payee: 'Lent to Paolo', debtId })
  const debts: Debt[] = [
    {
      id: debtId,
      person: 'Paolo',
      direction: 'owed',
      principal: 300_000,
      date: ago(20),
      dueDate: toISODate(addDays(t, 10)),
      txId: loanTx,
      payments: [{ id: newId(), date: ago(5), amount: 100_000, note: 'First half' }],
    },
  ]

  // A salary loan repaid monthly, four payments in.
  const loan = { rate: 10, months: 24, method: 'amortized' as const, firstDue: toISODate(addMonths(addDays(t, 5), -4)) }
  debts.push({
    id: newId(),
    person: 'SSS salary loan',
    direction: 'owe',
    principal: 4_000_000,
    date: toISODate(addMonths(addDays(t, 5), -5)),
    loan,
    note: 'Deducted from payroll',
    payments: loanSchedule(4_000_000, loan)
      .slice(0, 4)
      .map((r) => ({ id: newId(), date: r.date, amount: r.payment })),
  })

  // A phone on 0% for 12 months, started three months ago.
  const phoneStart = toISODate(addMonths(addDays(t, -2), -3))
  const installments: Installment[] = [
    { id: newId(), walletId: rewards.id, name: 'Phone', total: 3_600_000, months: 12, monthlyRate: 0, start: phoneStart, category: 'Shopping', createdAt: `${phoneStart}T00:00:00` },
  ]

  const favorites: Favorite[] = [
    { id: newId(), type: 'expense', amount: 1_300, walletId: cash.id, category: 'Transport', payee: 'Jeep fare' },
    { id: newId(), type: 'expense', amount: 16_000, walletId: pocket.id, category: 'Food & Dining', payee: 'Morning coffee' },
    { id: newId(), type: 'expense', amount: 10_000, walletId: pocket.id, category: 'Bills & Utilities', payee: 'Prepaid load' },
  ]

  const rules: CategoryRule[] = [
    { id: newId(), match: 'meralco', type: 'expense', category: 'Bills & Utilities' },
    { id: newId(), match: 'grab', type: 'expense', category: 'Transport' },
    { id: newId(), match: 'jollibee', type: 'expense', category: 'Food & Dining' },
  ]

  return { wallets, transactions: txs, budgets, goals, debts, installments, favorites, rules, rates: { USD: 58.4 } }
}
