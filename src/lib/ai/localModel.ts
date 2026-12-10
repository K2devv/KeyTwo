import type { ChatCompletionMessageParam, ChatCompletionRequest } from '@mlc-ai/web-llm'
import type { FromWorker, ToWorker } from './llm.worker'
import { create } from 'zustand'
import { languageOf, withoutThinking } from './replyText'

/**
 * Coach's optional on-device AI: a small open language model (Qwen 3.5) that runs on this device's
 * graphics chip through WebGPU (WebLLM). It's downloaded once from Hugging Face, kept in the app's
 * cache, and then works offline. Nothing about your money leaves the device.
 *
 * Questions the built-in Coach (lib/coachEngine) recognises get its exact, instant answer. The model
 * answers everything else, in the user's own words, from a summary of their finances
 * (lib/coachSummary). Small models are unreliable with numbers and with Filipino, so replies are
 * checked (usesOnlyKnownAmounts) and the built-in answers are never handed to the model to reword.
 */

export type ModelSize = 'light' | 'better' | 'best'

export const MODELS: Record<ModelSize, { label: string; detail: string; f16: string; f32: string; downloadMB: number }> = {
  light: { label: 'Light', detail: 'Faster, smaller download. Fine for most phones and laptops.', f16: 'Qwen3.5-0.8B-q4f16_1-MLC', f32: 'Qwen3.5-0.8B-q4f32_1-MLC', downloadMB: 600 },
  better: { label: 'Better', detail: 'Clearer answers. Needs a newer computer or phone with more memory.', f16: 'Qwen3.5-2B-q4f16_1-MLC', f32: 'Qwen3.5-2B-q4f32_1-MLC', downloadMB: 1400 },
  best: {
    label: 'Best (computers)',
    detail: 'Understands Taglish best and gives the most useful advice. Needs a computer with a recent graphics chip and 8 GB of memory or more.',
    f16: 'Qwen3.5-4B-q4f16_1-MLC',
    f32: 'Qwen3.5-4B-q4f32_1-MLC',
    downloadMB: 2700,
  },
}

/** The biggest model is offered on computers only: phones don't have the memory for it. */
export function modelChoices(): ModelSize[] {
  const phone = typeof navigator !== 'undefined' && (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || !!(window as Window & { Capacitor?: unknown }).Capacitor)
  return phone ? ['light', 'better'] : ['light', 'better', 'best']
}

/** Models earlier versions of KeyTwo downloaded; their files are cleared to free the space. */
const OLD_MODELS = ['Qwen2.5-0.5B-Instruct-q4f16_1-MLC', 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC']

const CHOICE_KEY = 'keytwo-ai-model'

export type ModelStatus = 'checking' | 'unsupported' | 'off' | 'loading' | 'ready' | 'error'

interface ModelState {
  status: ModelStatus
  size: ModelSize | null
  /** 0..1 while downloading or loading. */
  progress: number
  detail: string
  /** Whether the GPU can use 16-bit maths (smaller, faster model files). */
  f16: boolean
}

export const useLocalModel = create<ModelState>(() => ({
  status: 'checking',
  size: (localStorage.getItem(CHOICE_KEY) as ModelSize | null) ?? null,
  progress: 0,
  detail: '',
  f16: false,
}))

/** The model runs in a worker (llm.worker.ts); `engine` is true once a model is loaded there. */
let worker: Worker | null = null
let engine = false
let loading: Promise<void> | null = null
let nextId = 1
const calls = new Map<number, { resolve: (text: string) => void; reject: (err: Error) => void; onDelta?: (delta: string) => void }>()

function getWorker(): Worker {
  if (worker) return worker
  const w = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' })
  w.addEventListener('message', (e: MessageEvent<FromWorker>) => {
    const m = e.data
    if (m.type === 'progress') {
      useLocalModel.setState({ progress: m.progress, detail: friendlyProgress(m.text) })
      return
    }
    const pending = calls.get(m.id)
    if (!pending) return
    if (m.type === 'delta') pending.onDelta?.(m.text)
    else {
      calls.delete(m.id)
      if (m.type === 'ok') pending.resolve(m.text ?? '')
      else pending.reject(new Error(m.message))
    }
  })
  w.addEventListener('error', (e) => {
    for (const c of calls.values()) c.reject(new Error(e.message || 'The AI model stopped.'))
    calls.clear()
    worker = null
    engine = false
  })
  worker = w
  return w
}

type Request = ToWorker extends infer T ? (T extends { id: number } ? Omit<T, 'id'> : never) : never

function call(req: Request, onDelta?: (delta: string) => void): Promise<string> {
  const id = nextId++
  return new Promise((resolve, reject) => {
    calls.set(id, { resolve, reject, onDelta })
    getWorker().postMessage({ ...req, id } as ToWorker)
  })
}

const chat = (request: ChatCompletionRequest, onDelta?: (delta: string) => void) => call({ type: 'chat', request }, onDelta)

type Adapter = { features: { has: (f: string) => boolean } }
type GPUish = { requestAdapter: () => Promise<Adapter | null> }

/** Can this device run the model? (WebGPU with a usable graphics adapter.) */
export async function checkSupport(): Promise<boolean> {
  const gpu = (navigator as unknown as { gpu?: GPUish }).gpu
  let adapter: Adapter | null = null
  try {
    adapter = gpu ? await gpu.requestAdapter() : null
  } catch {
    adapter = null
  }
  const st = useLocalModel.getState()
  if (!adapter) {
    useLocalModel.setState({ status: 'unsupported' })
    return false
  }
  useLocalModel.setState({ f16: adapter.features.has('shader-f16'), status: st.status === 'checking' ? (st.size ? 'loading' : 'off') : st.status })
  return true
}

const modelId = (size: ModelSize) => (useLocalModel.getState().f16 ? MODELS[size].f16 : MODELS[size].f32)

/** Downloads (first time) and starts the model. Safe to call again; reuses a running load. */
export function startModel(size: ModelSize): Promise<void> {
  if (engine && useLocalModel.getState().size === size && useLocalModel.getState().status === 'ready') return Promise.resolve()
  loading ??= (async () => {
    localStorage.setItem(CHOICE_KEY, size)
    useLocalModel.setState({ size, status: 'loading', progress: 0, detail: 'Starting…' })
    try {
      engine = false
      await call({ type: 'load', model: modelId(size) })
      engine = true
      useLocalModel.setState({ status: 'ready', progress: 1, detail: '' })
      void call({ type: 'delete', models: OLD_MODELS }).catch(() => undefined)
    } catch (err) {
      engine = false
      useLocalModel.setState({ status: 'error', detail: explain(err) })
    } finally {
      loading = null
    }
  })()
  return loading
}

function friendlyProgress(text: string): string {
  const fetched = text.match(/Fetching param cache\[(\d+)\/(\d+)\]: (\d+)MB fetched/)
  if (fetched) return `Downloading the model: ${fetched[3]} MB so far`
  if (/Loading model from cache/i.test(text)) return 'Loading the model…'
  if (/shader|compil/i.test(text)) return 'Preparing the graphics chip…'
  return text.length > 80 ? 'Getting the model ready…' : text
}

function explain(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err)
  if (/quota|storage/i.test(m)) return 'Not enough free storage on this device for the model.'
  if (/network|fetch|Failed to fetch/i.test(m)) return 'The download was interrupted. Check your internet connection and try again.'
  if (/memory|OOM|out of/i.test(m)) return 'This device ran out of memory. Try the Light model.'
  return `The model couldn’t start: ${m.slice(0, 160)}`
}

