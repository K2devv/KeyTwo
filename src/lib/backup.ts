import type {
  Envelope,
  EnvelopePlan,
  AppData,
  BackupFile,
  Budget,
  Category,
  CategoryRule,
  Debt,
  Favorite,
  Goal,
  Installment,
  LoanTerms,
  Paluwagan,
  Challenge,
  Customer,
  BusinessSettings,
  OfwSettings,
  Settings,
  SplitGroup,
  TaxSettings,
  ThemeKey,
  Transaction,
  Wallet,
  Wish,
} from '../types'
import { defaultCategories, withUsedCategories } from './categories'
import { isISODate, RECURRENCES } from './dates'
import { THEME_KEYS } from './themes'

export const BACKUP_SCHEMA = 6
const KINDS = ['cash', 'bank', 'debit', 'ewallet', 'credit', 'investment', 'asset']
const TYPES = ['income', 'expense', 'transfer']

export const defaultSettings: Settings = {
  displayName: '',
  theme: 'system',
  balanceHidden: false,
  onboarded: false,
  notifications: false,
  budgetPeriod: 'month',
  rates: {},
  lowBalanceAlert: 0,
  emergencyMonths: 6,
  emergencyWalletIds: [],
  autoBackup: false,
}

type Restorable = Omit<AppData, 'security'>

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isInt = (v: unknown): v is number => Number.isInteger(v)
const isPosInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)
const theme = (v: unknown): ThemeKey => (THEME_KEYS.includes(v as ThemeKey) ? (v as ThemeKey) : 'slate')

class BackupError extends Error {}
const fail = (msg: string): never => {
  throw new BackupError(msg)
}

/**
 * Checks a parsed backup file thoroughly and returns clean data ready to load, filling safe
 * defaults for optional fields. Throws an Error with a message a person can act on.
 */
