import { booleanPointInPolygon, bbox, point } from '@turf/turf'

const EARTH_RADIUS_M = 6371008.8   // same radius as turf, so drawn circles match counts
const RAD = Math.PI / 180

// The one distance rule: every "within range" figure uses this function.
export function distanceM(a, b) {
  const sinLat = Math.sin((b[1] - a[1]) * RAD / 2)
  const sinLng = Math.sin((b[0] - a[0]) * RAD / 2)
  const h = sinLat * sinLat + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * sinLng * sinLng
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

// Returns coords => district number (string), or null outside every district.
export function createDistrictLookup(features) {
  const districts = (features || []).map(feature => ({ feature, box: bbox(feature) }))
  return coords => {
    const [lng, lat] = coords
    const pt = point(coords)
    const hit = districts.find(({ feature, box }) =>
      lng >= box[0] && lng <= box[2] && lat >= box[1] && lat <= box[3] &&
      booleanPointInPolygon(pt, feature))
    return hit?.feature.properties.districtNum || null
  }
}
