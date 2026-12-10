import { defaultSettings } from '../lib/backup'
import { defaultCategories, withUsedCategories } from '../lib/categories'
import type { AppData, Category, Security, Transaction, Wallet } from '../types'

/** The saved data's schema version and how older versions are upgraded. */

type Data = AppData

export const STORE_VERSION = 6

export const defaultSecurity: Security = { autoLockMinutes: 5 }

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

/** Upgrades persisted data from older schema versions. */
export function migratePersisted(persisted: unknown, version: number): Data {
  const p = (persisted ?? {}) as Partial<Data>
  const transactions = arr<Transaction>(p.transactions)
  const data: Data = {
    wallets: arr<Wallet>(p.wallets),
    transactions,
    settings: { ...defaultSettings, ...p.settings },
    // v1–v2 had fixed categories; v3 stores them so they can be edited.
    categories: withUsedCategories(arr<Category>(p.categories).length ? arr<Category>(p.categories) : defaultCategories(), transactions),
    budgets: arr(p.budgets),
    goals: arr(p.goals),
    debts: arr(p.debts),
    // v4: installments, favourites and category rules.
    installments: arr(p.installments),
    favorites: arr(p.favorites),
    rules: arr(p.rules),
    // v5: barkada split groups, paluwagan and the wishlist.
    groups: arr(p.groups),
    paluwagans: arr(p.paluwagans),
    wishes: arr(p.wishes),
    // v6: ipon challenges and the business listahan.
    challenges: arr(p.challenges),
    customers: arr(p.customers),
    security: { ...defaultSecurity, ...p.security },
  }
  if (version < 2) data.settings.theme = data.settings.theme ?? 'system'
  return data
}

export const emptyData = (): Data => ({
  wallets: [],
  transactions: [],
  settings: { ...defaultSettings },
  categories: defaultCategories(),
  budgets: [],
  goals: [],
  debts: [],
  installments: [],
  favorites: [],
  rules: [],
  groups: [],
  paluwagans: [],
  wishes: [],
  challenges: [],
  customers: [],
  security: { ...defaultSecurity },
})
