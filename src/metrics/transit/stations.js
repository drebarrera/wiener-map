// Stations of a line. A station is the platforms of one line that share a name, so
// the two directions of a station are one unit, not two stops. (A line never has two
// geographically separate stops with the same name.)
//
// Which stops belong to a line: the stops in the line's direction lists, plus stops
// that only the track-proximity fallback assigns to it (stopLines, see utils/stopLines.js),
// so the stations cover every stop the counts credit to the line.

import { distanceM } from '../analysis/geo.js'

// Station names go out as plain text: some stop names hold a narrow no-break space (U+202F)
// that looks like a space but does not match one. NFKC turns those into ordinary spaces.
const cleanName = name => name.normalize('NFKC').replace(/\s+/g, ' ').trim()
const nameOf = (stop, id) => cleanName(stop?.name || id)

const centre = pts => [
  pts.reduce((sum, p) => sum + p[0], 0) / pts.length,
  pts.reduce((sum, p) => sum + p[1], 0) / pts.length,
]

const pathLength = (order, at) =>
  order.reduce((sum, name, i) => i ? sum + distanceM(at.get(order[i - 1]), at.get(name)) : 0, 0)

// Combine one direction's order (reading the same way) into another's: a station the
// base lacks goes next to its neighbour in the other list, not at the end.
function mergeOrder(base, other) {
  const out = [...base]
  other.forEach((name, j) => {
    if (out.includes(name)) return
    let k = j - 1
    while (k >= 0 && !out.includes(other[k])) k--
    if (k >= 0) { out.splice(out.indexOf(other[k]) + 1, 0, name); return }
    k = j + 1
    while (k < other.length && !out.includes(other[k])) k++
    if (k < other.length) out.splice(out.indexOf(other[k]), 0, name)
    else out.push(name)
  })
  return out
}

// A station that is in no direction list goes where it adds the least walking to the line
function insertCheapest(order, name, at) {
  const here = at.get(name)
  let best = Infinity, index = order.length
  for (let i = 0; i <= order.length; i++) {
    const a = order[i - 1] && at.get(order[i - 1]), b = order[i] && at.get(order[i])
    const cost = a && b ? distanceM(a, here) + distanceM(here, b) - distanceM(a, b)
      : distanceM(a || b, here)
    if (cost < best) { best = cost; index = i }
  }
  order.splice(index, 0, name)
}

// The direction lists are sorted by snapped track position, which is off for a few stops
// near the ends of a line. Try nearby moves (a stop shifted a few places, a short
// stretch reversed) and keep the ones that shorten the path through the stations.
const WINDOW = 5, MIN_GAIN_M = 30
function refine(order, at) {
  let current = [...order], best = pathLength(current, at)
  for (;;) {
    let pick = null, pickLength = best - MIN_GAIN_M
    const consider = candidate => {
      const length = pathLength(candidate, at)
      if (length < pickLength) { pick = candidate; pickLength = length }
    }
    for (let i = 0; i < current.length; i++) {
      for (let k = i + 1; k < Math.min(current.length, i + WINDOW); k++) {
        consider([...current.slice(0, i), ...current.slice(i, k + 1).reverse(), ...current.slice(k + 1)])
      }
      for (let k = Math.max(0, i - WINDOW); k <= Math.min(current.length - 1, i + WINDOW); k++) {
        if (k === i) continue
        const moved = current.filter((_, j) => j !== i)
        moved.splice(k, 0, current[i])
        consider(moved)
      }
    }
    if (!pick) return current
    current = pick
    best = pickLength
  }
}

const cache = new WeakMap()   // lineData -> stopData -> stopLines -> { ref: stations }

// Returns [{ name, platforms: [{ id, coords }] }] in running order, for any line. Which end
// comes first follows the data and is not meaningful; the order of the stations is.
export function stationsOfLine(ref, lineData, stopData, stopLines = null) {
  const byStop = (cache.get(lineData)?.get(stopData) ?? new Map()).get(stopLines || null) ?? {}
  if (byStop[ref]) return byStop[ref]

  const stations = new Map()
  const add = id => {
    const stop = stopData[id]
    if (!stop?.coords) return
    const name = nameOf(stop, id)
    if (!stations.has(name)) stations.set(name, new Map())
    stations.get(name).set(id, { id, coords: stop.coords })
  }
  const lists = Object.values(lineData[ref]?.directions || {}).map(d => d.map(({ id }) => id))
  lists.forEach(ids => ids.forEach(add))
  for (const [id, refs] of Object.entries(stopLines || {})) if (refs.includes(ref)) add(id)

  const at = new Map([...stations].map(([name, platforms]) => [name, centre([...platforms.values()].map(p => p.coords))]))
  // Names in running order, one list per direction, both reading the same way
  const orders = lists.map((ids, i) => {
    const names = [...new Set(ids.map(id => nameOf(stopData[id], id)))].filter(n => stations.has(n))
    return i === 0 ? names : names.reverse()
  })
  let order = []
  if (orders.length > 0) {
    // Start from whichever direction, merged with the other, makes the shorter path
    const candidates = orders.map((base, i) =>
      orders.reduce((merged, other, j) => j === i ? merged : mergeOrder(merged, other), base))
    for (const c of candidates) for (const name of at.keys()) if (!c.includes(name)) insertCheapest(c, name, at)
    order = candidates.reduce((a, b) => pathLength(b, at) < pathLength(a, at) ? b : a)
  } else {
    for (const name of at.keys()) insertCheapest(order, name, at)
  }
  order = refine(order, at)

  const result = order.map(name => ({ name, platforms: [...stations.get(name).values()] }))
  if (!cache.has(lineData)) cache.set(lineData, new WeakMap())
  const byData = cache.get(lineData)
  if (!byData.has(stopData)) byData.set(stopData, new Map())
  const byLines = byData.get(stopData)
  byLines.set(stopLines || null, { ...(byLines.get(stopLines || null) || {}), [ref]: result })
  return result
}

// The pins (indices into places) within the line's walk of any platform of the station,
// each counted once. radius: { stopId: metres } for this line. `measured` is false when
// no platform has any walk left for the line.
export function stationPins(station, radius, candidates, places) {
  const reach = station.platforms.filter(({ id }) => (radius[id] || 0) > 0)
  if (reach.length === 0) return { indices: [], measured: false }
  const indices = candidates.filter(i =>
    reach.some(({ id, coords }) => distanceM(places[i].coords, coords) <= radius[id]))
  return { indices, measured: true }
}
