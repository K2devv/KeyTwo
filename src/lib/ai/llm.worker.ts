// Runs the on-device language model (WebLLM) off the main thread, so the app stays smooth while it
// loads and writes. See ./localModel.ts.
//
// The page talks to this worker with a few small messages (below) instead of WebLLM's own
// worker client, so the 6 MB WebLLM library is downloaded once, for this worker, not twice.
import { CreateMLCEngine, deleteModelAllInfoInCache, type ChatCompletionRequest, type MLCEngine } from '@mlc-ai/web-llm'

export type ToWorker =
  | { id: number; type: 'load'; model: string }
  | { id: number; type: 'unload' }
  | { id: number; type: 'chat'; request: ChatCompletionRequest }
  | { id: number; type: 'delete'; models: string[] }
  | { type: 'interrupt' }

export type FromWorker =
  | { type: 'progress'; progress: number; text: string }
  | { id: number; type: 'delta'; text: string }
  | { id: number; type: 'ok'; text?: string }
  | { id: number; type: 'error'; message: string }

let engine: MLCEngine | null = null
const post = (m: FromWorker) => self.postMessage(m)

self.addEventListener('message', async (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type === 'interrupt') {
    engine?.interruptGenerate()
    return
  }
  try {
    if (msg.type === 'load') {
      await engine?.unload()
      engine = await CreateMLCEngine(msg.model, { initProgressCallback: (r) => post({ type: 'progress', progress: r.progress, text: r.text }) })
      post({ id: msg.id, type: 'ok' })
    } else if (msg.type === 'unload') {
      await engine?.unload()
      engine = null
      post({ id: msg.id, type: 'ok' })
    } else if (msg.type === 'delete') {
      for (const m of msg.models) await deleteModelAllInfoInCache(m).catch(() => undefined)
      post({ id: msg.id, type: 'ok' })
    } else if (msg.type === 'chat') {
      if (!engine) throw new Error('The AI model isn’t running.')
      if (msg.request.stream) {
        const stream = await engine.chat.completions.create({ ...msg.request, stream: true })
        let text = ''
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content ?? ''
          if (!delta) continue
          text += delta
          post({ id: msg.id, type: 'delta', text: delta })
        }
        post({ id: msg.id, type: 'ok', text })
      } else {
        const res = await engine.chat.completions.create({ ...msg.request, stream: false })
        post({ id: msg.id, type: 'ok', text: res.choices[0]?.message?.content ?? '' })
      }
    }
  } catch (err) {
    post({ id: msg.id, type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
})
