// Runs the on-device language model (WebLLM) off the main thread, so the app stays smooth while it
// loads and writes. See ./localModel.ts.
import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm'

const handler = new WebWorkerMLCEngineHandler()
self.addEventListener('message', (msg: MessageEvent) => handler.onmessage(msg))
