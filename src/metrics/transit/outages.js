// Stations that are out of service, for the network view's robustness tests.
//
// A stop that is down is taken out of the network: no one boards, alights or changes there,
// and a line is cut where it stood, so a ride cannot pass through. Each line direction is split
// at the stops that are down into pieces that run on their own; the stops after a cut belong to
// the piece named `<direction>#<n>`, and their routes are renamed to match. Everything else
// (routes, hubs, reach) then works on the result as it is, with nothing special for outages.
//
// Pure functions only: no React, no map.

// A link that is down is a cut between two stations: every hop of every line from one to the
// other (either way) is named in `downHops` as "fromStopId>toStopId", and the line is split there.
// links: Set of "a-b-1" keys (station ids, a < b); stops: { stationId: [{ id }] } as the network
// model gives them. Returns the Set of hop keys.
export function hopsOf(lineData, stops, links) {
  const hops = new Set()
  if (!links || links.size === 0) return hops
  const stationOf = new Map()
  for (const [sid, list] of Object.entries(stops || {})) for (const { id } of list) stationOf.set(id, Number(sid))
  for (const line of Object.values(lineData || {})) {
    for (const entries of Object.values(line.directions || {})) {
      for (let i = 1; i < entries.length; i++) {
        const sa = stationOf.get(entries[i - 1].id), sb = stationOf.get(entries[i].id)
        if (sa === undefined || sb === undefined || sa === sb) continue
        if (links.has(`${Math.min(sa, sb)}-${Math.max(sa, sb)}-1`)) hops.add(`${entries[i - 1].id}>${entries[i].id}`)
      }
    }
  }
  return hops
}

// rawData: { stopData, lineData }; down: Set of stop ids; downHops: Set of hop keys (see hopsOf).
// Returns { stopData, lineData }; the same objects when nothing is down.
export function cutLines({ stopData, lineData }, down, downHops = new Set()) {
  if ((!down || down.size === 0) && downHops.size === 0) return { stopData, lineData }
  down = down || new Set()

  const newName = new Map()   // "line|direction|stopId" -> the direction it now belongs to
  const lines = {}
  for (const [ref, line] of Object.entries(lineData || {})) {
    const directions = {}
    for (const [direction, entries] of Object.entries(line.directions || {})) {
      const pieces = [[]]
      let before = null
      for (const entry of entries) {
        if (down.has(entry.id)) { pieces.push([]); before = null; continue }
        if (before && downHops.has(`${before}>${entry.id}`)) pieces.push([])
        pieces[pieces.length - 1].push(entry)
        before = entry.id
      }
      pieces.filter(piece => piece.length > 0).forEach((piece, n) => {
        const name = n === 0 ? direction : `${direction}#${n}`
        directions[name] = piece
        for (const entry of piece) newName.set(`${ref}|${direction}|${entry.id}`, name)
      })
    }
    lines[ref] = { ...line, directions }
  }

  const stops = {}
  for (const [id, stop] of Object.entries(stopData || {})) {
    if (down.has(id)) continue
    stops[id] = stop.routes
      ? { ...stop, routes: stop.routes.map(r => ({ ...r, direction: newName.get(`${r.line}|${r.direction}|${id}`) ?? r.direction })) }
      : stop
  }
  return { stopData: stops, lineData: lines }
}