/** Stops the model and forgets the choice. With `remove`, also deletes the downloaded files. */
export async function turnOffModel(remove = false) {
  const size = useLocalModel.getState().size
  localStorage.removeItem(CHOICE_KEY)
  try {
    if (engine) await call({ type: 'unload' })
  } catch {
    /* already stopped */
  }
  engine = false
  if (remove && size) await call({ type: 'delete', models: [MODELS[size].f16, MODELS[size].f32] }).catch(() => undefined)
  useLocalModel.setState({ status: 'off', size: null, progress: 0, detail: '' })
}

export function stopReply() {
  if (engine) worker?.postMessage({ type: 'interrupt' } satisfies ToWorker)
}

const SYSTEM = `You are KeyTwo Coach, a friendly money coach inside KeyTwo, a personal finance app used in the Philippines. Amounts are in Philippine pesos (₱).
Rules:
- Use ONLY the numbers given in the user's finances below. Never invent, estimate or recalculate amounts.
- Keep it short: 2 to 5 sentences, easy to read on a phone. Plain text only: no markdown, no asterisks, no headings or tables.
- End with one practical suggestion.
- If the finances below don't answer the question, say what you can't see and suggest a question you can answer.
- You are not a licensed financial adviser; for investments, insurance, taxes or legal matters give general guidance only.`

export interface ReplyInput {
  question: string
  /** The finance summary (lib/coachSummary) the model answers from. */
  summary: string
  /** The built-in Coach's answer to this question, when it had one, as extra context. */
  facts?: string
  history: { role: 'user' | 'assistant'; content: string }[]
}

/**
 * Streams a reply to an open or advice question, answered from the finance summary. Resolves with
 * the full text.
 */
/**
 * Picks the most likely category for a payee KeyTwo has never seen, from the user's own categories.
 * Returns null when the model isn't running or its answer isn't one of the categories.
 */
export async function suggestCategory(payee: string, categories: string[]): Promise<string | null> {
  if (!engine || useLocalModel.getState().status !== 'ready' || !payee.trim() || !categories.length) return null
  try {
    const answer = await chat({
      messages: [
        {
          role: 'system',
          content: `You sort purchases in the Philippines into categories. Reply with exactly one category name from this list and nothing else:\n${categories.join('\n')}`,
        },
        { role: 'user', content: `Payee: ${payee.trim().slice(0, 60)}` },
      ],
      temperature: 0,
      max_tokens: 12,
      extra_body: { enable_thinking: false },
    })
    const text = withoutThinking(answer).trim().toLowerCase().replace(/[."']/g, '')
    return categories.find((c) => c.toLowerCase() === text) ?? categories.find((c) => text.includes(c.toLowerCase())) ?? null
  } catch {
    return null
  }
}

export async function writeReply(input: ReplyInput, onText: (text: string) => void): Promise<string> {
  if (!engine) throw new Error('The AI model isn’t running.')
  const facts = input.facts ? `\n\nKeyTwo's own figures for this question:\n${input.facts}` : ''
  const lang = languageOf(input.question)
  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: `${SYSTEM}\nWrite your reply in ${lang}.\n\nThe user's finances:\n${input.summary}${facts}` },
    ...input.history.slice(-4),
    // Small models follow the last thing they read, so the language rule is repeated here.
    { role: 'user', content: lang === 'English' ? input.question : `${input.question}\n\n(Please answer in simple English.)` },
  ]
  let text = ''
  const full = await chat(
    {
    messages,
    stream: true,
    temperature: 0.3,
    frequency_penalty: 0.4,
    max_tokens: 260,
    // Qwen 3.5 can "think" before answering; that's slow on a phone and not needed for short replies.
    extra_body: { enable_thinking: false },
    },
    (delta) => {
      text += delta
      onText(withoutThinking(text))
    },
  )
  return withoutThinking(full || text)
}
