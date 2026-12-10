// Filipino interface.
//
// Two ways in, the first preferred:
//
// 1. `t('key', { vars })` with a key from lib/messages.ts: checked by TypeScript, whole sentences with
//    their numbers and names, translated in lib/fil.ts (`FIL_MESSAGES`). Components call `useT()` so
//    they redraw when the language changes. New screens use this.
//
// 2. For older screens still written in plain English, the dictionary swap below.
//
// KeyTwo's older screens are written in English. When Settings → Appearance → Language is Filipino, this
// swaps the interface text for Tagalog as it is drawn: a MutationObserver looks at every text node
// and at a few attributes (placeholder, aria-label, title, alt), and when the whole text matches an
// entry in the dictionary (lib/fil.ts) it shows the Filipino instead. Text that isn't in the
// dictionary stays in English, so a missing entry never breaks a screen.
//
// Dictionary keys may hold {placeholders} ("Edit {name}", "{amount} left"): those match any text in
// that spot and carry it over, so sentences with numbers and names are translated too.
//
// Only whole strings are matched, never words inside them, so names, payees and notes the user
// typed aren't changed unless one happens to equal an interface label exactly. Anything inside an
// element with translate="no" is left alone, and so are inputs and text areas.
//
// React keeps working: it updates text by setting nodeValue (or replacing the node), which the
// observer sees and translates again. Switching back to English restores the originals.

import { create } from 'zustand'
import { EN, type MessageKey } from './messages'

export type Lang = 'en' | 'fil'

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'] as const
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'svg'])

let dict: Map<string, string> | null = null
let patterns: { re: RegExp; names: string[]; out: string }[] = []
let messages: Partial<Record<MessageKey, string>> = {}
let observer: MutationObserver | null = null
let current: Lang = 'en'
// What each node said in English, so it can be put back.
const textOriginal = new WeakMap<Text, string>()
const attrOriginal = new WeakMap<Element, Record<string, string>>()

const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()

function lookup(raw: string): string | null {
  if (!dict) return null
  const key = norm(raw)
  if (!key || !/[A-Za-z]/.test(key)) return null
  let hit = dict.get(key)
  if (hit === undefined) hit = matchPattern(key)
  if (hit === undefined) return null
  // Keep the spaces around the text: React splits "{amount} left" into separate nodes.
  const lead = /^\s*/.exec(raw)![0]
  const trail = /\s*$/.exec(raw)![0]
  return lead + hit + trail
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** "Edit {name}" → /^Edit (.+?)$/ with the names in order. */
export function compilePattern(english: string, out: string) {
  const names: string[] = []
  const body = english
    .split(/(\{\w+\})/)
    .map((part) => {
      const m = /^\{(\w+)\}$/.exec(part)
      if (!m) return escapeRe(part)
      names.push(m[1])
      return '(.+?)'
    })
    .join('')
  return { re: new RegExp(`^${body}$`), names, out }
}

function matchPattern(text: string): string | undefined {
  for (const p of patterns) {
    const m = p.re.exec(text)
    if (!m) continue
    return fill(p.out, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])))
  }
  return undefined
}

const fill = (text: string, vars?: Record<string, string | number>) => (vars ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all)) : text)

/** Interface text in the current language, with `{placeholders}` filled in. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const text = (current === 'fil' ? messages[key] : undefined) ?? EN[key]
  return fill(text, vars)
}

/** The language, as a store, so components redraw when it changes. */
export const useLanguage = create<{ lang: Lang }>(() => ({ lang: 'en' }))

/** `t` for components: redraws them when the language changes. */
export function useT(): typeof t {
  useLanguage((s) => s.lang)
  return t
}

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName) || e.getAttribute('translate') === 'no' || (e as HTMLElement).isContentEditable) return true
  }
  return false
}

function doText(node: Text) {
  const value = node.nodeValue ?? ''
  const known = textOriginal.get(node)
  // Already showing our translation of the same English text.
  if (known !== undefined && lookup(known) === value) return
  if (skipped(node.parentElement)) return
  const out = lookup(value)
  if (out === null) {
    textOriginal.delete(node)
    return
  }
  textOriginal.set(node, value)
  node.nodeValue = out
}

function doAttrs(el: Element) {
  for (const name of ATTRS) {
    const value = el.getAttribute(name)
    if (value === null) continue
    const saved = attrOriginal.get(el) ?? {}
    if (saved[name] !== undefined && lookup(saved[name]) === value) continue
    const out = lookup(value)
    if (out === null) continue
    if (skipped(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? el.parentElement : el)) continue
    saved[name] = value
    attrOriginal.set(el, saved)
    el.setAttribute(name, out)
  }
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  const el = root as Element
  if (SKIP.has(el.tagName) && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return
  doAttrs(el)
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text)
    else doAttrs(n as Element)
  }
}

function restoreTree(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const visit = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const orig = textOriginal.get(n as Text)
      if (orig !== undefined) {
        textOriginal.delete(n as Text)
        n.nodeValue = orig
      }
    } else {
      const saved = attrOriginal.get(n as Element)
      if (saved) {
        for (const [k, v] of Object.entries(saved)) (n as Element).setAttribute(k, v)
        attrOriginal.delete(n as Element)
      }
    }
  }
  visit(root)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) visit(n)
}

/** A string in the current language, for text that isn't on the page (notifications, the title). */
export function tr(text: string): string {
  if (current !== 'fil') return text
  return lookup(text) ?? text
}

export function currentLanguage(): Lang {
  return current
}

/** Switches the interface language. Filipino loads its dictionary the first time. */
export async function setLanguage(lang: Lang | undefined) {
  const next: Lang = lang === 'fil' ? 'fil' : 'en'
  if (next === current) return
  current = next
  document.documentElement.lang = next === 'fil' ? 'fil' : 'en'
  if (next === 'en') {
    useLanguage.setState({ lang: 'en' })
    observer?.disconnect()
    observer = null
    restoreTree(document.body)
    return
  }
  if (!dict) {
    const { FIL, FIL_MESSAGES } = await import('./fil')
    const entries = Object.entries(FIL)
    dict = new Map(entries.filter(([k]) => !k.includes('{')).map(([k, v]) => [norm(k), v]))
    patterns = entries.filter(([k]) => /\{\w+\}/.test(k)).map(([k, v]) => compilePattern(norm(k), v))
    messages = FIL_MESSAGES
    // Keyed English text on the page can also be swapped by the dictionary (e.g. text built from t()
    // before Filipino loaded): add each message as an entry.
    for (const [k, v] of Object.entries(FIL_MESSAGES)) {
      const en = EN[k as MessageKey]
      if (!en || !v) continue
      if (en.includes('{')) patterns.push(compilePattern(norm(en), v))
      else if (!dict.has(norm(en))) dict.set(norm(en), v)
    }
  }
  if (current !== 'fil') return
  useLanguage.setState({ lang: 'fil' })
  translateTree(document.body)
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') doText(r.target as Text)
      else if (r.type === 'attributes') doAttrs(r.target as Element)
      else r.addedNodes.forEach(translateTree)
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] })
}
