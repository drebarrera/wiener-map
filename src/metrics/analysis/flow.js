// Direction of a transmission across the network: which way it spreads from the origin.
//
// Each station gets the least time to reach it from the origin (its closest station, plus the
// walk to it), over the links that are in service. A link then points from the station reached
// first to the one reached later. A station's in-degree is the number of links that bring the
// transmission to it, its out-degree the number that carry it on. A link between two stations
// reached at the same time, or neither of them reached, points nowhere and counts for neither.
//
// nodes: ids; links: [a, b, minutes]; sources: [{ id, minutes }] (the station an origin starts from).
// Returns { dist: { id: minutes | Infinity }, inDegree: { id }, outDegree: { id } }.

const EPS = 1e-9

export function flowDegrees(nodes, links, sources) {
  const index = new Map(nodes.map((id, i) => [id, i]))
  const n = nodes.length
  const adj = Array.from({ length: n }, () => [])
  for (const [a, b, w] of links) {
    const i = index.get(a), j = index.get(b)
    if (i === undefined || j === undefined || i === j) continue
    adj[i].push([j, w]); adj[j].push([i, w])
  }

  const dist = new Float64Array(n).fill(Infinity)
  const done = new Uint8Array(n)
  for (const { id, minutes } of sources) {
    const i = index.get(id)
    if (i !== undefined && minutes < dist[i]) dist[i] = minutes
  }
  for (;;) {            // plain Dijkstra: the network has a few hundred stations
    let v = -1
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (v < 0 || dist[i] < dist[v])) v = i
    if (v < 0) break
    done[v] = 1
    for (const [u, w] of adj[v]) if (dist[v] + w < dist[u]) dist[u] = dist[v] + w
  }

  const inDegree = Object.fromEntries(nodes.map(id => [id, 0]))
  const outDegree = Object.fromEntries(nodes.map(id => [id, 0]))
  for (const [a, b] of links) {
    const i = index.get(a), j = index.get(b)
    if (i === undefined || j === undefined || i === j) continue
    if (Math.abs(dist[i] - dist[j]) <= EPS || (dist[i] === Infinity && dist[j] === Infinity)) continue
    const [from, to] = dist[i] < dist[j] ? [a, b] : [b, a]
    outDegree[from]++; inDegree[to]++
  }
  return { dist: Object.fromEntries(nodes.map((id, i) => [id, dist[i]])), inDegree, outDegree }
}
