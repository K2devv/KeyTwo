import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { useState, type FormEvent } from 'react'
import { CATEGORY_COLORS, FALLBACK_CATEGORY } from '../../lib/categories'
import { SNAPPY } from '../../lib/motion'
import { confirmDialog } from '../../store/useConfirm'
import { useStore } from '../../store/useStore'
import { toast } from '../../store/useToast'
import type { Category, CategoryType } from '../../types'
import { Segmented } from '../motion/Segmented'
import { Button } from '../ui/Button'

/** Add, rename, recolour and delete income and expense categories. */
export function CategoryManager() {
  const categories = useStore((s) => s.categories)
  const [type, setType] = useState<CategoryType>('expense')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const list = categories.filter((c) => c.type === type)

  const add = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (list.some((c) => c.name.toLowerCase() === n.toLowerCase())) return setError(`“${n}” already exists.`)
    const used = new Set(list.map((c) => c.color))
    const color = CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[list.length % CATEGORY_COLORS.length]
    useStore.getState().addCategory({ name: n, type, color })
    setName('')
    setError('')
    toast(`Added ${n}`)
  }

  return (
    <div>
      <Segmented<CategoryType>
        fill
        size="sm"
        label="Category type"
        value={type}
        onChange={(t) => {
          setType(t)
          setError('')
        }}
        options={[
          { value: 'expense', label: 'Expenses' },
          { value: 'income', label: 'Income' },
        ]}
      />
      <ul className="mt-3 divide-y divide-line/60">
        <AnimatePresence initial={false}>
          {list.map((c) => (
            <CategoryRow key={`${c.type}:${c.name}`} category={c} siblings={list} />
          ))}
        </AnimatePresence>
      </ul>
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={`New ${type} category`} aria-label="New category name" />
        <Button type="submit" disabled={!name.trim()}>
          <Plus size={15} /> Add
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

function CategoryRow({ category, siblings }: { category: Category; siblings: Category[] }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(category.name)
  const [picking, setPicking] = useState(false)
  const fallback = category.name === FALLBACK_CATEGORY

  const save = (e?: FormEvent) => {
    e?.preventDefault()
    const n = name.trim()
    if (!n || n === category.name) return setEditing(false)
    if (siblings.some((c) => c.name.toLowerCase() === n.toLowerCase() && c.name !== category.name)) {
      toast(`“${n}” already exists.`, { tone: 'error' })
      return
    }
    useStore.getState().updateCategory(category.type, category.name, { name: n })
    toast(`Renamed to ${n}. Past transactions and budgets moved with it.`)
    setEditing(false)
  }

  const remove = async () => {
    const used = useStore.getState().transactions.filter((t) => t.type === category.type && t.category === category.name).length
    const hasBudget = useStore.getState().budgets.some((b) => b.category === category.name)
    const ok = await confirmDialog({
      title: `Delete ${category.name}?`,
      body:
        (used ? `${used} transaction${used === 1 ? '' : 's'} will move to “Other”. ` : 'No transactions use it. ') +
        (hasBudget ? 'Its budget will be removed too.' : ''),
      confirmLabel: 'Delete category',
      danger: true,
    })
    if (ok) useStore.getState().deleteCategory(category.type, category.name)
  }

  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={{ ...SNAPPY }} className="py-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPicking((p) => !p)}
          aria-label={`Change colour of ${category.name}`}
          aria-expanded={picking}
          className="size-6 shrink-0 rounded-full ring-1 ring-line transition-transform hover:scale-110"
          style={{ background: category.color }}
        />
        {editing ? (
          <form onSubmit={save} className="flex min-w-0 flex-1 gap-1">
            <input className="field h-8 py-0 text-sm" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus aria-label="Category name" />
            <button type="submit" className="grid size-8 shrink-0 place-items-center rounded-lg text-accent hover:bg-card-2" aria-label="Save name">
              <Check size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                setName(category.name)
                setEditing(false)
              }}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-card-2"
              aria-label="Cancel rename"
            >
              <X size={15} />
            </button>
          </form>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-sm">{category.name}</span>
            {!fallback && (
              <>
                <button type="button" onClick={() => setEditing(true)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-ink" aria-label={`Rename ${category.name}`}>
                  <Pencil size={14} />
                </button>
                <button type="button" onClick={remove} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-card-2 hover:text-danger" aria-label={`Delete ${category.name}`}>
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </>
        )}
      </div>
      <AnimatePresence initial={false}>
        {picking && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap gap-1.5 pt-2 pl-8">
              {CATEGORY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Use colour ${color}`}
                  aria-pressed={category.color === color}
                  onClick={() => {
                    useStore.getState().updateCategory(category.type, category.name, { color })
                    setPicking(false)
                  }}
                  className={`size-6 rounded-full ring-offset-2 ring-offset-panel transition-transform hover:scale-110 ${category.color === color ? 'ring-2 ring-accent' : ''}`}
                  style={{ background: color }}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  )
}
