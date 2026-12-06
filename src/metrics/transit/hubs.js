// Hubs: places in the network where a rider can change course.
//
// A "station" is one stop with all its platform nodes (opposite platforms and
// same-named nodes close together). The network is the graph of stations joined
// by the hops that lines actually run.
//
// A station is a hub when
//   fork: the hops that meet there are not all served by the same set of lines
//         (a crossing, a branch, a merge, or a line that ends while another
//         continues). Lines that run the same stretch together serve identical
//         hops, so a stop in the middle of a shared stretch is never a hub;
//   link: another station within the hub radius is served by different lines only
//         (for example a U-Bahn entrance and a tram stop a short walk apart).
// Linked stations form one hub with a single circle between them.
//
// Two directions of the same line are never a change of course. Lines toggled off
// are left out before anything is computed, so no hub ever exists because of them.
//
// Stops that are down (downStops, see outages.js) are left out too, and a line is cut where
// one stood. Two stations on opposite sides of a cut no longer share that line, so within the
// hub radius they link: a rider can walk across the gap.
//
// Pure functions only: no React, no map.

import { distanceM } from '../analysis/geo.js'
import { walkMetres } from '../analysis/units.js'

const SAME_STATION_M = 150   // same-named platform nodes this close are one station

// Station id for every stop node that a line uses (union-find over platform pairs)
export function groupStations(stopData, nodeIds) {
  const parent = new Map(nodeIds.map(id => [id, id]))
  const find = id => {
    while (parent.get(id) !== id) { parent.set(id, parent.get(parent.get(id))); id = parent.get(id) }
    return id
  }
  const union = (a, b) => {
    if (!parent.has(a) || !parent.has(b)) return
    const ra = find(a), rb = find(b)
    if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb)
  }
  const byName = new Map()
  for (const id of nodeIds) {
    for (const opposite of Object.values(stopData[id].opposite_ids || {})) union(id, opposite)
    const name = stopData[id].name
    if (!byName.has(name)) byName.set(name, [])
    byName.get(name).push(id)
  }
  for (const ids of byName.values()) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        if (distanceM(stopData[ids[i]].coords, stopData[ids[j]].coords) <= SAME_STATION_M) union(ids[i], ids[j])
      }
    }
  }
  return new Map(nodeIds.map(id => [id, find(id)]))
}

const lineOrder = (a, b) => {
  const na = Number(a), nb = Number(b)
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
  if (!Number.isNaN(na)) return 1
  if (!Number.isNaN(nb)) return -1
  return a < b ? -1 : a > b ? 1 : 0
}

const add = (map, key, value) => {
  if (!map.has(key)) map.set(key, new Set())
  map.get(key).add(value)
}

