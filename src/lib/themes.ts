import type { ThemeKey } from '../types'

export interface CardTheme {
  label: string
  background: string
  /** Text colour that stays readable on the gradient. */
  text: 'light' | 'dark'
  /** Solid swatch used in pickers. */
  swatch: string
}

/** Original card gradients (not modelled on any bank's branding). */
export const CARD_THEMES: Record<ThemeKey, CardTheme> = {
  aurora: {
    label: 'Aurora',
    background: 'linear-gradient(135deg,#f9d9e6 0%,#c9e4f5 45%,#d9f2d0 100%)',
    text: 'dark',
    swatch: '#c9e4f5',
  },
  ocean: {
    label: 'Ocean',
    background: 'linear-gradient(135deg,#1d4ed8 0%,#1e3a8a 100%)',
    text: 'light',
    swatch: '#1d4ed8',
  },
  crimson: {
    label: 'Crimson',
    background: 'linear-gradient(135deg,#b91c1c 0%,#6b0f1a 100%)',
    text: 'light',
    swatch: '#b91c1c',
  },
  forest: {
    label: 'Forest',
    background: 'linear-gradient(135deg,#166534 0%,#052e16 100%)',
    text: 'light',
    swatch: '#166534',
  },
  lime: {
    label: 'Lime',
    background: 'linear-gradient(135deg,#bef264 0%,#84cc16 100%)',
    text: 'dark',
    swatch: '#a3e635',
  },
  gold: {
    label: 'Gold',
    background: 'linear-gradient(135deg,#e9d28a 0%,#a8863a 100%)',
    text: 'dark',
    swatch: '#c9a64e',
  },
  violet: {
    label: 'Violet',
    background: 'linear-gradient(135deg,#8b5cf6 0%,#4c1d95 100%)',
    text: 'light',
    swatch: '#7c3aed',
  },
  slate: {
    label: 'Slate',
    background: 'linear-gradient(135deg,#475569 0%,#1e293b 100%)',
    text: 'light',
    swatch: '#475569',
  },
  sunset: {
    label: 'Sunset',
    background: 'linear-gradient(135deg,#fb923c 0%,#ea580c 55%,#c2410c 100%)',
    text: 'light',
    swatch: '#f97316',
  },
  rose: {
    label: 'Rose',
    background: 'linear-gradient(135deg,#f472b6 0%,#9d174d 100%)',
    text: 'light',
    swatch: '#ec4899',
  },
  teal: {
    label: 'Teal',
    background: 'linear-gradient(135deg,#2dd4bf 0%,#0f766e 100%)',
    text: 'light',
    swatch: '#14b8a6',
  },
  midnight: {
    label: 'Midnight',
    background: 'linear-gradient(135deg,#27272a 0%,#09090b 100%)',
    text: 'light',
    swatch: '#3f3f46',
  },
}

export const THEME_KEYS = Object.keys(CARD_THEMES) as ThemeKey[]

export const KIND_LABELS = {
  bank: 'Bank account',
  debit: 'Debit card',
  credit: 'Credit card',
  ewallet: 'E-wallet',
  cash: 'Cash',
  investment: 'Investment',
  asset: 'Asset',
} as const