export function validateBackup(input: unknown): Restorable {
  if (!isObj(input) || input.app !== 'keytwo') fail('This file is not a KeyTwo backup.')
  const d = input as Record<string, unknown>
  const version = d.schemaVersion ?? 1
  if (version !== 1 && version !== 3 && version !== 4 && version !== 5 && version !== BACKUP_SCHEMA) {
    fail(
      typeof version === 'number' && version > BACKUP_SCHEMA
        ? 'This backup was made by a newer version of KeyTwo. Update the app, then try again.'
        : 'This backup has an unknown format version.',
    )
  }
  if (!Array.isArray(d.wallets) || !Array.isArray(d.transactions) || !isObj(d.settings))
    fail('The backup is missing wallets, transactions or settings.')

  const walletIds = new Set<string>()
  const wallets: Wallet[] = (d.wallets as unknown[]).map((raw, i) => {
    const n = i + 1
    if (!isObj(raw)) return fail(`Wallet ${n} in the backup is not valid.`)
    const id = str(raw.id) ?? fail(`Wallet ${n} has no id.`)
    if (walletIds.has(id)) fail(`Two wallets in the backup share the id "${id}".`)
    walletIds.add(id)
    const name = str(raw.name) ?? fail(`Wallet ${n} has no name.`)
    if (!KINDS.includes(raw.kind as string)) fail(`Wallet "${name}" has an unknown type (${String(raw.kind)}).`)
    if (!isInt(raw.openingBalance)) fail(`Wallet "${name}" has an invalid starting balance.`)
    if (raw.creditLimit !== undefined && !(isInt(raw.creditLimit) && raw.creditLimit >= 0)) fail(`Wallet "${name}" has an invalid credit limit.`)
    const day = (v: unknown) => (isInt(v) && v >= 1 && v <= 31 ? v : undefined)
    return {
      id,
      name,
      kind: raw.kind as Wallet['kind'],
      theme: theme(raw.theme),
      openingBalance: raw.openingBalance as number,
      creditLimit: raw.creditLimit as number | undefined,
      last4: typeof raw.last4 === 'string' && /^\d{1,4}$/.test(raw.last4) ? raw.last4 : undefined,
      provider: str(raw.provider),
      order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : i,
      archived: raw.archived === true,
      statementDay: day(raw.statementDay),
      dueDay: day(raw.dueDay),
      payFromWalletId: str(raw.payFromWalletId),
      billDismissed: isISODate(raw.billDismissed) ? raw.billDismissed : undefined,
      currency: typeof raw.currency === 'string' && /^[A-Z]{3}$/.test(raw.currency) && raw.currency !== 'PHP' ? raw.currency : undefined,
      lowBalance: isInt(raw.lowBalance) ? raw.lowBalance : undefined,
      interestRate: typeof raw.interestRate === 'number' && raw.interestRate >= 0 && raw.interestRate < 100 ? raw.interestRate : undefined,
      maturityDate: isISODate(raw.maturityDate) ? raw.maturityDate : undefined,
    }
  })
  const foreignWallets = new Set(wallets.filter((w) => w.currency).map((w) => w.id))
  for (const w of wallets) if (w.payFromWalletId && !walletIds.has(w.payFromWalletId)) w.payFromWalletId = undefined

  const txIds = new Set<string>()
  const transactions: Transaction[] = (d.transactions as unknown[]).map((raw, i) => {
    const n = i + 1
    if (!isObj(raw)) return fail(`Transaction ${n} in the backup is not valid.`)
    const id = str(raw.id) ?? fail(`Transaction ${n} has no id.`)
    if (txIds.has(id)) fail(`Two transactions in the backup share the id "${id}".`)
    txIds.add(id)
    if (!TYPES.includes(raw.type as string)) fail(`Transaction ${n} has an unknown type (${String(raw.type)}).`)
    if (!isPosInt(raw.amount)) fail(`Transaction ${n} has an invalid amount. Amounts must be whole centavos above zero.`)
    if (!isISODate(raw.date)) fail(`Transaction ${n} has a bad date (${String(raw.date)}).`)
    const walletId = str(raw.walletId) ?? ''
    if (!walletIds.has(walletId)) fail(`Transaction ${n} points at a wallet that isn't in the backup.`)
    let toWalletId: string | undefined
    if (raw.type === 'transfer') {
      toWalletId = str(raw.toWalletId)
      if (!toWalletId || !walletIds.has(toWalletId)) fail(`Transfer ${n} points at a wallet that isn't in the backup.`)
      if (toWalletId === walletId) fail(`Transfer ${n} moves money from a wallet to itself.`)
    }
    let planned: Transaction['planned']
    if (raw.planned !== undefined && raw.planned !== null) {
      const p = raw.planned
      if (!isObj(p) || !RECURRENCES.includes(p.recurrence as never)) fail(`Planned item ${n} has an unknown repeat setting.`)
      const pp = p as Record<string, unknown>
      planned = { recurrence: pp.recurrence as NonNullable<Transaction['planned']>['recurrence'], anchor: isISODate(pp.anchor) ? pp.anchor : (raw.date as string) }
    }
    let splits: Transaction['splits']
    if (Array.isArray(raw.splits) && raw.splits.length && raw.type !== 'transfer') {
      splits = raw.splits.map((sp: unknown) => {
        if (!isObj(sp) || !str(sp.category) || !isPosInt(sp.amount)) return fail(`Transaction ${n} has an invalid split.`)
        return { category: (sp.category as string).trim(), amount: sp.amount }
      })
      if (splits.reduce((sum, sp) => sum + sp.amount, 0) !== raw.amount) fail(`The splits of transaction ${n} don't add up to its amount.`)
    }
    const native = isPosInt(raw.native) && foreignWallets.has(walletId) ? raw.native : undefined
    const toNative = isPosInt(raw.toNative) && toWalletId && foreignWallets.has(toWalletId) ? raw.toNative : undefined
    if (foreignWallets.has(walletId) && native === undefined) fail(`Transaction ${n} is in a foreign-currency wallet but has no amount in that currency.`)
    if (toWalletId && foreignWallets.has(toWalletId) && toNative === undefined) fail(`Transfer ${n} goes into a foreign-currency wallet but has no amount in that currency.`)
    const foreign =
      isObj(raw.foreign) && typeof raw.foreign.currency === 'string' && /^[A-Z]{3}$/.test(raw.foreign.currency) && isPosInt(raw.foreign.amount)
        ? { currency: raw.foreign.currency, amount: raw.foreign.amount }
        : undefined
    const tags = Array.isArray(raw.tags) ? [...new Set(raw.tags.filter((t: unknown): t is string => typeof t === 'string' && !!t.trim()).map((t: string) => t.trim().slice(0, 24)))] : []
    const receipts = Array.isArray(raw.receipts) ? raw.receipts.filter((r: unknown): r is string => typeof r === 'string' && !!r) : []
    return {
      id,
      type: raw.type as Transaction['type'],
      amount: raw.amount as number,
      walletId,
      toWalletId,
      category: raw.type === 'transfer' ? 'Transfer' : (str(raw.category) ?? 'Other'),
      payee: str(raw.payee),
      note: str(raw.note),
      date: raw.date as string,
      planned,
      debtId: str(raw.debtId),
      cardBillFor: str(raw.cardBillFor),
      native,
      toNative,
      foreign,
      splits,
      tags: tags.length ? tags : undefined,
      receipts: receipts.length ? receipts : undefined,
      adjustment: raw.adjustment === true || undefined,
      installmentId: str(raw.installmentId),
      installmentIndex: isInt(raw.installmentIndex) && raw.installmentIndex >= 0 ? raw.installmentIndex : undefined,
      by: typeof raw.by === 'string' && raw.by.trim() ? raw.by.slice(0, 24) : undefined,
    }
  })

  const categories: Category[] = Array.isArray(d.categories)
    ? (d.categories as unknown[]).flatMap((raw) =>
        isObj(raw) && str(raw.name) && (raw.type === 'income' || raw.type === 'expense')
          ? [{ name: (raw.name as string).trim(), type: raw.type, color: typeof raw.color === 'string' ? raw.color : '#64748b' } as Category]
          : [],
      )
    : defaultCategories()

  const budgets: Budget[] = Array.isArray(d.budgets)
    ? (d.budgets as unknown[]).flatMap((raw) =>
        isObj(raw) && str(raw.category) && isPosInt(raw.limit)
          ? [
              {
                category: raw.category as string,
                limit: raw.limit,
                rollover: raw.rollover === true || undefined,
                rolloverSince: raw.rollover === true && isISODate(raw.rolloverSince) ? raw.rolloverSince : undefined,
              },
            ]
          : [],
      )
    : []

  const goals: Goal[] = Array.isArray(d.goals)
    ? (d.goals as unknown[]).map((raw, i) => {
        if (!isObj(raw) || !str(raw.id) || !str(raw.name) || !isPosInt(raw.target)) return fail(`Goal ${i + 1} in the backup is not valid.`)
        return {
          id: raw.id as string,
          name: raw.name as string,
          target: raw.target,
          walletId: typeof raw.walletId === 'string' && walletIds.has(raw.walletId) ? raw.walletId : undefined,
          saved: isInt(raw.saved) ? Math.max(0, raw.saved) : 0,
          deadline: isISODate(raw.deadline) ? raw.deadline : undefined,
          theme: theme(raw.theme),
          createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
          kind: raw.kind === 'fund' ? ('fund' as const) : undefined,
          repeat: raw.repeat === 'yearly' ? ('yearly' as const) : undefined,
        }
      })
    : []

  const debts: Debt[] = Array.isArray(d.debts)
    ? (d.debts as unknown[]).map((raw, i) => {
        const n = i + 1
        if (!isObj(raw) || !str(raw.id) || !str(raw.person)) return fail(`Debt ${n} in the backup is not valid.`)
        if (raw.direction !== 'owe' && raw.direction !== 'owed') fail(`Debt ${n} has an unknown direction.`)
        if (!isPosInt(raw.principal)) fail(`Debt ${n} has an invalid amount.`)
        if (!isISODate(raw.date)) fail(`Debt ${n} has a bad date.`)
        const payments = Array.isArray(raw.payments) ? raw.payments : []
        return {
          id: raw.id as string,
          person: raw.person as string,
          direction: raw.direction as Debt['direction'],
          principal: raw.principal as number,
          date: raw.date as string,
          dueDate: isISODate(raw.dueDate) ? raw.dueDate : undefined,
          note: str(raw.note),
          txId: typeof raw.txId === 'string' && txIds.has(raw.txId) ? raw.txId : undefined,
          loan: loanTerms(raw.loan),
          payments: payments.map((p: unknown, j: number) => {
            if (!isObj(p) || !str(p.id) || !isPosInt(p.amount) || !isISODate(p.date)) return fail(`Payment ${j + 1} of debt ${n} is not valid.`)
            return {
              id: p.id as string,
              amount: p.amount as number,
              date: p.date as string,
              note: str(p.note),
              txId: typeof p.txId === 'string' && txIds.has(p.txId) ? p.txId : undefined,
            }
          }),
        }
      })
    : []

  const installments: Installment[] = Array.isArray(d.installments)
    ? (d.installments as unknown[]).flatMap((raw) =>
        isObj(raw) &&
        str(raw.id) &&
        str(raw.name) &&
        typeof raw.walletId === 'string' &&
        walletIds.has(raw.walletId) &&
        isPosInt(raw.total) &&
        isPosInt(raw.months) &&
        isISODate(raw.start)
          ? [
              {
                id: raw.id as string,
                walletId: raw.walletId,
                name: raw.name as string,
                total: raw.total,
                months: Math.min(raw.months, 120),
                monthlyRate: typeof raw.monthlyRate === 'number' && raw.monthlyRate >= 0 && raw.monthlyRate < 20 ? raw.monthlyRate : 0,
                start: raw.start,
                category: str(raw.category) ?? 'Other',
                createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
              },
            ]
          : [],
      )
    : []

  const favorites: Favorite[] = Array.isArray(d.favorites)
    ? (d.favorites as unknown[]).flatMap((raw) =>
        isObj(raw) && str(raw.id) && TYPES.includes(raw.type as string) && isPosInt(raw.amount) && typeof raw.walletId === 'string' && walletIds.has(raw.walletId)
          ? [
              {
                id: raw.id as string,
                type: raw.type as Favorite['type'],
                amount: raw.amount,
                walletId: raw.walletId,
                toWalletId: typeof raw.toWalletId === 'string' && walletIds.has(raw.toWalletId) ? raw.toWalletId : undefined,
                category: raw.type === 'transfer' ? 'Transfer' : (str(raw.category) ?? 'Other'),
                payee: str(raw.payee),
                tags: Array.isArray(raw.tags) ? raw.tags.filter((t: unknown): t is string => typeof t === 'string') : undefined,
              },
            ]
          : [],
      ).filter((f) => f.type !== 'transfer' || f.toWalletId)
    : []

  const rules: CategoryRule[] = Array.isArray(d.rules)
    ? (d.rules as unknown[]).flatMap((raw) =>
        isObj(raw) && str(raw.id) && str(raw.match) && str(raw.category) && (raw.type === 'income' || raw.type === 'expense')
          ? [{ id: raw.id as string, match: (raw.match as string).trim(), category: raw.category as string, type: raw.type }]
          : [],
      )
    : []

  const s = d.settings as Record<string, unknown>
  const envelopePlan = (raw: unknown): EnvelopePlan | undefined => {
    if (!isObj(raw) || !Array.isArray(raw.items)) return undefined
    const items = (raw.items as unknown[]).flatMap((e): Envelope[] =>
      isObj(e) && str(e.id) && str(e.name) && isInt(e.amount) && e.amount >= 0
        ? [{ id: e.id as string, name: (e.name as string).slice(0, 40), amount: e.amount, category: typeof e.category === 'string' ? e.category : undefined, savings: e.savings === true || undefined }]
        : [],
    )
    return { items, payAmount: isPosInt(raw.payAmount) ? raw.payAmount : undefined }
  }
  const rates: Record<string, number> = {}
  if (isObj(s.rates)) for (const [k, v] of Object.entries(s.rates)) if (/^[A-Z]{3}$/.test(k) && typeof v === 'number' && v > 0 && Number.isFinite(v)) rates[k] = v
  const settings: Settings = {
    ...defaultSettings,
    displayName: typeof s.displayName === 'string' ? s.displayName.slice(0, 24) : '',
    theme: s.theme === 'dark' || s.theme === 'light' ? s.theme : 'system',
    balanceHidden: s.balanceHidden === true,
    notifications: s.notifications === true,
    lastBackupAt: typeof s.lastBackupAt === 'string' ? s.lastBackupAt : undefined,
    onboarded: true,
    budgetPeriod: s.budgetPeriod === 'cycle' ? 'cycle' : 'month',
    rates,
    lowBalanceAlert: isInt(s.lowBalanceAlert) && s.lowBalanceAlert >= 0 ? s.lowBalanceAlert : 0,
    emergencyMonths: isInt(s.emergencyMonths) && s.emergencyMonths >= 1 && s.emergencyMonths <= 24 ? s.emergencyMonths : 6,
    emergencyWalletIds: Array.isArray(s.emergencyWalletIds) ? s.emergencyWalletIds.filter((id: unknown): id is string => typeof id === 'string' && walletIds.has(id)) : [],
    // Automatic backups need a folder chosen on this device, so they start off after a restore.
    autoBackup: false,
    weeklyDigest: s.weeklyDigest === true || undefined,
    spendAlerts: s.spendAlerts === true || undefined,
    autoCapture: s.autoCapture === true || undefined,
    tax: taxSettings(s.tax),
    netWorthGoal:
      isObj(s.netWorthGoal) && isPosInt(s.netWorthGoal.target)
        ? { target: s.netWorthGoal.target, by: isISODate(s.netWorthGoal.by) ? s.netWorthGoal.by : undefined }
        : undefined,
    household: s.household === true || undefined,
    // The language is chosen per device; a restore keeps the default.
    business: businessSettings(s.business, walletIds),
    ofw: ofwSettings(s.ofw),
    recurringDismissed: Array.isArray(s.recurringDismissed) ? s.recurringDismissed.filter((k: unknown): k is string => typeof k === 'string').slice(0, 500) : undefined,
    envelopes: envelopePlan(s.envelopes),
    paydaySetupDone: s.paydaySetupDone === true || undefined,
  }

  return {
    wallets,
    transactions,
    settings,
    categories: withUsedCategories(categories, transactions),
    budgets,
    goals,
    debts,
    installments,
    favorites,
    rules,
    groups: arr(d.groups).flatMap(splitGroup),
    paluwagans: arr(d.paluwagans).flatMap(paluwagan),
    wishes: arr(d.wishes).flatMap(wish),
    challenges: arr(d.challenges).flatMap(challenge),
    customers: arr(d.customers).flatMap(customer),
  }
}

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const name24 = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : undefined)
const created = (v: unknown) => (typeof v === 'string' ? v : new Date().toISOString())