// hubMin: hub size in walking minutes (0 means hubs are off).
// Returns [{ id, name, coords, radiusM, kind: 'fork'|'link', nodeIds, lines: [refs], stops: [{ name, lines }] }]
// downHops: hops cut by links that are down (outages.js hopsOf); unlinked: [[stopId, stopId]] pairs of
// stations that may not be joined by a walk (a walking link taken out).
export function computeHubs({ lineData, stopData, hubMin, disabledLines = new Set(), downStops = new Set(), downHops = new Set(), unlinked = [] }) {
  if (!(hubMin > 0) || !lineData || !stopData) return []
  const radiusM = walkMetres(hubMin)

  const active = Object.entries(lineData).filter(([ref]) => !disabledLines.has(ref))
  const nodeIds = [...new Set(active.flatMap(([, l]) => Object.values(l.directions).flat().map(e => e.id)))]
    .filter(id => stopData[id] && !downStops.has(id))
  const stationOf = groupStations(stopData, nodeIds)

  // Hops between consecutive stations, and the lines that run each hop
  const hopLines = new Map()       // "a|b" -> Set(line)
  const stationHops = new Map()    // station -> Set("a|b")
  const stationLines = new Map()   // station -> Set(line)
  const pieces = new Map()         // line -> union-find over its stations, joined where the line runs on
  for (const [ref, line] of active) {
    const parent = new Map()
    const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x) } return x }
    for (const entries of Object.values(line.directions)) {
      // A stop that is down cuts the direction into stretches that run on their own
      const stretches = [[]]
      let before = null
      for (const { id } of entries) {
        if (downStops.has(id)) { stretches.push([]); before = null; continue }
        if (before && downHops.has(`${before}>${id}`)) stretches.push([])
        before = id
        const s = stationOf.get(id)
        const seq = stretches.at(-1)
        if (s !== undefined && s !== seq.at(-1)) seq.push(s)
      }
      for (const seq of stretches) {
        seq.forEach(s => { add(stationLines, s, ref); if (!parent.has(s)) parent.set(s, s) })
        for (let i = 1; i < seq.length; i++) {
          const key = seq[i - 1] < seq[i] ? `${seq[i - 1]}|${seq[i]}` : `${seq[i]}|${seq[i - 1]}`
          add(hopLines, key, ref)
          add(stationHops, seq[i - 1], key)
          add(stationHops, seq[i], key)
          const ra = find(seq[i - 1]), rb = find(seq[i])
          if (ra !== rb) parent.set(ra, rb)
        }
      }
    }
    pieces.set(ref, { parent, find })
  }
  // The stretch of each line a station is on: the same line either side of a cut is not shared
  const stretchesOf = new Map()    // station -> Set("line:root")
  for (const [ref, { parent, find }] of pieces) for (const s of parent.keys()) add(stretchesOf, s, `${ref}:${find(s)}`)

  // Station details: name and position from its platform nodes
  const members = new Map()
  for (const id of nodeIds) add(members, stationOf.get(id), id)
  const info = new Map()
  for (const [s, ids] of members) {
    const nodes = [...ids].map(id => stopData[id])
    info.set(s, {
      name: nodes[0].name,
      coords: [nodes.reduce((a, n) => a + n.coords[0], 0) / nodes.length, nodes.reduce((a, n) => a + n.coords[1], 0) / nodes.length],
    })
  }

  // Forks: hops meeting at the station are served by more than one distinct set of lines
  const forks = new Set()
  for (const [s, hops] of stationHops) {
    const sets = new Set([...hops].map(h => [...hopLines.get(h)].sort(lineOrder).join(',')))
    if (sets.size > 1) forks.add(s)
  }

  // Links: stations within the hub radius that share no line
  const cut = downStops.size > 0 || downHops.size > 0
  const blocked = new Set()
  for (const [x, y] of unlinked) {
    const sx = stationOf.get(x), sy = stationOf.get(y)
    if (sx !== undefined && sy !== undefined) blocked.add(sx < sy ? `${sx}|${sy}` : `${sy}|${sx}`)
  }
  const stations = [...info.keys()]
  const links = new Map()   // station -> Set(linked station)
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const a = stations[i], b = stations[j]
      if (distanceM(info.get(a).coords, info.get(b).coords) > radiusM) continue
      if (blocked.has(a < b ? `${a}|${b}` : `${b}|${a}`)) continue
      const la = cut ? stretchesOf.get(a) : stationLines.get(a), lb = cut ? stretchesOf.get(b) : stationLines.get(b)
      if ([...la].some(l => lb.has(l))) continue
      add(links, a, b)
      add(links, b, a)
    }
  }

  // One hub per group of linked stations (the parallel-lines case): a single circle centred
  // between them. A station joins a group only while every member stays within the hub radius
  // of the group's centre, so the circle really covers them all and chains never grow into blobs.
  const centre = ids => [
    ids.reduce((a, g) => a + info.get(g).coords[0], 0) / ids.length,
    ids.reduce((a, g) => a + info.get(g).coords[1], 0) / ids.length,
  ]
  const clusters = []
  const assigned = new Set()
  for (const seed of [...links.keys()].sort()) {
    if (assigned.has(seed)) continue
    const group = [seed]
    assigned.add(seed)
    const queue = [seed]
    while (queue.length) {
      const current = queue.shift()
      for (const neighbour of [...links.get(current)].sort()) {
        if (assigned.has(neighbour)) continue
        const trial = [...group, neighbour]
        const c = centre(trial)
        if (trial.every(g => distanceM(info.get(g).coords, c) <= radiusM)) {
          group.push(neighbour)
          assigned.add(neighbour)
          queue.push(neighbour)
        }
      }
    }
    clusters.push(group)
  }
  for (const s of [...forks].sort()) if (!assigned.has(s)) clusters.push([s])

  const hubs = clusters.map(group => {
    const lines = [...new Set(group.flatMap(g => [...stationLines.get(g)]))].sort(lineOrder)
    const main = [...group].sort((a, b) => stationLines.get(b).size - stationLines.get(a).size || (a < b ? -1 : 1))[0]
    return {
      id: [...group].sort()[0],
      name: info.get(main).name,
      coords: centre(group),
      radiusM,
      kind: group.some(g => forks.has(g)) ? 'fork' : 'link',
      nodeIds: group.flatMap(g => [...members.get(g)]),   // every platform node of the hub's stations
      lines,
      stops: group.map(g => ({ name: info.get(g).name, lines: [...stationLines.get(g)].sort(lineOrder) })),
    }
  })
  return hubs.sort((a, b) => (a.id < b.id ? -1 : 1))
}
