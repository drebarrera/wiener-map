// Node betweenness: b_i = sum over pairs h != j != i of sigma_hj(i) / sigma_hj,
// where sigma_hj is the number of shortest paths from h to j and sigma_hj(i) the number of
// those that run through i. Shortest means least total weight (here, minutes).
//
// Brandes' algorithm: one weighted search per source, then the shares are added back
// along the paths. The network is undirected, so a pair is counted once (h-j and j-h are
// the same pair), the usual convention. Pairs with no path between them add nothing.
//
// Link betweenness is the same count for a link: b_e = sum over pairs h, j of sigma_hj(e) / sigma_hj,
// the share of the shortest paths between h and j that run along link e. Parallel links between
// the same two nodes are separate links, each with its own share.
//
// nodes: ids; links: [a, b, weight] (anything after the weight is ignored).
// betweennessScores returns { nodes: { id: value }, links: [value per link, in the order given] };
// betweenness returns just the nodes.

const EPS = 1e-9

class MinHeap {
  constructor() { this.items = [] }
  get size() { return this.items.length }
  push(item) {
    const a = this.items
    a.push(item)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p][0] <= a[i][0]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop() {
    const a = this.items, top = a[0], last = a.pop()
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < a.length && a[l][0] < a[m][0]) m = l
        if (r < a.length && a[r][0] < a[m][0]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

export function betweennessScores(nodes, links) {
  const index = new Map(nodes.map((id, i) => [id, i]))
  const n = nodes.length
  const adj = Array.from({ length: n }, () => [])
  links.forEach(([a, b, w], e) => {
    const i = index.get(a), j = index.get(b)
    if (i === undefined || j === undefined || i === j) return
    adj[i].push([j, w, e]); adj[j].push([i, w, e])
  })

  const score = new Float64Array(n)
  const linkScore = new Float64Array(links.length)
  for (let s = 0; s < n; s++) {
    const dist = new Float64Array(n).fill(Infinity)
    const sigma = new Float64Array(n)      // number of shortest paths from s
    const before = Array.from({ length: n }, () => [])   // [predecessor, link] on shortest paths
    const order = []                       // nodes in the order they were settled
    const done = new Uint8Array(n)
    dist[s] = 0; sigma[s] = 1
    const heap = new MinHeap()
    heap.push([0, s])
    while (heap.size) {
      const [d, v] = heap.pop()
      if (done[v]) continue
      done[v] = 1
      order.push(v)
      for (const [u, w, e] of adj[v]) {
        const next = d + w
        if (next < dist[u] - EPS) {
          dist[u] = next; sigma[u] = sigma[v]; before[u] = [[v, e]]
          heap.push([next, u])
        } else if (Math.abs(next - dist[u]) <= EPS && !done[u]) {
          sigma[u] += sigma[v]; before[u].push([v, e])
        }
      }
    }
    const delta = new Float64Array(n)
    for (let k = order.length - 1; k >= 0; k--) {
      const w = order[k]
      for (const [v, e] of before[w]) {
        const share = sigma[v] / sigma[w] * (1 + delta[w])
        delta[v] += share
        linkScore[e] += share
      }
      if (w !== s) score[w] += delta[w]
    }
  }
  // each pair was reached from both ends
  return { nodes: Object.fromEntries(nodes.map((id, i) => [id, score[i] / 2])), links: Array.from(linkScore, v => v / 2) }
}

export const betweenness = (nodes, links) => betweennessScores(nodes, links).nodes