function taxSettings(raw: unknown): TaxSettings | undefined {
  if (!isObj(raw)) return undefined
  return {
    enabled: raw.enabled === true,
    regime: raw.regime === 'graduated' ? 'graduated' : '8',
    categories: arr(raw.categories).filter((c): c is string => typeof c === 'string'),
  }
}

function splitGroup(raw: unknown): SplitGroup[] {
  if (!isObj(raw) || !str(raw.id) || !name24(raw.name)) return []
  const members = [...new Set(arr(raw.members).map(name24).filter((m): m is string => !!m))]
  if (members.length < 1) return []
  const known = new Set(members)
  return [
    {
      id: raw.id as string,
      name: name24(raw.name)!,
      members,
      expenses: arr(raw.expenses).flatMap((e) => {
        if (!isObj(e) || !str(e.id) || !isPosInt(e.amount) || !isISODate(e.date) || !known.has(e.paidBy as string)) return []
        const shares = arr(e.shares).filter((m): m is string => typeof m === 'string' && known.has(m))
        return shares.length ? [{ id: e.id as string, label: name24(e.label) ?? 'Expense', amount: e.amount, date: e.date, paidBy: e.paidBy as string, shares }] : []
      }),
      settlements: arr(raw.settlements).flatMap((x) =>
        isObj(x) && str(x.id) && isPosInt(x.amount) && isISODate(x.date) && known.has(x.from as string) && known.has(x.to as string) && x.from !== x.to
          ? [{ id: x.id as string, from: x.from as string, to: x.to as string, amount: x.amount, date: x.date }]
          : [],
      ),
      archived: raw.archived === true || undefined,
      createdAt: created(raw.createdAt),
    },
  ]
}

