/** The store's action signatures and the records some actions return (useStore.ts). */
import type { BackupFile, Category, CategoryRule, CategoryType, Debt, DebtPayment, Favorite, Goal, Installment, Paluwagan, Challenge, Customer, Security, Settings, SplitGroup, Transaction, Wallet, Wish } from '../types'

export interface WalletRemoval {
  wallet: Wallet
  transactions: Transaction[]
  /** Other wallets whose opening balance was adjusted so their current balance stays the same. */
  adjusted: { id: string; openingBalance: number }[]
  installments: Installment[]
  favorites: Favorite[]
}

export interface PostOptions {
  amount?: number
  date?: string
  walletId?: string
}

/** Changes applied to many transactions at once. Category changes only touch matching income/expense rows. */
export interface BulkPatch {
  category?: { type: CategoryType; name: string }
  walletId?: string
  addTag?: string
  removeTag?: string
}

export interface FriendShare {
  person: string
  /** Centavos this friend owes you. */
  amount: number
}

/** What `addSharedExpense` created, for undo. */
export interface SharedExpense {
  txIds: string[]
  debtIds: string[]
}

/** The simple lists that are saved and removed whole (barkada groups, paluwagan, wishlist). */
export interface ItemKinds {
  groups: SplitGroup
  paluwagans: Paluwagan
  wishes: Wish
  challenges: Challenge
  customers: Customer
}

export interface Actions {
  /** Adds the item, or replaces the one with the same id. */
  saveItem: <K extends keyof ItemKinds>(kind: K, item: ItemKinds[K]) => void
  /** Removes it and returns it (for undo). */
  removeItem: <K extends keyof ItemKinds>(kind: K, id: string) => ItemKinds[K] | null
  addWallet: (w: Omit<Wallet, 'id' | 'order' | 'archived'>) => string
  updateWallet: (id: string, patch: Partial<Omit<Wallet, 'id'>>) => void
  /**
   * Deletes the wallet and every transaction that touches it. Transfers to or from other wallets are
   * folded into those wallets' opening balances, so their balances don't change. Returns what changed (for undo).
   */
  deleteWallet: (id: string) => WalletRemoval | null
  restoreWallet: (removal: Omit<WalletRemoval, 'adjusted' | 'installments' | 'favorites'> & Partial<WalletRemoval>) => void
  reorderWallets: (orderedIds: string[]) => void
  /**
   * Records the difference between KeyTwo's balance and the real one (bank app, statement, market value)
   * as an adjustment that doesn't count as income or spending. Returns its id, or null when they match.
   */
  checkBalance: (walletId: string, actual: number, note?: string) => string | null

  addTransaction: (tx: Omit<Transaction, 'id'>) => string
  updateTransaction: (id: string, patch: Partial<Omit<Transaction, 'id'>>) => void
  /** Returns the removed transaction (for undo). */
  deleteTransaction: (id: string) => Transaction | null
  restoreTransactions: (txs: Transaction[]) => void
  /** Adds imported rows (e.g. from CSV) and registers any new categories they use. Returns their ids. */
  importTransactions: (rows: Omit<Transaction, 'id'>[]) => string[]
  /**
   * Record a planned item as paid/received (today unless a date is given, for the planned amount unless
   * another is given), then advance it (recurring) or remove it (one-off). Returns the posted id.
   */
  postPlanned: (id: string, opts?: PostOptions) => string | null
  /** Move a planned item to its next due date without recording it (card bills are dismissed for that statement). */
  skipPlanned: (id: string) => void
  /** Create, resize or remove the planned card-bill payments. Safe to call often. */
  syncCardBills: () => void
  /** Post installment charges that have come due. Safe to call often. */
  syncInstallments: () => void

  /** Applies one change to many transactions. Returns their previous versions (for undo). */
  bulkUpdate: (ids: string[], patch: BulkPatch) => Transaction[]
  /** Returns the removed transactions (for undo). */
  deleteTransactions: (ids: string[]) => Transaction[]
  /** Puts back earlier versions of transactions (undo for bulk edits). */
  replaceTransactions: (previous: Transaction[]) => void
  /**
   * Records a bill you paid for a group: your share as an expense, and each friend's share as money
   * they owe you (Debts), all paid from the same wallet.
   */
  addSharedExpense: (tx: Omit<Transaction, 'id'>, shares: FriendShare[]) => SharedExpense
  undoSharedExpense: (created: SharedExpense) => void

  addFavorite: (f: Omit<Favorite, 'id'>) => string
  updateFavorite: (id: string, patch: Partial<Omit<Favorite, 'id'>>) => void
  deleteFavorite: (id: string) => Favorite | null
  restoreFavorite: (f: Favorite) => void
  /** Records a favourite as a transaction dated today. Returns the new transaction id. */
  recordFavorite: (id: string) => string | null

  addRule: (r: Omit<CategoryRule, 'id'>) => string
  deleteRule: (id: string) => void

  addInstallment: (i: Omit<Installment, 'id' | 'createdAt'>) => string
  /** Stops a plan. Charges already posted stay on the card. */
  deleteInstallment: (id: string) => Installment | null
  restoreInstallment: (i: Installment) => void

  addCategory: (c: Category) => void
  /** Rename and/or recolour. A rename also moves that category's transactions and budget. */
  updateCategory: (type: CategoryType, name: string, patch: Partial<Pick<Category, 'name' | 'color'>>) => void
  /** Deletes a category; its transactions move to "Other" and its budget is removed. */
  deleteCategory: (type: CategoryType, name: string) => void

  setBudget: (category: string, limit: number, opts?: { rollover?: boolean }) => void
  removeBudget: (category: string) => void

  addGoal: (g: Omit<Goal, 'id' | 'createdAt'>) => string
  updateGoal: (id: string, patch: Partial<Omit<Goal, 'id'>>) => void
  deleteGoal: (id: string) => Goal | null
  restoreGoal: (g: Goal) => void
  /** Add (or with a negative amount, take out) manually tracked savings. */
  contributeGoal: (id: string, amount: number) => void

  /** Records a debt; with `walletId`, also records the money moving in or out of that wallet. */
  addDebt: (d: Omit<Debt, 'id' | 'payments' | 'txId'>, walletId?: string) => string
  updateDebt: (id: string, patch: Partial<Pick<Debt, 'person' | 'note' | 'dueDate' | 'principal' | 'date' | 'loan'>>) => void
  /** Records a repayment; with `walletId`, also records the money in that wallet. */
  addDebtPayment: (debtId: string, p: Omit<DebtPayment, 'id' | 'txId'>, walletId?: string) => void
  deleteDebtPayment: (debtId: string, paymentId: string) => void
  /** Deletes the debt record. Wallet transactions it created stay, so balances don't change. */
  deleteDebt: (id: string) => Debt | null
  restoreDebt: (d: Debt) => void

  updateSettings: (patch: Partial<Settings>) => void
  toggleBalanceHidden: () => void
  updateSecurity: (patch: Partial<Security>) => void
  /** Records that a backup was just exported. */
  markBackedUp: () => void

  loadDemo: () => void
  resetAll: () => void
  exportData: () => BackupFile
  importData: (data: unknown) => void
}
