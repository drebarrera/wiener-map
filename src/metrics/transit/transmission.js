// Transmission through hubs: journeys between the origin pin and a stop that change line at hubs.
//
// Transmission goes from the origin pin out to a stop. Without hubs, that is one line
// (routes.js). With hubs on, the trip may change line wherever a hub lets you change course:
//
//   origin ──walk──> stop ──ride A──> hub ──(walk)──> ride B ──> selected stop
//
// The search starts at the origin pin and works outwards: a "label" is the best known way
// to connect one boarding point with the origin, with its minutes and the lines it uses.
// Labels start as the single-line options from computeStopRoutes, then each label is
// extended outwards: at a hub, any other line that serves the hub can carry the trip on to
// every stop further out on that line. Legs are stored with the selected stop first and the
// origin last (the order the search meets them); the stop popup shows them from the origin.
//
// Rules, all checked by the tests:
//   - changing line is possible only at a hub (any platform of the hub's stations);
//   - the walk between the two platforms counts, at the app's walking speed;
//   - a trip only sprawls outwards: each leg ends farther from the origin than where it began,
//     so nothing loops back or doubles back;
//   - a line is never used twice in one journey, in either direction;
//   - changing is pointless when the arriving line carries on exactly as the one you
//     change to (same next station), so that change is not offered;
//   - lines that are toggled off are not ridden at all;
//   - a stop keeps the fastest journey per route, so the walking radius left over at
//     the stop is the largest one any journey allows.
//
// Pure functions only: no React, no map.

import { distanceM } from '../analysis/geo.js'
import { groupStations } from './hubs.js'
import { MAX_RANGE_MIN, rideMinutes, walkMinutes } from '../analysis/units.js'

const round1 = x => Math.round(x * 10) / 10

// Alternatives kept per boarding point. Journeys with different sets of lines can all be useful
// (a line used earlier blocks that line later), but their number explodes at long budgets,
// so only the fastest few are kept.
const MAX_LABELS_PER_POINT = 4
// Several origin pins: a stop is as close as its nearest origin, per line and direction.
// `results` is one computeStopRoutes output per origin.
export function combineOrigins(results) {
  if (results.length === 1) return results[0]
  const out = {}
  for (const result of results) {
    for (const [id, r] of Object.entries(result)) {
      const entry = out[id] ||= { name: r.name, coords: r.coords, options: new Map(), wrong: new Set(), opposite_ids: r.opposite_ids }
      for (const o of r.allOptions || []) {
        const key = routeKey(o.line, o.direction)
        if (!entry.options.has(key) || o.total < entry.options.get(key).total) entry.options.set(key, o)
      }
      for (const w of r.wrongDirRoutes || []) entry.wrong.add(w.line)
    }
  }
  const combined = {}
  for (const [id, e] of Object.entries(out)) {
    const allOptions = [...e.options.values()].sort((a, b) => a.total - b.total)
    const served = new Set(allOptions.map(o => o.line))
    combined[id] = {
      name: e.name, coords: e.coords, best: allOptions[0] || null, allOptions,
      wrongDirRoutes: [...e.wrong].filter(line => !served.has(line)).map(line => ({ line })),
      opposite_ids: e.opposite_ids,
    }
  }
  return combined
}

const routeKey = (line, direction) => `${line}|${direction}`

// Active routes by key: { line, direction, speed, entries: [{ id, cum_km }], index: Map(id -> position) }
function buildRoutes(lineData, stopData, disabledLines) {
  const routes = new Map()
  for (const [line, info] of Object.entries(lineData || {})) {
    if (disabledLines.has(line)) continue
    for (const [direction, listed] of Object.entries(info.directions || {})) {
      const entries = listed.filter(e => stopData[e.id])
      routes.set(routeKey(line, direction), {
        line, direction, speed: info.speed_kmh, entries,
        index: new Map(entries.map((e, i) => [e.id, i])),
      })
    }
  }
  return routes
}

// Minimal binary heap ordered by label time
function createQueue() {
  const items = []
  const swap = (i, j) => { [items[i], items[j]] = [items[j], items[i]] }
  return {
    get size() { return items.length },
    push(item) {
      items.push(item)
      let i = items.length - 1
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (items[parent].label.t <= items[i].label.t) break
        swap(i, parent); i = parent
      }
    },
    pop() {
      const top = items[0]
      const last = items.pop()
      if (items.length) {
        items[0] = last
        let i = 0
        for (;;) {
          const l = 2 * i + 1, r = l + 1
          let m = i
          if (l < items.length && items[l].label.t < items[m].label.t) m = l
          if (r < items.length && items[r].label.t < items[m].label.t) m = r
          if (m === i) break
          swap(i, m); i = m
        }
      }
      return top
    },
  }
}

const isSubset = (a, b) => a.every(line => b.includes(line))