const FREQS = ['weekly', 'biweekly', 'semimonthly', 'monthly']

function paluwagan(raw: unknown): Paluwagan[] {
  if (!isObj(raw) || !str(raw.id) || !name24(raw.name) || !isPosInt(raw.amount) || !isISODate(raw.start)) return []
  if (!isPosInt(raw.slots) || raw.slots > 60 || !isPosInt(raw.mySlot) || raw.mySlot > raw.slots) return []
  const slots = raw.slots
  return [
    {
      id: raw.id as string,
      name: name24(raw.name)!,
      amount: raw.amount,
      frequency: FREQS.includes(raw.frequency as string) ? (raw.frequency as Paluwagan['frequency']) : 'monthly',
      start: raw.start,
      slots,
      mySlot: raw.mySlot,
      paid: [...new Set(arr(raw.paid).filter((n): n is number => isInt(n) && n >= 0 && n < slots))].sort((a, b) => a - b),
      received: raw.received === true,
      createdAt: created(raw.createdAt),
    },
  ]
}

function wish(raw: unknown): Wish[] {
  if (!isObj(raw) || !str(raw.id) || !name24(raw.name) || !isPosInt(raw.price)) return []
  return [
    {
      id: raw.id as string,
      name: name24(raw.name)!,
      price: raw.price,
      target: isPosInt(raw.target) ? raw.target : undefined,
      store: name24(raw.store),
      url: typeof raw.url === 'string' && /^https?:\/\//.test(raw.url) ? raw.url.slice(0, 500) : undefined,
      history: arr(raw.history).flatMap((h) => (isObj(h) && isISODate(h.date) && isPosInt(h.price) ? [{ date: h.date, price: h.price }] : [])),
      bought: raw.bought === true || undefined,
      createdAt: created(raw.createdAt),
    },
  ]
}

