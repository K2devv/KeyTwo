import type { Transaction } from '../types'
import { perMonth } from './dates'

export type ServiceGroup = 'AI assistants' | 'Video & streaming' | 'Music & audio' | 'Cloud & productivity' | 'Gaming' | 'Social & lifestyle'

export const SERVICE_GROUPS: ServiceGroup[] = [
  'AI assistants',
  'Video & streaming',
  'Music & audio',
  'Cloud & productivity',
  'Gaming',
  'Social & lifestyle',
]

export interface Service {
  /** Stable id; also the logo file name (`src/assets/logos/<id>.png`, fetched by scripts/fetch-logos.ts). */
  id: string
  name: string
  /** Short label for the fallback monogram (1–4 characters). */
  short: string
  /** Official site, used by `scripts/fetch-logos.ts` to download the logo. */
  domain: string
  /** Brand colour for the monogram tile when no logo file is available. */
  color: string
  group: ServiceGroup
  /** Other names people type as the payee, matched as whole words (lowercase). */
  aliases?: string[]
}

/** Subscriptions commonly paid for in the Philippines. Anything else can be added as a custom subscription. */
export const SERVICES: Service[] = [
  // AI assistants
  { id: 'chatgpt', name: 'ChatGPT', short: 'GPT', domain: 'chatgpt.com', color: '#10a37f', group: 'AI assistants', aliases: ['openai', 'chatgpt plus', 'chatgpt pro'] },
  { id: 'claude', name: 'Claude', short: 'CL', domain: 'claude.ai', color: '#d97757', group: 'AI assistants', aliases: ['anthropic', 'claude pro', 'claude max'] },
  { id: 'gemini', name: 'Gemini', short: 'GEM', domain: 'gemini.google.com', color: '#4f6bed', group: 'AI assistants', aliases: ['google ai pro', 'google ai ultra', 'gemini advanced'] },
  { id: 'copilot', name: 'Microsoft Copilot Pro', short: 'CP', domain: 'copilot.microsoft.com', color: '#0078d4', group: 'AI assistants', aliases: ['copilot pro', 'copilot'] },
  { id: 'githubcopilot', name: 'GitHub Copilot', short: 'GH', domain: 'github.com', color: '#24292f', group: 'AI assistants', aliases: ['github'] },
  { id: 'perplexity', name: 'Perplexity Pro', short: 'PPX', domain: 'perplexity.ai', color: '#20808d', group: 'AI assistants', aliases: ['perplexity'] },
  { id: 'grok', name: 'SuperGrok', short: 'GRK', domain: 'grok.com', color: '#111111', group: 'AI assistants', aliases: ['grok'] },
  { id: 'midjourney', name: 'Midjourney', short: 'MJ', domain: 'midjourney.com', color: '#0b0b0b', group: 'AI assistants' },
  { id: 'cursor', name: 'Cursor', short: 'CUR', domain: 'cursor.com', color: '#1a1a1a', group: 'AI assistants', aliases: ['cursor pro'] },

  // Video & streaming
  { id: 'netflix', name: 'Netflix', short: 'N', domain: 'netflix.com', color: '#e50914', group: 'Video & streaming' },
  { id: 'youtubepremium', name: 'YouTube Premium', short: 'YT', domain: 'youtube.com', color: '#ff0000', group: 'Video & streaming', aliases: ['youtube', 'yt premium', 'youtube music'] },
  { id: 'disneyplus', name: 'Disney+', short: 'D+', domain: 'disneyplus.com', color: '#113ccf', group: 'Video & streaming', aliases: ['disney plus', 'disney'] },
  { id: 'primevideo', name: 'Prime Video', short: 'PV', domain: 'primevideo.com', color: '#00a8e1', group: 'Video & streaming', aliases: ['amazon prime', 'prime'] },
  { id: 'hbomax', name: 'HBO Max', short: 'HBO', domain: 'hbomax.com', color: '#5822b4', group: 'Video & streaming', aliases: ['hbo'] },
  { id: 'appletv', name: 'Apple TV+', short: 'TV+', domain: 'tv.apple.com', color: '#1c1c1e', group: 'Video & streaming', aliases: ['apple tv'] },
  { id: 'viu', name: 'Viu', short: 'VIU', domain: 'viu.com', color: '#f5b700', group: 'Video & streaming' },
  { id: 'iqiyi', name: 'iQIYI', short: 'iQ', domain: 'iq.com', color: '#00be06', group: 'Video & streaming' },
  { id: 'crunchyroll', name: 'Crunchyroll', short: 'CR', domain: 'crunchyroll.com', color: '#f47521', group: 'Video & streaming' },
  { id: 'vivamax', name: 'Vivamax', short: 'VMX', domain: 'vivamax.net', color: '#d71920', group: 'Video & streaming', aliases: ['viva one'] },
  { id: 'iwant', name: 'iWant', short: 'iW', domain: 'iwanttfc.com', color: '#1f2a6b', group: 'Video & streaming', aliases: ['iwanttfc', 'tfc'] },
  { id: 'twitch', name: 'Twitch subscription', short: 'TW', domain: 'twitch.tv', color: '#9146ff', group: 'Video & streaming', aliases: ['twitch'] },

  // Music & audio
  { id: 'spotify', name: 'Spotify', short: 'SP', domain: 'spotify.com', color: '#1db954', group: 'Music & audio', aliases: ['spotify premium'] },
  { id: 'applemusic', name: 'Apple Music', short: 'AM', domain: 'music.apple.com', color: '#fa243c', group: 'Music & audio' },
  { id: 'deezer', name: 'Deezer', short: 'DZ', domain: 'deezer.com', color: '#a238ff', group: 'Music & audio' },
  { id: 'tidal', name: 'Tidal', short: 'TDL', domain: 'tidal.com', color: '#000000', group: 'Music & audio' },
  { id: 'audible', name: 'Audible', short: 'AUD', domain: 'audible.com', color: '#f8991c', group: 'Music & audio' },
  { id: 'soundcloud', name: 'SoundCloud Go', short: 'SC', domain: 'soundcloud.com', color: '#ff5500', group: 'Music & audio', aliases: ['soundcloud'] },

  // Cloud & productivity
  { id: 'googleone', name: 'Google One', short: 'G1', domain: 'one.google.com', color: '#1a73e8', group: 'Cloud & productivity', aliases: ['google storage', 'google drive'] },
  { id: 'icloud', name: 'iCloud+', short: 'iC', domain: 'icloud.com', color: '#3693f3', group: 'Cloud & productivity', aliases: ['icloud'] },
  { id: 'appleone', name: 'Apple One', short: 'A1', domain: 'apple.com', color: '#2c2c2e', group: 'Cloud & productivity' },
  { id: 'microsoft365', name: 'Microsoft 365', short: 'M365', domain: 'microsoft365.com', color: '#d83b01', group: 'Cloud & productivity', aliases: ['office 365', 'office'] },
  { id: 'dropbox', name: 'Dropbox', short: 'DB', domain: 'dropbox.com', color: '#0061ff', group: 'Cloud & productivity' },
  { id: 'notion', name: 'Notion', short: 'N', domain: 'notion.com', color: '#191919', group: 'Cloud & productivity' },
  { id: 'canva', name: 'Canva Pro', short: 'CV', domain: 'canva.com', color: '#00c4cc', group: 'Cloud & productivity', aliases: ['canva'] },
  { id: 'adobe', name: 'Adobe Creative Cloud', short: 'Ad', domain: 'adobe.com', color: '#da1f26', group: 'Cloud & productivity', aliases: ['adobe', 'creative cloud', 'photoshop', 'lightroom'] },
  { id: 'capcut', name: 'CapCut Pro', short: 'CC', domain: 'capcut.com', color: '#111111', group: 'Cloud & productivity', aliases: ['capcut'] },
  { id: 'grammarly', name: 'Grammarly', short: 'GR', domain: 'grammarly.com', color: '#15c39a', group: 'Cloud & productivity' },
  { id: 'duolingo', name: 'Duolingo Super', short: 'DUO', domain: 'duolingo.com', color: '#58cc02', group: 'Cloud & productivity', aliases: ['duolingo'] },
  { id: 'onepassword', name: '1Password', short: '1P', domain: '1password.com', color: '#0572ec', group: 'Cloud & productivity' },
  { id: 'nordvpn', name: 'NordVPN', short: 'VPN', domain: 'nordvpn.com', color: '#4687ff', group: 'Cloud & productivity', aliases: ['nord'] },
  { id: 'linkedin', name: 'LinkedIn Premium', short: 'in', domain: 'linkedin.com', color: '#0a66c2', group: 'Cloud & productivity', aliases: ['linkedin'] },

  // Gaming
  { id: 'gamepass', name: 'Xbox Game Pass', short: 'GP', domain: 'xbox.com', color: '#107c10', group: 'Gaming', aliases: ['game pass', 'xbox'] },
  { id: 'psplus', name: 'PlayStation Plus', short: 'PS+', domain: 'playstation.com', color: '#0070d1', group: 'Gaming', aliases: ['ps plus', 'playstation'] },
  { id: 'nintendo', name: 'Nintendo Switch Online', short: 'NSO', domain: 'nintendo.com', color: '#e60012', group: 'Gaming', aliases: ['nintendo', 'switch online'] },
  { id: 'applearcade', name: 'Apple Arcade', short: 'AA', domain: 'apple.com', color: '#ff3b30', group: 'Gaming' },
  { id: 'discord', name: 'Discord Nitro', short: 'DN', domain: 'discord.com', color: '#5865f2', group: 'Gaming', aliases: ['discord', 'nitro'] },
  { id: 'googleplaypass', name: 'Google Play Pass', short: 'PP', domain: 'play.google.com', color: '#01875f', group: 'Gaming', aliases: ['play pass'] },

  // Social & lifestyle
  { id: 'xpremium', name: 'X Premium', short: 'X', domain: 'x.com', color: '#000000', group: 'Social & lifestyle', aliases: ['twitter blue', 'twitter'] },
  { id: 'metaverified', name: 'Meta Verified', short: 'MV', domain: 'meta.com', color: '#0866ff', group: 'Social & lifestyle', aliases: ['meta', 'facebook', 'instagram'] },
  { id: 'telegrampremium', name: 'Telegram Premium', short: 'TG', domain: 'telegram.org', color: '#229ed9', group: 'Social & lifestyle', aliases: ['telegram'] },
  { id: 'patreon', name: 'Patreon', short: 'PT', domain: 'patreon.com', color: '#ff424d', group: 'Social & lifestyle' },
  { id: 'medium', name: 'Medium', short: 'M', domain: 'medium.com', color: '#000000', group: 'Social & lifestyle' },
  { id: 'grabunlimited', name: 'GrabUnlimited', short: 'GU', domain: 'grab.com', color: '#00b14f', group: 'Social & lifestyle', aliases: ['grab unlimited'] },
  { id: 'pandapro', name: 'foodpanda pro', short: 'FP', domain: 'foodpanda.ph', color: '#d70f64', group: 'Social & lifestyle', aliases: ['panda pro', 'foodpanda'] },
  { id: 'tinder', name: 'Tinder', short: 'TN', domain: 'tinder.com', color: '#fd297b', group: 'Social & lifestyle', aliases: ['tinder gold', 'tinder plus'] },
  { id: 'bumble', name: 'Bumble', short: 'BB', domain: 'bumble.com', color: '#ffc629', group: 'Social & lifestyle' },
]

