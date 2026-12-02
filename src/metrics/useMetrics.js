import { useState, useEffect, useEffectEvent, useRef } from 'react'
import { createScheduler } from './scheduler.js'
import { createRunner } from './runner.js'

// The latest finished calculation: { result, inputs }, or null before the first.
// `result` indexes into `inputs.places`, so always read the two together.
// Pass null as inputs while the data is not ready. `inputs` must be memoised.
export function useMetrics(inputs, { onSlow, onSettled, onError }) {
  const [snapshot, setSnapshot] = useState(null)
  const scheduler = useRef(null)
  const slow = useEffectEvent(onSlow)
  const settled = useEffectEvent(onSettled)
  const failed = useEffectEvent(onError)

  useEffect(() => {
    const created = createScheduler({
      createRunner,
      onResult: setSnapshot,
      onSlow: latest => slow(latest),
      onSettled: latest => settled(latest),
      onError: error => failed(error),
    })
    scheduler.current = created
    return () => created.dispose()
  }, [])

  useEffect(() => {
    if (inputs) scheduler.current.submit(inputs)
  }, [inputs])

  return snapshot
}

const affectsMetrics = (a, b) =>
  a.length === b.length && a.every((pin, i) => {
    const other = b[i]
    return pin.id === other.id && pin.coords === other.coords &&
      pin.colorId === other.colorId && pin.metadata === other.metadata
  })

// savedPins, but unchanged by edits that cannot move a count (names, links)
export function useMetricPins(savedPins) {
  const [stable, setStable] = useState(savedPins)
  if (stable !== savedPins && !affectsMetrics(stable, savedPins)) setStable(savedPins)
  return stable
}