const isInteger = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

function challenge(raw: unknown): Challenge[] {
  if (!isObj(raw) || !str(raw.id) || !name24(raw.name) || !isISODate(raw.start)) return []
  const kind = raw.kind === 'coin' || raw.kind === 'nospend' ? raw.kind : raw.kind === '52week' ? '52week' : null
  if (!kind) return []
  return [
    {
      id: raw.id as string,
      kind,
      name: name24(raw.name)!,
      start: raw.start,
      step: isPosInt(raw.step) ? raw.step : 0,
      weeks: [...new Set(arr(raw.weeks).filter((n): n is number => isInteger(n) && n >= 1 && n <= 52))].sort((a, b) => a - b),
      coins: arr(raw.coins).filter((d): d is string => isISODate(d)).slice(0, 5000),
      target: isPosInt(raw.target) ? raw.target : undefined,
      walletId: str(raw.walletId) ? (raw.walletId as string) : undefined,
      archived: raw.archived === true || undefined,
      createdAt: created(raw.createdAt),
    },
  ]
}

function customer(raw: unknown): Customer[] {
  if (!isObj(raw) || !str(raw.id) || !name24(raw.name)) return []
  return [
    {
      id: raw.id as string,
      name: name24(raw.name)!,
      note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 200) : undefined,
      entries: arr(raw.entries).flatMap((e) =>
        isObj(e) && str(e.id) && isISODate(e.date) && isInteger(e.amount) && e.amount !== 0 && Math.abs(e.amount) <= 1e13
          ? [{ id: e.id as string, date: e.date, amount: e.amount, note: typeof e.note === 'string' && e.note.trim() ? e.note.trim().slice(0, 80) : undefined }]
          : [],
      ),
      archived: raw.archived === true || undefined,
      createdAt: created(raw.createdAt),
    },
  ]
}