// stopResults: output of computeStopRoutes. hubs: output of computeHubs (with nodeIds).
// Returns stopResults in the same shape, where options may carry:
//   legs:      [{ line, direction, board, alight, ride_min, walk_after_min }]  in travel order
//   transfers: number of line changes
export function extendThroughHubs({ stopResults, stopData, lineData, hubs, disabledLines = new Set(), origin, maxMin = MAX_RANGE_MIN, labelLimit = MAX_LABELS_PER_POINT }) {
  // origin: one [lng, lat] or a list of them; "outwards" means away from the nearest origin
  const origins = !origin ? [] : Array.isArray(origin[0]) ? origin : [origin]
  if (!stopResults || !hubs?.length || !origins.length) return stopResults
  const fromOrigin = id => Math.min(...origins.map(o => distanceM(stopData[id].coords, o)))
  const routes = buildRoutes(lineData, stopData, disabledLines)

  const hubOfNode = new Map()
  for (const hub of hubs) for (const id of hub.nodeIds) hubOfNode.set(id, hub)

  const nodeIds = [...new Set([...routes.values()].flatMap(r => r.entries.map(e => e.id)))]
  const stationOf = groupStations(stopData, nodeIds)
  const nextStation = (route, i) => (i + 1 < route.entries.length ? stationOf.get(route.entries[i + 1].id) : null)

  // Labels per boarding point (stop + route). A label is dominated by one that is no slower
  // and uses a subset of its lines, so only the useful ones are kept.
  const labels = new Map()
  const queue = createQueue()
  function offer(stopId, route, label) {
    const key = `${stopId}\u0000${routeKey(route.line, route.direction)}`
    const list = labels.get(key) || []
    if (list.some(m => m.t <= label.t && isSubset(m.used, label.used))) return
    const kept = list.filter(m => !(label.t <= m.t && isSubset(label.used, m.used)))
    kept.push(label)
    if (kept.length > labelLimit) {
      kept.sort((a, b) => a.t - b.t)
      kept.length = labelLimit
      if (!kept.includes(label)) return
    }
    labels.set(key, kept)
    queue.push({ stopId, route, label })
  }

  // Start: every single-line option from the origin's own routes
  for (const [stopId, result] of Object.entries(stopResults)) {
    for (const option of result.allOptions || []) {
      const route = routes.get(routeKey(option.line, option.direction))
      if (!route || option.total >= maxMin) continue
      offer(stopId, route, {
        t: option.total,
        used: [option.line],
        legs: [{ line: option.line, direction: option.direction, board: stopId, alight: option.alight_id || stopId,
          alight_name: stopData[option.alight_id]?.name, board_name: stopData[stopId].name,
          ride_min: option.transit_min, walk_after_min: option.walk_min }],
      })
    }
  }

  // Extend upstream through hubs, fastest labels first
  while (queue.size) {
    const { stopId, route, label } = queue.pop()
    const live = labels.get(`${stopId}\u0000${routeKey(route.line, route.direction)}`)
    if (!live?.includes(label)) continue   // a better label replaced this one
    const hub = hubOfNode.get(stopId)
    if (!hub) continue
    const nextB = nextStation(route, route.index.get(stopId))
    for (const hubNode of hub.nodeIds) {
      const arrival = stopData[hubNode]
      if (!arrival) continue
      const walk = walkMinutes(distanceM(arrival.coords, stopData[stopId].coords))
      const hubDist = Math.max(fromOrigin(hubNode), fromOrigin(stopId))
      for (const { line, direction } of arrival.routes || []) {
        if (label.used.includes(line)) continue
        const arriving = routes.get(routeKey(line, direction))
        const at = arriving?.index.get(hubNode)
        if (at === undefined) continue
        const nextA = nextStation(arriving, at)
        if (nextA !== null && nextA === nextB) continue   // the arriving line carries on the same way
        for (let i = at - 1; i >= 0; i--) {
          if (fromOrigin(arriving.entries[i].id) <= hubDist) continue   // would not move outwards
          const ride = rideMinutes(arriving.entries[at].cum_km - arriving.entries[i].cum_km, arriving.speed)
          const t = label.t + walk + ride
          if (t >= maxMin) break   // farther upstream only takes longer
          offer(arriving.entries[i].id, arriving, {
            t,
            used: [...label.used, line].sort(),
            legs: [{ line, direction, board: arriving.entries[i].id, alight: hubNode, alight_name: arrival.name, board_name: stopData[arriving.entries[i].id].name,
              ride_min: ride, walk_after_min: walk }, ...label.legs],
          })
        }
      }
    }
  }

  // Fastest journey per route at each stop
  const bestPerRoute = new Map()   // stopId -> Map(routeKey -> label)
  for (const [key, list] of labels) {
    const [stopId, rk] = key.split('\u0000')
    const fastest = list.reduce((a, b) => (b.t < a.t || (b.t === a.t && b.used.length < a.used.length) ? b : a))
    if (!bestPerRoute.has(stopId)) bestPerRoute.set(stopId, new Map())
    bestPerRoute.get(stopId).set(rk, fastest)
  }

  const out = { ...stopResults }
  for (const [stopId, perRoute] of bestPerRoute) {
    const base = stopResults[stopId]
    const options = [...perRoute].map(([rk, label]) => {
      const { line, direction } = routes.get(rk)
      const ride = label.legs.reduce((sum, leg) => sum + leg.ride_min, 0)
      return {
        line, direction,
        alight_id: label.legs.at(-1).alight,
        transit_min: round1(ride),
        walk_min: round1(label.t - ride),
        total: round1(label.t),
        legs: label.legs,
        transfers: label.legs.length - 1,
      }
    })
    // Options of toggled-off lines stay, so the stop popup can still say they are off
    const toggledOff = (base?.allOptions || []).filter(o => disabledLines.has(o.line))
    const allOptions = [...options, ...toggledOff].sort((a, b) => a.total - b.total)
    const active = allOptions.filter(o => !disabledLines.has(o.line))
    out[stopId] = {
      name: base?.name ?? stopData[stopId].name,
      coords: base?.coords ?? stopData[stopId].coords,
      best: active[0] || null,
      allOptions,
      wrongDirRoutes: base?.wrongDirRoutes || [],
      opposite_ids: base?.opposite_ids ?? stopData[stopId].opposite_ids ?? {},
    }
  }
  return out
}
