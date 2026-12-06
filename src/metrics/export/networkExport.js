// Export Network Discovery: the network diagram as one JSON object, in the layout of the Export Summary
// (parallel lists: `names` plus one list per breakdown value, same order), with the same network model.
//
// Everything is worked out here from what the diagram holds, so the file matches what the panel
// shows: the links in service, the stations and links taken out, the communities (or the held ones).
//
// Pure functions only: no React, no map.

import { betweennessScores } from '../analysis/betweenness.js'
import { flowDegrees } from '../analysis/flow.js'
import { walkMinutes } from '../analysis/units.js'
import { compareLines } from '../transit/lineOrder.js'
import { valueOf, splitTotals, splitLists, stats, byValue, round, COLOR_EXPORT_KEY } from './summary.js'
import { COLOR_KEY } from '../../utils/data/pinFilters.js'

const byId = (a, b) => Number(a) - Number(b)

// The stations a person can get on at from an origin, to take a line in a direction they could not otherwise reach
// sooner. Each route (a line in one direction) has a stop nearest the origin, reached by walking; its station is a
// candidate. A candidate is an onboarding station unless riding the network (the links in service, walking links
// of hubs included) from another candidate gets there in less time than walking to it. `excluded` lists those.
function onboardingOf(origin, model, lngLat, down) {
  const stationOfStop = new Map(Object.entries(model.stops).flatMap(([sid, list]) => list.map(s => [s.id, sid])))
  const direct = new Map()   // station -> { walkMin, metres, routes: [{ line, direction }] }
  for (const r of origin.routes || []) {
    const sid = stationOfStop.get(r.stopId)
    if (!sid || down.has(sid)) continue
    const d = direct.get(sid) || { walkMin: Infinity, metres: Infinity, routes: [] }
    if (r.walkMin < d.walkMin) { d.walkMin = r.walkMin; d.metres = r.metres }
    d.routes.push({ line: r.line, direction: r.direction })
    direct.set(sid, d)
  }
  // Least minutes to every station from the origin, walking to any candidate and riding on
  const adj = new Map()
  for (const [a, b, w] of model.links) {
    ;(adj.get(String(a)) || adj.set(String(a), []).get(String(a))).push([String(b), w])
    ;(adj.get(String(b)) || adj.set(String(b), []).get(String(b))).push([String(a), w])
  }
  const dist = new Map([...direct].map(([sid, d]) => [sid, d.walkMin]))
  const open = new Set(dist.keys())
  while (open.size) {
    let u = null
    for (const id of open) if (u === null || dist.get(id) < dist.get(u)) u = id
    open.delete(u)
    for (const [v, w] of adj.get(u) || []) {
      if (down.has(v) || down.has(u)) continue
      const t = dist.get(u) + w
      if (t < (dist.get(v) ?? Infinity) - 1e-9) { dist.set(v, t); open.add(v) }
    }
  }
  const onboarding = [], excluded = []
  for (const [sid, d] of [...direct].sort((x, y) => x[1].walkMin - y[1].walkMin || byId(x[0], y[0]))) {
    const station = { id: Number(sid), name: model.stops[sid]?.[0]?.name ?? null, coords: lngLat[sid] ?? null }
    if (d.walkMin <= dist.get(sid) + 1e-9) {
      const seen = new Set()
      const routes = d.routes.filter(r => !seen.has(`${r.line}|${r.direction}`) && seen.add(`${r.line}|${r.direction}`))
        .sort((x, y) => compareLines(x.line, y.line) || String(x.direction).localeCompare(String(y.direction)))
      onboarding.push({ ...station, distanceM: Math.round(d.metres), walkMin: round(d.walkMin), routes })
    } else {
      excluded.push({ ...station, directWalkMin: round(d.walkMin), fasterViaMin: round(dist.get(sid)) })
    }
  }
  return { onboardingStations: onboarding, onboardingExcluded: excluded }
}

