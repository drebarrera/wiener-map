// Runs the engine in a Web Worker so the page stays responsive. Without worker
// support (tests) it runs on the main thread. One run at a time.

import { createEngine } from './engine.js'

function inlineRunner() {
  const engine = createEngine()
  return {
    run: (patch, settings) => new Promise((resolve, reject) => setTimeout(() => {
      try { engine.update(patch); resolve(engine.run(settings)) } catch (e) { reject(e) }
    })),
    dispose() {},
  }
}

export function createRunner() {
  if (typeof Worker === 'undefined') return inlineRunner()
  const worker = new Worker(new URL('./metrics.worker.js', import.meta.url), { type: 'module' })
  let pending = null
  const settle = (error, result) => {
    if (!pending) return
    const { resolve, reject } = pending
    pending = null
    if (error) reject(new Error(error))
    else resolve(result)
  }
  worker.onmessage = ({ data }) => settle(data.error, data.result)
  worker.onerror = e => settle(e.message || 'The metrics worker stopped')
  return {
    run: (patch, settings) => new Promise((resolve, reject) => {
      pending = { resolve, reject }
      worker.postMessage({ patch, settings })
    }),
    dispose: () => worker.terminate(),
  }
}
