// Text helpers for the on-device AI's replies (see ./localModel.ts). Kept apart so they're easy to test.

const TAGALOG = /\b(ako|ko|ba|na|ng|mga|kaya|pera|sahod|magkano|paano|bakit|ano|saan|kailan|ang|sa|po|naman|lang|pwede|puwede|gastos|utang|ipon|bili|bumili|bayad|wala|meron|may|hindi|oo)\b/gi

/**
 * The language rule for the reply. Small on-device models understand Taglish but write it badly
 * (made-up Tagalog words, repetition), so Taglish questions get a reply in clear, simple English.
 */
export function languageOf(question: string): string {
  const tagalog = question.match(TAGALOG)?.length ?? 0
  if (tagalog === 0) return 'English'
  return 'simple, clear English. The user wrote in Filipino or Taglish: understand it, but answer in easy English'
}

/** Questions asking for advice ("how can I…", "paano…", "should I…"), which the AI answers even when the built-in Coach has numbers for them. */
export function wantsAdvice(question: string): boolean {
  return /\b(how (can|do|should|to)|should i|what should|tips?|advice|ideas?|why|paano|dapat|bakit|payo|ano ang magandang)\b/i.test(question)
}

/** Plain text for the chat bubble: drops Qwen 3.5's empty <think></think> block and markdown bold/headings. */
export const withoutThinking = (text: string) =>
  text
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/^#+\s*/gm, '')
    .trim()

const AMOUNT = /₱\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m)?(?![a-z])/gi
const unit = (u: string | undefined) => (u?.toLowerCase() === 'k' ? 1000 : u?.toLowerCase() === 'm' ? 1_000_000 : 1)
const amountsIn = (text: string) => [...text.matchAll(AMOUNT)].map((m) => Number(m[1].replaceAll(',', '')) * unit(m[2]))

/**
 * False when the text mentions a peso amount that isn't in what KeyTwo gave the model. Rounding
 * is fine (₱5,658 for ₱5,658.20; ₱35k for ₱35,017.04).
 */
export function usesOnlyKnownAmounts(text: string, source: string): boolean {
  const known = amountsIn(source)
  return amountsIn(text).every((n) => known.some((k) => Math.abs(n - k) <= Math.max(1, k * 0.02)))
}

/** The reply without any sentence that has a peso amount KeyTwo never gave the model. */
export function dropMadeUpAmounts(reply: string, source: string): string {
  return reply
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((s) => usesOnlyKnownAmounts(s, source))
        .join(' ')
        .trim(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
