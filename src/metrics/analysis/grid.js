// MAP-mode heatmap cells. The engine counts with this and the map draws with it.

// The grid origin: the south-west corner of a box around Vienna. It only anchors
// the cells; pins outside Vienna are still counted. refLat is the latitude used
// to convert a cell width in metres to degrees of longitude.
const ORIGIN = { lng: 16.17, lat: 48.10, refLat: 48.22 }

// tx / ty: grid offset as a 0-1 fraction of a cell
export function createGrid({ cellM, tx, ty }) {
  const dLat = cellM / 1000 / 111.32
  const dLng = dLat / Math.cos(ORIGIN.refLat * Math.PI / 180)
  const lng0 = ORIGIN.lng + tx * dLng
  const lat0 = ORIGIN.lat + ty * dLat
  return {
    cellOf: ([lng, lat]) => [Math.floor((lng - lng0) / dLng), Math.floor((lat - lat0) / dLat)],
    ring(col, row) {
      const west = lng0 + col * dLng, south = lat0 + row * dLat
      const east = west + dLng, north = south + dLat
      return [[west, south], [east, south], [east, north], [west, north], [west, south]]
    },
  }
}