export const SUBSCRIPTION_CATEGORY = 'Subscriptions'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Keyword → service, longest keywords first so "Claude Max" resolves to Claude, not something shorter. */
const KEYWORDS = SERVICES.flatMap((s) => [s.name, ...(s.aliases ?? [])].map((k) => ({ k: k.toLowerCase(), s })))
  .sort((a, b) => b.k.length - a.k.length)
  .map(({ k, s }) => ({ re: new RegExp(`(^|[^a-z0-9])${escape(k)}($|[^a-z0-9])`), s }))

/** The catalog service a payee name refers to, e.g. "Spotify Premium Duo" → Spotify. */
export function matchService(payee: string | undefined): Service | undefined {
  const p = payee?.trim().toLowerCase()
  if (!p) return undefined
  return KEYWORDS.find(({ re }) => re.test(p))?.s
}

/** A recurring planned expense that is a subscription (by category or by a known service name). */
export function isSubscription(tx: Transaction): boolean {
  if (!tx.planned || tx.planned.recurrence === 'once' || tx.type !== 'expense') return false
  return tx.category === SUBSCRIPTION_CATEGORY || !!matchService(tx.payee)
}

/** Cost per month in centavos (weekly, fortnightly and yearly items are averaged over the year). */
export function monthlyCost(tx: Transaction): number {
  return tx.planned ? Math.round(tx.amount * perMonth(tx.planned.recurrence)) : 0
}
