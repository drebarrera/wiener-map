// What a hub popup says: the time to arrive and the directions each line covers.
// Pure helpers over a hub (from hubs.js) and the route results (from routes.js or transmission.js).

const activeOptions = (result, disabledLines) => (result?.allOptions || []).filter(o => !disabledLines?.has(o.line))

// Fastest time (minutes) to reach any stop of the hub, or null when none is reachable
export function hubArrival(hub, stopResults, disabledLines) {
  let best = null
  for (const id of hub.nodeIds) {
    for (const o of activeOptions(stopResults?.[id], disabledLines)) {
      if (best === null || o.total < best) best = o.total
    }
  }
  return best
}

// One row per (stop, direction) where `line` runs in the hub: { id, name, coords, direction, total }
// total is the time to arrive at that stop on that line, or null when out of reach.
export function hubLineStops(hub, line, stopData, stopResults, disabledLines) {
  const rows = []
  for (const id of hub.nodeIds) {
    const stop = stopData?.[id]
    for (const route of stop?.routes || []) {
      if (route.line !== line) continue
      const totals = activeOptions(stopResults?.[id], disabledLines)
        .filter(o => o.line === line && o.direction === route.direction).map(o => o.total)
      rows.push({ id, name: stop.name, coords: stop.coords, direction: route.direction,
        total: totals.length ? Math.min(...totals) : null })
    }
  }
  return rows.sort((a, b) => (a.direction || '').localeCompare(b.direction || '') || (a.total ?? 1e9) - (b.total ?? 1e9))
}