// model: { stops: { stationId: [{ id, name }] }, links: [[a, b, minutes, method]] }, as the diagram has it
// lngLat: { stationId: [lng, lat] }; linesOf: { stationId: [line refs] }
// places, visible: the places and the indices of the saved pins that count (the Legend and Filter by applied)
// stopPins: { stopId: [place indices] } the pins in range of each stop; stopRadius: { stopId: metres }
// down: Set of station ids out of service; downLinks: Set of "a-b-1" / "a-b-0" keys taken out
// communities: [{ n, tag, ids }] as listed in the panel (held ones included); held: whether they are held
// origins: Transmission only (else []): [{ label, coords, start: { id, metres } | null, routes: [{ line, direction, stopId, walkMin, metres }] }]
//   start is the station the transmission starts from (the closest in service); routes is, for every line and direction, the
//   stop on it nearest the origin, within walking range, with the walk to it
// view: what the panel is showing, written as it is under `settings.view`
export function buildNetworkExport({
  mode, keys, places, visible, model, lngLat, linesOf, stopPins = {}, stopRadius = {}, down = new Set(), downLinks = new Set(),
  hubsOn, hubMin, hubSizeMin, lineRefs, disabledLines, communities, held = false, origins = [], settings = {}, accessKind = null, view = {},
  breakdownKey = null, exportedAt = new Date().toISOString(),
}) {
  const ids = Object.keys(model.stops).sort(byId)
  const nameOf = id => model.stops[id]?.[0]?.name ?? null
  const inService = ids.filter(id => !down.has(id))
  const links = model.links

  // Every value that occurs among the visible pins, so every list lines up
  const valuesByKey = {}
  for (const key of keys) {
    const seen = new Set()
    for (const i of visible) seen.add(valueOf(places[i], key))
    valuesByKey[key] = [...seen].sort(byValue)
  }

  const degree = Object.fromEntries(ids.map(id => [id, 0]))
  for (const [a, b] of links) { degree[a]++; degree[b]++ }
  const scores = betweennessScores(ids.map(Number), links.map(e => [e[0], e[1], Math.max(e[2], 1e-6)]))

  // Which way the transmission spreads from the origin(s): from each origin's closest station
  const sources = origins.map(o => o.start).filter(Boolean).map(c => ({ id: Number(c.id), minutes: walkMinutes(c.metres) }))
  const flow = sources.length ? flowDegrees(ids.map(Number), links, sources) : null

  const pinsOfStation = id => {
    const set = new Set()
    for (const s of model.stops[id] || []) for (const p of stopPins[s.id] || []) set.add(p)
    return [...set]
  }
  const reachOf = id => Math.max(0, ...(model.stops[id] || []).map(s => stopRadius[s.id] || 0))
  const stationPins = Object.fromEntries(ids.map(id => [id, pinsOfStation(id)]))
  const communityOf = {}
  for (const c of communities) for (const id of c.ids) communityOf[id] = c.tag

  // ── settings ────────────────────────────────────────────────────────────────
  const linkType = m => m === 1 ? 'transit' : 'walking'
  const out = {}
  out.settings = {
    mode,
    exportedAt,
    transitHubs: { on: !!hubsOn, sizeMin: hubsOn ? hubMin : null, defaultSizeMin: hubSizeMin },
    linesEnabled: lineRefs.filter(r => !disabledLines.has(r)).sort(compareLines),
    linesOff: [...disabledLines].sort(compareLines),
    stationsDown: [...down].sort(byId).map(id => ({ id: Number(id), name: nameOf(id) })),
    linksDown: [...downLinks].sort().map(k => {
      const [a, b, m] = k.split('-')
      return { from: Number(a), to: Number(b), fromName: nameOf(a) ?? null, toName: nameOf(b) ?? null, type: linkType(Number(m)) }
    }),
    communitiesHeld: !!held,
    ...(mode === 'transmission' ? { timeBudgetMin: settings.timeBudget } : { walkRadiusMin: settings.walkMin }),
    breakdownMetric: breakdownKey ?? COLOR_EXPORT_KEY,
    metadataKeys: keys,
    legend: settings.legend,
    districtSentiment: settings.sentiment,
    filters: (settings.filters || []).filter(f => f.key && !f.hidden).map(f => f.key === COLOR_KEY ? { ...f, key: COLOR_EXPORT_KEY } : f),
    view,
  }

  // ── origins (Transmission) ───────────────────────────────────────────────────
  if (origins.length) {
    out.origins = origins.map(o => ({
      label: o.label, coords: o.coords,
      ...(o.start ? { closestStation: { id: Number(o.start.id), name: nameOf(o.start.id), coords: lngLat[o.start.id] ?? null, distanceM: Math.round(o.start.metres), walkMin: round(walkMinutes(o.start.metres)) } } : {}),
      ...onboardingOf(o, model, lngLat, down),
    }))
  }

  // ── network statistics ───────────────────────────────────────────────────────
  const degreeBreakdown = {}
  for (const id of inService) degreeBreakdown[degree[id]] = (degreeBreakdown[degree[id]] || 0) + 1
  const nodeScores = inService.map(id => scores.nodes[id] || 0)
  const transit = links.filter(e => e[3] === 1), walking = links.filter(e => e[3] === 0)
  const inRangeAll = new Set(); for (const id of ids) for (const p of stationPins[id]) inRangeAll.add(p)
  out.networkStats = {
    stations: ids.length,
    stationsInService: inService.length,
    stationsDown: down.size,
    stationsDisconnected: inService.filter(id => !degree[id]).length,
    links: links.length,
    transitLinks: transit.length,
    walkingLinks: walking.length,
    linksDown: downLinks.size,
    averageDegree: inService.length ? round(inService.reduce((a, id) => a + degree[id], 0) / inService.length) : 0,
    degreeBreakdown: Object.fromEntries(Object.entries(degreeBreakdown).sort((a, b) => a[0] - b[0])),
    averageLinkMinutes: links.length ? round(links.reduce((a, e) => a + e[2], 0) / links.length) : 0,
    nodeBetweenness: stats(nodeScores),
    linkBetweenness: stats(scores.links),
    communitiesFormed: communities.length,
    pinsInRange: { total: inRangeAll.size, ...splitTotals(places, [...inRangeAll], keys, valuesByKey) },
  }

  // ── the network model, as in the Export Summary ──────────────────────────────
  out.networkModel = { hubSizeMin: hubsOn ? hubMin : hubSizeMin, walkingLinks: !!hubsOn, nodeCount: ids.length, idToStops: model.stops, links }

  // ── stations: parallel lists ────────────────────────────────────────────────
  const stationUnits = ids.map(id => stationPins[id])
  out.stations = {
    ids: ids.map(Number),
    names: ids.map(nameOf),
    coords: ids.map(id => lngLat[id] ?? null),
    lines: ids.map(id => linesOf[id] || []),
    inService: ids.map(id => !down.has(id)),
    degree: ids.map(id => degree[id]),
    ...(flow ? { inDegree: ids.map(id => flow.inDegree[id] || 0), outDegree: ids.map(id => flow.outDegree[id] || 0) } : {}),
    nodeBetweenness: ids.map(id => round(scores.nodes[id] || 0)),
    community: ids.map(id => communityOf[id] ?? null),
    walkReachM: ids.map(id => Math.round(reachOf(id))),
    pinsInRange: { total: stationUnits.map(u => u.length), ...splitLists(places, stationUnits, keys, valuesByKey) },
  }

  // ── links: parallel lists ───────────────────────────────────────────────────
  out.links = {
    from: links.map(e => e[0]), to: links.map(e => e[1]),
    fromName: links.map(e => nameOf(e[0])), toName: links.map(e => nameOf(e[1])),
    type: links.map(e => linkType(e[3])),
    minutes: links.map(e => e[2]),
    linkBetweenness: scores.links.map(round),
  }

  // ── communities: parallel lists ─────────────────────────────────────────────
  const inside = c => new Set(c.ids.map(Number))
  const weightOf = c => {
    const set = inside(c)
    const own = links.filter(e => set.has(e[0]) && set.has(e[1]))
    return own.length ? round(own.reduce((a, e) => a + e[2], 0) / own.length) : 0
  }
  const commUnits = communities.map(c => { const set = new Set(); for (const id of c.ids) for (const p of stationPins[id] || []) set.add(p); return [...set] })
  out.communities = {
    held: !!held,
    names: communities.map(c => c.tag),
    stations: communities.map(c => c.ids.length),
    ...(accessKind === 'reach' ? { stationsAccessible: communities.map(c => c.ids.filter(id => reachOf(id) > 0).length) } : {}),
    ...(accessKind === 'pin' ? {
      pinsAccessible: commUnits.map(u => u.length),
      pinsAccessiblePercent: commUnits.map(u => visible.length ? Math.round(u.length / visible.length * 1000) / 10 : 0),
    } : {}),
    averageWeightMin: communities.map(weightOf),
    stationIds: communities.map(c => c.ids.map(Number).sort((a, b) => a - b)),
    stationNames: communities.map(c => c.ids.slice().sort(byId).map(nameOf)),
    pinsInRange: { total: commUnits.map(u => u.length), ...splitLists(places, commUnits, keys, valuesByKey) },
  }

  return out
}
