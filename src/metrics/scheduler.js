// Decides when the engine runs.
//   - One run at a time. Changes made meanwhile collapse into one follow-up run.
//   - Only the data that changed since the last run is sent.
//   - onSlow fires if a change is still waiting after slowMs; onSettled follows.
//   - A failed run keeps the previous result on screen and starts a fresh runner.

const DATA_KEYS = ['places', 'districts', 'stops', 'stopResults', 'originResults']

export function createScheduler({ createRunner, onResult, onSlow, onSettled, onError, slowMs = 300 }) {
  let runner = null
  let sent = {}
  let latest = null, attempted = null
  let busy = false, disposed = false
  let timer = null, slow = false

  const stopTimer = () => { clearTimeout(timer); timer = null }
  const startTimer = () => {
    if (timer || slow) return
    timer = setTimeout(() => { timer = null; slow = true; onSlow(latest) }, slowMs)
  }

  async function pump() {
    if (busy || disposed || latest === attempted) return
    busy = true
    const inputs = latest
    const patch = {}
    for (const key of DATA_KEYS) if (inputs[key] !== sent[key]) patch[key] = inputs[key]
    let failure = null
    try {
      runner ||= createRunner()
      const result = await runner.run(patch, inputs.settings)
      if (disposed) return
      sent = inputs
      onResult({ result, inputs })
    } catch (e) {
      if (disposed) return
      failure = e
      runner?.dispose()
      runner = null
      sent = {}
    }
    attempted = inputs
    busy = false
    stopTimer()
    if (latest !== attempted) {   // something changed during the run
      startTimer()
      pump()
      return
    }
    const wasSlow = slow
    slow = false
    if (failure) onError(failure)
    else if (wasSlow) onSettled(inputs)
  }

  return {
    submit(inputs) {
      latest = inputs
      startTimer()
      pump()
    },
    dispose() {
      disposed = true
      stopTimer()
      runner?.dispose()
    },
  }
}
