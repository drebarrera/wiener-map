// The network as a graph, for the Export Summary's network model.
//
// Nodes are stations, each with a numerical id: a set of stop nodes with the same name,
// standing together (the platforms of one stop, as in hubs.js), whatever lines they serve.
//
// Links are [idA, idB, minutes, method]:
//   - method 1, by transit: two stations that follow each other on a line, in either direction,
//     once each, weighted with the ride time (the fastest where several lines connect them);
//   - method 0, on foot: two stations in the same hub, whether or not they share a line
//     (a tram stop and the U-Bahn station next to it), weighted with the walking time
//     between them. A pair with a ride gets no walking link as well: one link per pair of
//     stations, the ride first, the walk where there is no ride.
// Together they keep the whole network, including where it changes lines.
//
// Every station of every line is a node, whether the line is switched off or not, so ids do not
// move when a line is toggled. Switching a line off removes its links only: a station that no
// other line connects is left as a node with no links. Walking links come from the `hubs` passed in
// (pass none for a network without them).
//
// Pure functions only: no React, no map.

import { groupStations } from './hubs.js'
import { distanceM } from '../analysis/geo.js'
import { rideMinutes, walkMinutes } from '../analysis/units.js'

const round2 = x => Math.round(x * 100) / 100

// Returns { stops: { id: [{ id: stopNodeId, name }] }, links: [[idA, idB, minutes, method]] }
// hubs: output of computeHubs for the same disabledLines; they give the walking links.
// Lines switched off give no links, but their stations stay. So do stations that are down
// (downStops: stop ids): they keep their place as nodes, no link touches them, and a line is cut
// there, so nothing connects the stations on either side through them. Links that are down
// (downHops: see outages.js) lose their transit link the same way, and downWalks ("a-b" station
// pairs) lose their walking link.
export function buildNetworkModel({ lineData, stopData, hubs = [], disabledLines = new Set(), downStops = new Set(), downHops = new Set(), downWalks = new Set() }) {
  const active = Object.entries(lineData || {}).filter(([ref]) => !disabledLines.has(ref))
  const nodes = new Set()
  for (const line of Object.values(lineData || {})) {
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
      let before = null   // the previous stop of this stretch, none after a cut
      for (const e of entries) {
        if (!nodes.has(e.id)) continue
        if (downStops.has(e.id)) { before = null; continue }
        if (before) {
          const from = stationOf.get(before.id), to = stationOf.get(e.id)
          if (from !== to && !downHops.has(`${before.id}>${e.id}`)) {
            const [a, b] = pair(numberOf.get(from), numberOf.get(to))
            const minutes = round2(rideMinutes(Math.max(0, e.cum_km - before.cum_km), line.speed_kmh))
            const key = `${a}-${b}`
            if (!transit.has(key) || minutes < transit.get(key)[2]) transit.set(key, [a, b, minutes, 1])
          }
        }
        before = e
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
    const members = [...new Set(hub.nodeIds.filter(id => nodes.has(id) && !downStops.has(id)).map(id => stationOf.get(id)))]
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const [a, b] = pair(numberOf.get(members[i]), numberOf.get(members[j]))
        const key = `${a}-${b}`
        if (walking.has(key) || downWalks.has(key) || transit.has(key)) continue   // one link per pair: transit first
        const minutes = round2(walkMinutes(distanceM(middle(stations.get(members[i])), middle(stations.get(members[j])))))
        walking.set(key, [a, b, minutes, 0])
      }
    }
  }

  const links = [...transit.values(), ...walking.values()]
    .sort((p, q) => p[0] - q[0] || p[1] - q[1] || q[3] - p[3])
  return { stops, links }
}

// Where each station is drawn: the middle of its stop nodes. { stationId: [lng, lat] }
export function stationPositions(stops, stopData) {
  return Object.fromEntries(Object.entries(stops).map(([id, list]) => [id, [
    list.reduce((sum, s) => sum + stopData[s.id].coords[0], 0) / list.length,
    list.reduce((sum, s) => sum + stopData[s.id].coords[1], 0) / list.length,
  ]]))
}
