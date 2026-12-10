import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { makeBackup, validateBackup } from '../lib/backup'
import { ADJUSTMENT_CATEGORY, DEBT_CATEGORY, defaultCategories, FALLBACK_CATEGORY, withUsedCategories } from '../lib/categories'
import { todayISO } from '../lib/dates'
import { isForeign, nextDueAfter, rateFor, syncCardBills, walletBalances } from '../lib/derive'
import { newId } from '../lib/id'
import { syncInstallments } from '../lib/loans'
import { makeDemoData } from '../lib/seed'
import type { AppData, Debt, DebtPayment, Transaction } from '../types'
import { DATA_NAME, dataStorage, isDataKey, markHydrated, onOtherTabSaved } from './db'
import { resetVault, updateMirror } from './vault'
import type { Actions } from './storeTypes'
import { STORE_VERSION, migratePersisted, emptyData } from './migrate'

export { defaultSecurity, migratePersisted, STORE_VERSION } from './migrate'
export type { BulkPatch, FriendShare, ItemKinds, PostOptions, SharedExpense, WalletRemoval } from './storeTypes'
export { validateBackup }

type Data = AppData

export const STORE_KEY = DATA_NAME
const tagged = (tags: string[] | undefined, add?: string, remove?: string): string[] | undefined => {
  let next = tags ?? []
  if (remove) next = next.filter((t) => t !== remove)
  if (add && !next.includes(add)) next = [...next, add]
  return next.length ? next : undefined
}

/** Renames a category inside split lines. */
const renameSplits = (t: Transaction, from: string, to: string): Transaction =>
  t.splits?.some((s) => s.category === from) ? { ...t, splits: t.splits.map((s) => (s.category === from ? { ...s, category: to } : s)) } : t

let resolveReady: () => void = () => undefined
const ready = new Promise<void>((r) => (resolveReady = r))

/** Resolves once the saved data has been loaded (or found locked). Render after this. */
export const whenStoreReady = () => ready

const withoutIds = (txs: Transaction[], ids: Set<string>) => txs.filter((t) => !ids.has(t.id))

