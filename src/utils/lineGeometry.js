// Line shapes for the map.
//
// The route export holds one relation per direction. The two directions mostly run
// on the same track, but not always (a turning loop at a terminus, a one-way detour),
// so drawing only the first direction hides stretches the other one uses.
// mergeLineDirections returns one feature per line: the first direction as it is, plus
// the parts of the other directions' tracks that the drawn shape does not already cover.

const COVERED_M = 30         // a track point this close to the drawn shape counts as drawn (opposite rails run a few metres apart)
const CELL = 0.002           // grid cell in degrees (about 150 m) for finding nearby segments
const KX = 74200, KY = 111320 // metres per degree at Vienna's latitude

const partsOf = geometry =>
  geometry.type === 'MultiLineString' ? geometry.coordinates
    : geometry.type === 'LineString' ? [geometry.coordinates] : []

const longest = parts => parts.reduce((best, p) => (p.length > best.length ? p : best), [])

function distToSegmentM(p, a, b) {
  const ax = (a[0] - p[0]) * KX, ay = (a[1] - p[1]) * KY
  const dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
  return Math.hypot(ax + t * dx, ay + t * dy)
}

// Grid of segments, so a point only looks at segments in its own and neighbouring cells
function segmentIndex() {
  const cells = new Map()
  const key = (cx, cy) => `${cx}|${cy}`
  return {
    add(polyline) {
      for (let i = 1; i < polyline.length; i++) {
        const a = polyline[i - 1], b = polyline[i]
        const x0 = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL)
        const y0 = Math.floor(Math.min(a[1], b[1]) / CELL), y1 = Math.floor(Math.max(a[1], b[1]) / CELL)
        for (let x = x0; x <= x1; x++) {
          for (let y = y0; y <= y1; y++) {
            const k = key(x, y)
            if (!cells.has(k)) cells.set(k, [])
            cells.get(k).push([a, b])
          }
        }
      }
    },
    covers(p) {
      const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL)
      for (let x = cx - 1; x <= cx + 1; x++) {
        for (let y = cy - 1; y <= cy + 1; y++) {
          for (const [a, b] of cells.get(key(x, y)) || []) if (distToSegmentM(p, a, b) <= COVERED_M) return true
        }
      }
      return false
    },
  }
}

// Runs of a track that the index does not cover, each joined to the covered point next to it
function uncoveredRuns(track, index) {
  const runs = []
  let run = null
  track.forEach((p, i) => {
    if (index.covers(p)) {
      if (run) { run.push(p); runs.push(run); run = null }
    } else {
      if (!run) run = i > 0 ? [track[i - 1]] : []
      run.push(p)
    }
  })
  if (run) runs.push(run)
  return runs.filter(r => r.length >= 2)
}

export function mergeLineDirections(features) {
  const byRef = new Map()
  for (const f of features) {
    const ref = f.properties?.ref
    if (!ref) continue
    if (!byRef.has(ref)) byRef.set(ref, [])
    byRef.get(ref).push(f)
  }
  return [...byRef.values()].map(([base, ...others]) => {
    if (!others.length) return base
    const index = segmentIndex()
    const baseParts = partsOf(base.geometry)
    index.add(longest(baseParts))
    const extras = []
    for (const other of others) {
      for (const run of uncoveredRuns(longest(partsOf(other.geometry)), index)) {
        extras.push(run)
        index.add(run)
      }
    }
    return extras.length
      ? { ...base, geometry: { type: 'MultiLineString', coordinates: [...baseParts, ...extras] } }
      : base
  })
}