function businessSettings(raw: unknown, walletIds: Set<string>): BusinessSettings | undefined {
  if (!isObj(raw)) return undefined
  return {
    enabled: raw.enabled === true,
    name: name24(raw.name),
    walletIds: arr(raw.walletIds).filter((id): id is string => typeof id === 'string' && walletIds.has(id)),
  }
}

function ofwSettings(raw: unknown): OfwSettings | undefined {
  if (!isObj(raw) || typeof raw.currency !== 'string' || !/^[A-Z]{3}$/.test(raw.currency)) return undefined
  return {
    enabled: raw.enabled === true,
    currency: raw.currency,
    salary: isPosInt(raw.salary) ? raw.salary : undefined,
    channels: arr(raw.channels).flatMap((c) =>
      isObj(c) && str(c.id) && name24(c.name) && isInteger(c.fee) && c.fee >= 0 && typeof c.rate === 'number' && c.rate > 0 && Number.isFinite(c.rate)
        ? [{ id: c.id as string, name: name24(c.name)!, fee: c.fee, rate: c.rate }]
        : [],
    ),
    familyCategories: arr(raw.familyCategories).filter((c): c is string => typeof c === 'string'),
  }
}

function loanTerms(raw: unknown): LoanTerms | undefined {
  if (!isObj(raw)) return undefined
  if (typeof raw.rate !== 'number' || raw.rate < 0 || raw.rate > 100) return undefined
  if (!isPosInt(raw.months) || raw.months > 600 || !isISODate(raw.firstDue)) return undefined
  return { rate: raw.rate, months: raw.months, method: raw.method === 'addon' ? 'addon' : 'amortized', firstDue: raw.firstDue }
}

export function makeBackup(data: AppData): BackupFile {
  const { security: _security, ...rest } = data
  return { app: 'keytwo', schemaVersion: BACKUP_SCHEMA, exportedAt: new Date().toISOString(), ...rest }
}

/** Saves text as a file through the browser's download flow. */
export function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const backupFilename = (ext: 'json' | 'csv', d = new Date()) => `keytwo-${ext === 'csv' ? 'transactions' : 'backup'}-${d.toISOString().slice(0, 10)}.${ext}`