export const useStore = create<Data & Actions>()(
  persist(
    (set, get) => ({
      ...emptyData(),

      addWallet: (w) => {
        const id = newId()
        set((s) => ({
          wallets: [...s.wallets, { ...w, id, archived: false, order: Math.max(-1, ...s.wallets.map((x) => x.order)) + 1 }],
        }))
        return id
      },
      updateWallet: (id, patch) => set((s) => ({ wallets: s.wallets.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
      deleteWallet: (id) => {
        const { wallets, transactions } = get()
        const wallet = wallets.find((w) => w.id === id)
        if (!wallet) return null
        const removed = transactions.filter((t) => t.walletId === id || t.toWalletId === id)
        // Posted transfers to/from other wallets: keep those wallets' balances by moving the effect into their opening balance.
        const shift = new Map<string, number>()
        for (const t of removed) {
          if (t.planned || t.type !== 'transfer' || !t.toWalletId) continue
          const other = t.walletId === id ? t.toWalletId : t.walletId
          shift.set(other, (shift.get(other) ?? 0) + (t.walletId === id ? t.amount : -t.amount))
        }
        const adjusted = wallets.filter((w) => shift.has(w.id)).map((w) => ({ id: w.id, openingBalance: w.openingBalance }))
        const removedIds = new Set(removed.map((t) => t.id))
        const { installments, favorites, settings } = get()
        const goneInstallments = installments.filter((i) => i.walletId === id)
        const goneFavorites = favorites.filter((f) => f.walletId === id || f.toWalletId === id)
        set({
          wallets: wallets
            .filter((w) => w.id !== id)
            .map((w) => (shift.has(w.id) ? { ...w, openingBalance: w.openingBalance + shift.get(w.id)! } : w))
            .map((w) => (w.payFromWalletId === id ? { ...w, payFromWalletId: undefined } : w)),
          transactions: withoutIds(transactions, removedIds),
          goals: get().goals.map((g) => (g.walletId === id ? { ...g, walletId: undefined, saved: 0 } : g)),
          installments: installments.filter((i) => i.walletId !== id),
          favorites: favorites.filter((f) => !goneFavorites.includes(f)),
          settings: settings.emergencyWalletIds.includes(id) ? { ...settings, emergencyWalletIds: settings.emergencyWalletIds.filter((x) => x !== id) } : settings,
        })
        return { wallet, transactions: removed, adjusted, installments: goneInstallments, favorites: goneFavorites }
      },
      restoreWallet: ({ wallet, transactions: txs, adjusted = [], installments = [], favorites = [] }) =>
        set((s) => {
          const prev = new Map(adjusted.map((a) => [a.id, a.openingBalance]))
          const have = new Set(s.transactions.map((t) => t.id))
          return {
            wallets: [
              ...s.wallets.map((w) => (prev.has(w.id) ? { ...w, openingBalance: prev.get(w.id)! } : w)),
              ...(s.wallets.some((w) => w.id === wallet.id) ? [] : [wallet]),
            ],
            transactions: [...s.transactions, ...txs.filter((t) => !have.has(t.id))],
            installments: [...s.installments, ...installments.filter((i) => !s.installments.some((x) => x.id === i.id))],
            favorites: [...s.favorites, ...favorites.filter((f) => !s.favorites.some((x) => x.id === f.id))],
          }
        }),
      checkBalance: (walletId, actual, note) => {
        const { wallets, transactions } = get()
        const wallet = wallets.find((w) => w.id === walletId)
        if (!wallet) return null
        const diff = actual - walletBalances([wallet], transactions)[walletId]
        if (diff === 0) return null
        const valued = wallet.kind === 'investment' || wallet.kind === 'asset'
        const foreign = isForeign(wallet)
        const rate = rateFor(wallet.currency, get().settings.rates)
        const id = newId()
        const tx: Transaction = {
          id,
          type: diff > 0 ? 'income' : 'expense',
          amount: foreign ? Math.max(1, Math.round(Math.abs(diff) * rate)) : Math.abs(diff),
          native: foreign ? Math.abs(diff) : undefined,
          walletId,
          category: ADJUSTMENT_CATEGORY,
          payee: valued ? 'Value update' : 'Balance check',
          note: note?.trim() || undefined,
          date: todayISO(),
          adjustment: true,
        }
        set((s) => ({ transactions: [...s.transactions, tx] }))
        return id
      },
      reorderWallets: (orderedIds) =>
        set((s) => {
          const pos = new Map(orderedIds.map((id, i) => [id, i]))
          return { wallets: s.wallets.map((w) => (pos.has(w.id) ? { ...w, order: pos.get(w.id)! } : w)) }
        }),

      addTransaction: (tx) => {
        const id = newId()
        const { household, displayName } = get().settings
        const by = household && !tx.planned && !tx.by && displayName.trim() ? displayName.trim() : tx.by
        set((s) => ({ transactions: [...s.transactions, { ...tx, ...(by ? { by } : {}), id }] }))
        return id
      },
      saveItem: (kind, item) =>
        set((s) => {
          const list = s[kind] as { id: string }[]
          const next = list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]
          return { [kind]: next } as Partial<Data>
        }),
      removeItem: (kind, id) => {
        const found = (get()[kind] as { id: string }[]).find((x) => x.id === id) ?? null
        if (found) set((s) => ({ [kind]: (s[kind] as { id: string }[]).filter((x) => x.id !== id) }) as Partial<Data>)
        return found as never
      },
      updateTransaction: (id, patch) =>
        set((s) => ({ transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteTransaction: (id) => {
        const tx = get().transactions.find((t) => t.id === id) ?? null
        if (tx) set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) }))
        return tx
      },
      restoreTransactions: (txs) =>
        set((s) => {
          const have = new Set(s.transactions.map((t) => t.id))
          return { transactions: [...s.transactions, ...txs.filter((t) => !have.has(t.id))] }
        }),

      importTransactions: (rows) => {
        const added = rows.map((r) => ({ ...r, id: newId() }))
        set((s) => {
          const transactions = [...s.transactions, ...added]
          return { transactions, categories: withUsedCategories(s.categories, transactions) }
        })
        return added.map((t) => t.id)
      },

      postPlanned: (id, opts = {}) => {
        const item = get().transactions.find((t) => t.id === id)
        if (!item?.planned) return null
        const { planned: _planned, cardBillFor: _card, ...rest } = item
        const posted: Transaction = {
          ...rest,
          id: newId(),
          date: opts.date ?? todayISO(),
          amount: opts.amount && opts.amount > 0 ? opts.amount : item.amount,
          walletId: opts.walletId ?? item.walletId,
        }
        const next = nextDueAfter(item)
        set((s) => ({
          transactions: [...s.transactions.flatMap((t) => (t.id !== id ? [t] : next ? [{ ...t, date: next }] : [])), posted],
        }))
        // A partial card payment leaves a smaller bill behind.
        if (item.cardBillFor) get().syncCardBills()
        return posted.id
      },
      skipPlanned: (id) => {
        const item = get().transactions.find((t) => t.id === id)
        if (!item?.planned) return
        if (item.cardBillFor) {
          const statement = item.note?.replace('Statement of ', '')
          set((s) => ({
            wallets: s.wallets.map((w) => (w.id === item.cardBillFor ? { ...w, billDismissed: statement } : w)),
            transactions: s.transactions.filter((t) => t.id !== id),
          }))
          return
        }
        const next = nextDueAfter(item)
        set((s) => ({
          transactions: s.transactions.flatMap((t) => (t.id !== id ? [t] : next ? [{ ...t, date: next }] : [])),
        }))
      },
      syncCardBills: () => {
        const { wallets, transactions } = get()
        const next = syncCardBills(wallets, transactions, new Date(), newId)
        if (next) set({ transactions: next })
      },
      syncInstallments: () => {
        const { installments, transactions } = get()
        const next = syncInstallments(installments, transactions, new Date(), newId)
        if (next) set({ transactions: next })
      },

      bulkUpdate: (ids, patch) => {
        const wanted = new Set(ids)
        const previous: Transaction[] = []
        const walletOk = patch.walletId ? get().wallets.some((w) => w.id === patch.walletId && !isForeign(w)) : false
        set((s) => ({
          transactions: s.transactions.map((t) => {
            if (!wanted.has(t.id)) return t
            let next = t
            if (patch.category && t.type === patch.category.type && !t.debtId && !t.adjustment) {
              next = { ...next, category: patch.category.name, splits: undefined }
            }
            if (walletOk && patch.walletId !== t.toWalletId && !t.native && !t.cardBillFor) next = { ...next, walletId: patch.walletId! }
            if (patch.addTag || patch.removeTag) next = { ...next, tags: tagged(next.tags, patch.addTag, patch.removeTag) }
            if (next !== t) previous.push(t)
            return next
          }),
        }))
        return previous
      },
      deleteTransactions: (ids) => {
        const wanted = new Set(ids)
        const removed = get().transactions.filter((t) => wanted.has(t.id))
        if (removed.length) set((s) => ({ transactions: s.transactions.filter((t) => !wanted.has(t.id)) }))
        return removed
      },
      replaceTransactions: (previous) =>
        set((s) => {
          const byId = new Map(previous.map((t) => [t.id, t]))
          return { transactions: s.transactions.map((t) => byId.get(t.id) ?? t) }
        }),
      addSharedExpense: (tx, shares) => {
        const valid = shares.filter((sh) => sh.person.trim() && sh.amount > 0)
        const friendsTotal = valid.reduce((sum, sh) => sum + sh.amount, 0)
        const mine = tx.amount - friendsTotal
        const txs: Transaction[] = []
        const debts: Debt[] = []
        const what = tx.payee || tx.category
        if (mine > 0) txs.push({ ...tx, id: newId(), amount: mine, note: tx.note ?? `Your share of ${what}` })
        for (const sh of valid) {
          const debtId = newId()
          const txId = newId()
          txs.push({
            id: txId,
            type: 'expense',
            amount: sh.amount,
            walletId: tx.walletId,
            category: DEBT_CATEGORY,
            payee: `${sh.person.trim()}'s share: ${what}`,
            date: tx.date,
            debtId,
            tags: tx.tags,
          })
          debts.push({ id: debtId, person: sh.person.trim(), direction: 'owed', principal: sh.amount, date: tx.date, note: `Share of ${what}`, payments: [], txId })
        }
        set((s) => ({ transactions: [...s.transactions, ...txs], debts: [...s.debts, ...debts] }))
        return { txIds: txs.map((t) => t.id), debtIds: debts.map((d) => d.id) }
      },
      undoSharedExpense: ({ txIds, debtIds }) =>
        set((s) => ({
          transactions: withoutIds(s.transactions, new Set(txIds)),
          debts: s.debts.filter((d) => !debtIds.includes(d.id)),
        })),

      addFavorite: (f) => {
        const id = newId()
        set((s) => ({ favorites: [...s.favorites, { ...f, id }] }))
        return id
      },
      updateFavorite: (id, patch) => set((s) => ({ favorites: s.favorites.map((f) => (f.id === id ? { ...f, ...patch } : f)) })),
      deleteFavorite: (id) => {
        const fav = get().favorites.find((f) => f.id === id) ?? null
        if (fav) set((s) => ({ favorites: s.favorites.filter((f) => f.id !== id) }))
        return fav
      },
      restoreFavorite: (f) => set((s) => (s.favorites.some((x) => x.id === f.id) ? s : { favorites: [...s.favorites, f] })),
      recordFavorite: (id) => {
        const fav = get().favorites.find((f) => f.id === id)
        if (!fav || !get().wallets.some((w) => w.id === fav.walletId && !w.archived)) return null
        const { id: _id, ...rest } = fav
        return get().addTransaction({ ...rest, date: todayISO() })
      },

      addRule: (r) => {
        const id = newId()
        set((s) => ({ rules: [...s.rules.filter((x) => !(x.type === r.type && x.match.toLowerCase() === r.match.trim().toLowerCase())), { ...r, match: r.match.trim(), id }] }))
        return id
      },
      deleteRule: (id) => set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })),

      addInstallment: (i) => {
        const id = newId()
        set((s) => ({ installments: [...s.installments, { ...i, id, createdAt: new Date().toISOString() }] }))
        get().syncInstallments()
        return id
      },
      deleteInstallment: (id) => {
        const inst = get().installments.find((i) => i.id === id) ?? null
        if (inst) set((s) => ({ installments: s.installments.filter((i) => i.id !== id) }))
        return inst
      },
      restoreInstallment: (i) => set((s) => (s.installments.some((x) => x.id === i.id) ? s : { installments: [...s.installments, i] })),

      addCategory: (c) =>
        set((s) => (s.categories.some((x) => x.type === c.type && x.name === c.name) ? s : { categories: [...s.categories, c] })),
      updateCategory: (type, name, patch) =>
        set((s) => {
          const newName = patch.name?.trim()
          const renaming = !!newName && newName !== name
          if (renaming && s.categories.some((c) => c.type === type && c.name === newName)) return s
          if (!renaming) return { categories: s.categories.map((c) => (c.type === type && c.name === name ? { ...c, ...patch, name: c.name } : c)) }
          const to = newName!
          const move = <T extends { category: string }>(x: T): T => (x.category === name ? { ...x, category: to } : x)
          return {
            categories: s.categories.map((c) => (c.type === type && c.name === name ? { ...c, ...patch, name: to } : c)),
            transactions: s.transactions.map((t) => (t.type === type ? renameSplits(move(t), name, to) : t)),
            budgets: type === 'expense' ? s.budgets.map(move) : s.budgets,
            rules: s.rules.map((r) => (r.type === type ? move(r) : r)),
            favorites: s.favorites.map((f) => (f.type === type ? move(f) : f)),
            installments: type === 'expense' ? s.installments.map(move) : s.installments,
          }
        }),
      deleteCategory: (type, name) =>
        set((s) => {
          if (name === FALLBACK_CATEGORY) return s
          const move = <T extends { category: string }>(x: T): T => (x.category === name ? { ...x, category: FALLBACK_CATEGORY } : x)
          return {
            categories: s.categories.filter((c) => !(c.type === type && c.name === name)),
            transactions: s.transactions.map((t) => (t.type === type ? renameSplits(move(t), name, FALLBACK_CATEGORY) : t)),
            budgets: type === 'expense' ? s.budgets.filter((b) => b.category !== name) : s.budgets,
            rules: s.rules.filter((r) => !(r.type === type && r.category === name)),
            favorites: s.favorites.map((f) => (f.type === type ? move(f) : f)),
            installments: type === 'expense' ? s.installments.map(move) : s.installments,
          }
        }),

      setBudget: (category, limit, opts = {}) =>
        set((s) => {
          const existing = s.budgets.find((b) => b.category === category)
          const rollover = opts.rollover ?? existing?.rollover ?? false
          const rolloverSince = rollover ? (existing?.rollover ? existing.rolloverSince : todayISO()) : undefined
          const next = { category, limit, rollover: rollover || undefined, rolloverSince }
          return { budgets: existing ? s.budgets.map((b) => (b === existing ? next : b)) : [...s.budgets, next] }
        }),
      removeBudget: (category) => set((s) => ({ budgets: s.budgets.filter((b) => b.category !== category) })),

      addGoal: (g) => {
        const id = newId()
        set((s) => ({ goals: [...s.goals, { ...g, id, createdAt: new Date().toISOString() }] }))
        return id
      },
      updateGoal: (id, patch) => set((s) => ({ goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
      deleteGoal: (id) => {
        const goal = get().goals.find((g) => g.id === id) ?? null
        if (goal) set((s) => ({ goals: s.goals.filter((g) => g.id !== id) }))
        return goal
      },
      restoreGoal: (g) => set((s) => (s.goals.some((x) => x.id === g.id) ? s : { goals: [...s.goals, g] })),
      contributeGoal: (id, amount) =>
        set((s) => ({ goals: s.goals.map((g) => (g.id === id ? { ...g, saved: Math.max(0, g.saved + amount) } : g)) })),

      addDebt: (d, walletId) => {
        const id = newId()
        let txId: string | undefined
        const txs: Transaction[] = []
        if (walletId) {
          txId = newId()
          // Borrowing brings money in; lending sends it out.
          txs.push({
            id: txId,
            type: d.direction === 'owe' ? 'income' : 'expense',
            amount: d.principal,
            walletId,
            category: DEBT_CATEGORY,
            payee: d.direction === 'owe' ? `Borrowed from ${d.person}` : `Lent to ${d.person}`,
            date: d.date,
            debtId: id,
          })
        }
        set((s) => ({ debts: [...s.debts, { ...d, id, payments: [], txId }], transactions: [...s.transactions, ...txs] }))
        return id
      },
      updateDebt: (id, patch) => set((s) => ({ debts: s.debts.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
      addDebtPayment: (debtId, p, walletId) => {
        const debt = get().debts.find((d) => d.id === debtId)
        if (!debt) return
        const payment: DebtPayment = { ...p, id: newId() }
        const txs: Transaction[] = []
        if (walletId) {
          payment.txId = newId()
          txs.push({
            id: payment.txId,
            type: debt.direction === 'owe' ? 'expense' : 'income',
            amount: p.amount,
            walletId,
            category: DEBT_CATEGORY,
            payee: debt.direction === 'owe' ? `Paid ${debt.person}` : `${debt.person} paid back`,
            note: p.note,
            date: p.date,
            debtId,
          })
        }
        set((s) => ({
          debts: s.debts.map((d) => (d.id === debtId ? { ...d, payments: [...d.payments, payment] } : d)),
          transactions: [...s.transactions, ...txs],
        }))
      },
      deleteDebtPayment: (debtId, paymentId) =>
        set((s) => {
          const payment = s.debts.find((d) => d.id === debtId)?.payments.find((p) => p.id === paymentId)
          return {
            debts: s.debts.map((d) => (d.id === debtId ? { ...d, payments: d.payments.filter((p) => p.id !== paymentId) } : d)),
            transactions: payment?.txId ? s.transactions.filter((t) => t.id !== payment.txId) : s.transactions,
          }
        }),
      deleteDebt: (id) => {
        const debt = get().debts.find((d) => d.id === id) ?? null
        if (debt) set((s) => ({ debts: s.debts.filter((d) => d.id !== id) }))
        return debt
      },
      restoreDebt: (d) => set((s) => (s.debts.some((x) => x.id === d.id) ? s : { debts: [...s.debts, d] })),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      toggleBalanceHidden: () => set((s) => ({ settings: { ...s.settings, balanceHidden: !s.settings.balanceHidden } })),
      updateSecurity: (patch) => {
        set((s) => ({ security: { ...s.security, ...patch } }))
        updateMirror(get().security)
      },
      markBackedUp: () => set((s) => ({ settings: { ...s.settings, lastBackupAt: new Date().toISOString() } })),

      loadDemo: () => {
        const { rates, ...demo } = makeDemoData()
        set((s) => ({
          ...demo,
          categories: withUsedCategories(defaultCategories(), demo.transactions),
          settings: { ...s.settings, displayName: s.settings.displayName || 'Friend', onboarded: true, rates: { ...s.settings.rates, ...rates } },
        }))
        get().syncInstallments()
        get().syncCardBills()
      },
      resetAll: () => {
        resetVault()
        set(emptyData())
      },
      exportData: () => makeBackup(get()),
      importData: (data) => {
        const backup = validateBackup(data)
        // The lock stays as it is on this device; backups never carry it.
        set({ ...backup })
        get().syncInstallments()
        get().syncCardBills()
      },
    }),
    {
      name: STORE_KEY,
      version: STORE_VERSION,
      storage: dataStorage,
      migrate: (persisted, version) => migratePersisted(persisted, version) as Data & Actions,
      // Saving starts only once what was on disk is loaded, so the empty start-up state never overwrites it.
      onRehydrateStorage: () => (state) => {
        markHydrated(state ? persistedValue() : null)
        resolveReady()
      },
      partialize: (s) => ({
        wallets: s.wallets,
        transactions: s.transactions,
        settings: s.settings,
        categories: s.categories,
        budgets: s.budgets,
        goals: s.goals,
        debts: s.debts,
        installments: s.installments,
        favorites: s.favorites,
        rules: s.rules,
        groups: s.groups,
        paluwagans: s.paluwagans,
        wishes: s.wishes,
        challenges: s.challenges,
        customers: s.customers,
        security: s.security,
      }),
    },
  ),
)

/** The store as it is saved (same shape the persist middleware writes), for turning encryption on or off. */
export function persistedValue(): { state: Data; version: number } {
  const s = useStore.getState()
  const { partialize } = useStore.persist.getOptions()
  return { state: (partialize ? partialize(s) : s) as Data, version: STORE_VERSION }
}

/**
 * Another tab saved: load its data so this tab never overwrites newer changes with stale state.
 * (Rehydrating doesn't write back, so two tabs can't ping-pong.)
 */
export function handleStorageEvent(e: Pick<StorageEvent, 'key'>) {
  if (isDataKey(e.key)) void useStore.persist.rehydrate()
}

/** Keeps every open tab in sync. Returns a function that stops listening. */
export function startCrossTabSync(): () => void {
  if (typeof window === 'undefined') return () => undefined
  // IndexedDB: tabs tell each other through a BroadcastChannel. localStorage fallback: storage events.
  const stopChannel = onOtherTabSaved(() => void useStore.persist.rehydrate())
  window.addEventListener('storage', handleStorageEvent)
  return () => {
    stopChannel()
    window.removeEventListener('storage', handleStorageEvent)
  }
}
