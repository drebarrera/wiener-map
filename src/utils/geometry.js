// Drawing and simplifying shapes for the map.

import { circle } from '@turf/turf'

const CIRCLE_STEPS = 32   // smoothness of drawn circles; counts use true distances

export const circleAt = (coords, radiusM, properties) => ({
  ...circle(coords, radiusM / 1000, { steps: CIRCLE_STEPS, units: 'kilometers' }),
  properties,
})

// Squared distance from point `pt` to the segment a-b (flat lng/lat plane)
function segmentDistSq(pt, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy
  if (!len) return (pt[0] - a[0]) ** 2 + (pt[1] - a[1]) ** 2
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / len))
  return (pt[0] - a[0] - t * dx) ** 2 + (pt[1] - a[1] - t * dy) ** 2
}

// Ramer-Douglas-Peucker: drop points that lie within `tolerance` of the line
export function simplifyLine(points, tolerance) {
  if (points.length < 3) return points
  let farthest = 0, index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = segmentDistSq(points[i], points[0], points.at(-1))
    if (d > farthest) { farthest = d; index = i }
  }
  if (farthest > tolerance * tolerance) {
    return [...simplifyLine(points.slice(0, index + 1), tolerance).slice(0, -1),
            ...simplifyLine(points.slice(index), tolerance)]
  }
  return [points[0], points.at(-1)]
}

// An Overpass `poly:` string ("lat lng lat lng ...") for a district's largest
// outer ring, simplified so the query stays short.
export function districtPolyString(feature, tolerance = 0.002) {
  if (!feature) return null
  const rings = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates[0]]
    : feature.geometry.coordinates.map(polygon => polygon[0])
  const ring = rings.reduce((a, b) => b.length > a.length ? b : a, rings[0])
  return simplifyLine(ring, tolerance).map(([lng, lat]) => `${lat} ${lng}`).join(' ')
}
