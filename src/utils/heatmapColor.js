// The heatmap color ramp: white, then yellow, orange and red as the value rises.

const lerp = (from, to, t) => `rgb(${from.map((a, i) => Math.round(a + t * (to[i] - a))).join(',')})`

// Where a count sits between 0 and the busiest one (max below 1 counts as 1)
export const heatNorm = (count, max) => count / Math.max(1, max)

// norm is 0..1
export function heatmapColor(norm) {
  if (norm <= 0) return '#ffffff'
  if (norm <= 0.33) return lerp([255, 255, 255], [255, 255, 138], norm / 0.33)
  if (norm <= 0.66) return lerp([254, 240, 138], [249, 115, 22], (norm - 0.33) / 0.33)
  return lerp([249, 115, 22], [185, 28, 28], (norm - 0.66) / 0.34)
}
