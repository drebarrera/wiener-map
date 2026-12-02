// Which stops can be walked from, and how far, per line. Pins play no part here,
// and neither does the district legend: it hides pins, not stops.
//
// A reach is { radius, lines }, both indexed like `stops`:
//   radius[i]  metres walkable from stop i, 0 if the stop is not in range
//   lines[i]   [{ ref, radiusM }] enabled lines that reach it

import { MIN_REACH_M, walkMetres } from './units.js'

export function buildStops(stopData, stopLines) {
  return Object.entries(stopData || {})
    .filter(([, stop]) => stop.coords)
    .map(([id, stop]) => ({
      id,
      coords: stop.coords,
      // Until stopLines has loaded, fall back to the lines listed on the stop
      lines: stopLines?.[id] || [...new Set((stop.routes || []).map(r => r.line))],
    }))
}

const emptyReach = n => ({ radius: new Float64Array(n), lines: Array.from({ length: n }, () => []) })

// Transportation: the same walk radius from every stop with an enabled line
export function transportationReach(stops, disabledLines, walkMin) {
  const reach = emptyReach(stops.length)
  const radiusM = walkMetres(walkMin)
  stops.forEach((stop, i) => {
    const enabled = stop.lines.filter(ref => !disabledLines.has(ref))
    if (stop.lines.length > 0 && enabled.length === 0) return
    reach.radius[i] = radiusM
    reach.lines[i] = enabled.map(ref => ({ ref, radiusM }))
  })
  return reach
}

// Transmission: each line leaves its own walking time at a stop. The stop's
// circle is the largest of these.
export function transmissionReach(stops, stopResults, disabledLines, timeBudget) {
  const reach = emptyReach(stops.length)
  stops.forEach((stop, i) => {
    const fastest = new Map()   // line -> minutes, over both directions
    for (const { line, total } of stopResults?.[stop.id]?.allOptions || []) {
      if (disabledLines.has(line)) continue
      if (!fastest.has(line) || total < fastest.get(line)) fastest.set(line, total)
    }
    for (const [ref, total] of fastest) {
      const radiusM = walkMetres(timeBudget - total)
      if (radiusM < MIN_REACH_M) continue
      reach.lines[i].push({ ref, radiusM })
      reach.radius[i] = Math.max(reach.radius[i], radiusM)
    }
  })
  return reach
}
