import { createEngine } from './engine.js'

const engine = createEngine()

self.onmessage = ({ data: { patch, settings } }) => {
  try {
    engine.update(patch)
    self.postMessage({ result: engine.run(settings) })
  } catch (e) {
    self.postMessage({ error: String(e?.message || e) })
  }
}
