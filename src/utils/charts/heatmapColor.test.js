import { describe, it, expect } from 'vitest'
import { heatmapColor, heatNorm } from './heatmapColor.js'

// The ramp as it was written inline in App.jsx, kept here as the reference
function reference(norm) {
  if (norm <= 0) return '#ffffff'
  if (norm <= 0.33) {
    const t = norm / 0.33
    return `rgb(${Math.round(255)},${Math.round(255)},${Math.round(255 - t * (255 - 138))})`
  }
  if (norm <= 0.66) {
    const t = (norm - 0.33) / 0.33
    return `rgb(${Math.round(254 + t * (249 - 254))},${Math.round(240 - t * (240 - 115))},${Math.round(138 - t * (138 - 22))})`
  }
  const t = (norm - 0.66) / 0.34
  return `rgb(${Math.round(249 - t * (249 - 185))},${Math.round(115 - t * (115 - 28))},${Math.round(22 - t * (22 - 28))})`
}

describe('heatmapColor', () => {
  it('is white at zero and dark red at the top', () => {
    expect(heatmapColor(0)).toBe('#ffffff')
    expect(heatmapColor(1)).toBe('rgb(185,28,28)')
  })
  it('matches the original ramp across the whole range', () => {
    for (let i = 0; i <= 1000; i++) expect(heatmapColor(i / 1000)).toBe(reference(i / 1000))
  })
})

describe('heatNorm', () => {
  it('scales a count by the maximum, treating a maximum below 1 as 1', () => {
    expect(heatNorm(2, 4)).toBe(0.5)
    expect(heatNorm(0, 0)).toBe(0)
    expect(heatNorm(1, 0)).toBe(1)
  })
})
