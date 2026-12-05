// The network as a graph, for the Export Summary's network model.
//
// Nodes are stations, each with a numerical id: a set of stop nodes with the same name,
// standing together (the platforms of one stop, as in hubs.js), whatever lines they serve.
//
// Edges are [idA, idB, minutes, method]:
//   - method 1, by transit: two stations that follow each other on a line, in either direction,
//     once each, weighted with the ride time (the fastest where several lines connect them);
//   - method 0, on foot: two stations in the same hub, whether or not they share a line
//     (a tram stop and the U-Bahn station next to it), weighted with the walking time
//     between them.
// Together they keep the whole network, including where it changes lines.
//
// Pure functions only: no React, no map.

import { groupStations } from './hubs.js'
import { distanceM } from './geo.js'
import { rideMinutes, walkMinutes } from './units.js'

const round2 = x => Math.round(x * 100) / 100

// Returns { stops: { id: [{ id: stopNodeId, name }] }, edges: [[idA, idB, minutes, method]] }
// hubs: output of computeHubs for the same disabledLines. Lines switched off are left out.
export function buildNetworkModel({ lineData, stopData, hubs = [], disabledLines = new Set() }) {
  const active = Object.entries(lineData || {}).filter(([ref]) => !disabledLines.has(ref))
  const nodes = new Set()
  for (const [, line] of active) {
    for (const entries of Object.values(line.directions || {})) {
      for (const { id } of entries) if (stopData[id]) nodes.add(id)
    }
  }

  const stationOf = groupStations(stopData, [...nodes])
  const stations = new Map()   // station -> { name, nodes: [stop node ids] }
  for (const id of nodes) {
    const s = stationOf.get(id)
    if (!stations.has(s)) stations.set(s, { key: s, name: stopData[id].name, nodes: [] })
    stations.get(s).nodes.push(id)
  }

  // Numerical ids in a fixed order: by name, then by key
  const ordered = [...stations.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.key < b.key ? -1 : 1))
  const numberOf = new Map(ordered.map((st, i) => [st.key, i + 1]))
  const stops = {}
  for (const st of ordered) {
    stops[numberOf.get(st.key)] = st.nodes.sort().map(id => ({ id, name: stopData[id].name }))
  }

  const pair = (a, b) => a < b ? [a, b] : [b, a]

  // By transit: the fastest ride between stations that follow each other on a line
  const transit = new Map()   // "a-b" -> [a, b, minutes, 1]
  for (const [, line] of active) {
    for (const entries of Object.values(line.directions || {})) {
      const seq = entries.filter(e => nodes.has(e.id))
      for (let i = 1; i < seq.length; i++) {
        const from = stationOf.get(seq[i - 1].id), to = stationOf.get(seq[i].id)
        if (from === to) continue
        const [a, b] = pair(numberOf.get(from), numberOf.get(to))
        const minutes = round2(rideMinutes(Math.max(0, seq[i].cum_km - seq[i - 1].cum_km), line.speed_kmh))
        const key = `${a}-${b}`
        if (!transit.has(key) || minutes < transit.get(key)[2]) transit.set(key, [a, b, minutes, 1])
      }
    }
  }

  // On foot: every two stations of a hub, from the middle of one to the middle of the other
  const middle = st => [
    st.nodes.reduce((sum, id) => sum + stopData[id].coords[0], 0) / st.nodes.length,
    st.nodes.reduce((sum, id) => sum + stopData[id].coords[1], 0) / st.nodes.length,
  ]
  const walking = new Map()
  for (const hub of hubs) {
    const members = [...new Set(hub.nodeIds.filter(id => nodes.has(id)).map(id => stationOf.get(id)))]
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const [a, b] = pair(numberOf.get(members[i]), numberOf.get(members[j]))
        const key = `${a}-${b}`
        if (walking.has(key)) continue
        const minutes = round2(walkMinutes(distanceM(middle(stations.get(members[i])), middle(stations.get(members[j])))))
        walking.set(key, [a, b, minutes, 0])
      }
    }
  }

  const edges = [...transit.values(), ...walking.values()]
    .sort((p, q) => p[0] - q[0] || p[1] - q[1] || q[3] - p[3])
  return { stops, edges }
}
