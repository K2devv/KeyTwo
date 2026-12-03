/**
 * Talking to KeyTwo Coach (api/coach.ts). Coach is off until the user turns it on on this device;
 * only then is the finance snapshot (lib/coachSummary) sent with each question.
 */

const ON_KEY = 'keytwo-coach-on'
const CODE_KEY = 'keytwo-coach-code'

/** The web app calls its own /api/coach. The Android app sets VITE_COACH_URL to the deployed site's URL. */
export const COACH_URL = import.meta.env.VITE_COACH_URL || '/api/coach'

/** A failed Coach request; `status` is the HTTP status (401 means a missing or wrong access code). */
export class CoachError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export interface CoachTurn {
  role: 'user' | 'assistant'
  content: string
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    /* storage blocked: the setting lasts for this visit only */
  }
}

export const coachEnabled = () => read(ON_KEY) === '1'
export const setCoachEnabled = (on: boolean) => write(ON_KEY, on ? '1' : '')
export const coachCode = () => read(CODE_KEY)
export const setCoachCode = (code: string) => write(CODE_KEY, code.trim())

/** Sends the conversation and snapshot; calls `onText` with each piece of the reply as it streams in. */
export async function askCoach(messages: CoachTurn[], summary: string, onText: (text: string) => void, signal?: AbortSignal): Promise<void> {
  let res: Response
  try {
    res = await fetch(COACH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(coachCode() ? { 'x-coach-code': coachCode() } : {}) },
      body: JSON.stringify({ summary, messages }),
      signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new Error(navigator.onLine === false ? 'You’re offline. Coach needs an internet connection.' : 'Couldn’t reach Coach. Check your connection and try again.', { cause: err })
  }
  if (!res.ok || !res.body) {
    let message = `Coach isn’t available right now (error ${res.status}).`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      if (res.status === 404) message = 'Coach isn’t deployed on this site yet.'
    }
    throw new CoachError(message, res.status)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onText(decoder.decode(value, { stream: true }))
  }
}
