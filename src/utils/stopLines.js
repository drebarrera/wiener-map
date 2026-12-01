// Which lines serve each stop node. Used to hide stops and their walking circles
// when every line serving them is toggled off.
//
// Most stops list their lines in stop_data.json. A few have none there, so their
// lines are taken from the line geometry that runs through the stop.

const ON_LINE_M = 2   // a stop this close to a line's track belongs to that line

// Distance in metres from point p to segment a-b (flat approximation for Vienna)
function distToSegmentM(p, a, b) {
  const kx = 74200, ky = 111320
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky
  const dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
  return Math.hypot(ax + t * dx, ay + t * dy)
}

function linesThrough(point, linesGeo) {
  const refs = new Set()
  for (const { geometry, properties } of linesGeo.features) {
    const ref = properties?.ref
    if (!ref || refs.has(ref)) continue
    const parts = geometry.type === 'MultiLineString' ? geometry.coordinates
      : geometry.type === 'LineString' ? [geometry.coordinates] : []
    const onTrack = parts.some(part =>
      part.some((b, i) => i > 0 && distToSegmentM(point, part[i - 1], b) <= ON_LINE_M))
    if (onTrack) refs.add(ref)
  }
  return [...refs]
}

// Returns { [stopId]: [line refs] } for every stop drawn on the map
export function getStopLines(stopData, stopsGeo, linesGeo) {
  const stopLines = {}
  for (const feature of stopsGeo.features) {
    const id = feature.properties['@id']
    const listed = [...new Set((stopData[id]?.routes || []).map(r => r.line))]
    stopLines[id] = listed.length ? listed : linesThrough(feature.geometry.coordinates, linesGeo)
  }
  return stopLines
}
