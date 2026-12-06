// Transmission mode: how long it takes to get between the origin pin and each stop, per line.
//
// For every stop and every route through it, find the stop on that route (past
// this one) that is closest to the origin, ride there, and walk the rest. The
// result is indexed by stop id:
//   { name, coords, best, allOptions, wrongDirRoutes, opposite_ids }
// where an option is { line, direction, alight_id, transit_min, walk_min, total } in minutes.

import { distanceM } from '../analysis/geo.js'
import { HOME_SNAP_M, MAX_ALIGHT_WALK_MIN, walkMinutes, rideMinutes } from '../analysis/units.js'

const round1 = x => Math.round(x * 10) / 10

export function computeStopRoutes(stopData, lineData, origin) {
  const output = {}
  for (const [osmId, stopInfo] of Object.entries(stopData)) {
    if (!stopInfo.routes?.length) continue
    const validOptions = []
    const wrongDirOptions = []
    for (const { line, direction } of stopInfo.routes) {
      const lineInfo = lineData[line]
      const ordered = lineInfo?.directions[direction]
      if (!ordered) continue

      // Where to get off: the stop on this route nearest the origin
      let bestDist = Infinity, alightEntry = null
      for (const entry of ordered) {
        if (entry.snap_dist >= HOME_SNAP_M) continue
        const stop = stopData[entry.id]
        if (!stop) continue
        const d = distanceM(stop.coords, origin)
        if (d < bestDist) { bestDist = d; alightEntry = entry }
      }
      const alightStop = alightEntry && stopData[alightEntry.id]
      if (!alightStop) continue
      const walkMin = walkMinutes(distanceM(alightStop.coords, origin))
      if (walkMin > MAX_ALIGHT_WALK_MIN) continue

      const boardEntry = ordered.find(e => e.id === osmId)
      if (!boardEntry) continue
      if (boardEntry.cum_km > alightEntry.cum_km + 0.01) {   // the stop is on the way away from the origin
        wrongDirOptions.push({ line })
        continue
      }
      const transitMin = boardEntry.id === alightEntry.id
        ? 0
        : rideMinutes(alightEntry.cum_km - boardEntry.cum_km, lineInfo.speed_kmh)
      if (transitMin < 0) continue
      validOptions.push({
        line, direction,
        alight_id: alightEntry.id,
        transit_min: round1(transitMin),
        walk_min: round1(walkMin),
        total: round1(transitMin + walkMin),
      })
    }
    if (!validOptions.length && !wrongDirOptions.length) continue
    validOptions.sort((a, b) => a.total - b.total)
    output[osmId] = {
      name: stopInfo.name,
      coords: stopInfo.coords,
      best: validOptions[0] || null,
      allOptions: validOptions,
      wrongDirRoutes: wrongDirOptions,
      opposite_ids: stopInfo.opposite_ids || {},
    }
  }
  return output
}

// The platform across the road that serves `line` in the useful direction:
// the one the stop data names, else another reachable stop with the same name.
export function findOppositeStopId({ osmId, line, name, stopResults, stopData }) {
  const result = stopResults?.[osmId]
  if (result?.opposite_ids?.[line]) return result.opposite_ids[line]
  return Object.keys(stopResults || {}).find(id => {
    if (id === osmId) return false
    if (stopData?.[id]?.name !== name) return false
    const routes = stopData[id].routes || []
    return routes.some(r => r.line === line) && stopResults[id]?.allOptions?.some(o => o.line === line)
  }) || null
}
