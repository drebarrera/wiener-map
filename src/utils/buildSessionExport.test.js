import { describe, it, expect } from 'vitest'
import { buildSessionExport } from './buildSessionExport.js'

const pins = [
  { id: 1, coords: [16.3, 48.2], colorId: 'red', name: 'A', metadata: { kind: 'x', shop: 'y' }, osmType: 'node', osmId: 5 },
  { id: 2, coords: [16.4, 48.2], colorId: 'blue', name: 'B' },
]
const base = { savedPins: pins, sentiment: {}, isPinVisible: () => true, metaKeys: [] }

describe('buildSessionExport metadata', () => {
  it('keeps all metadata by default and a chosen subset', () => {
    expect(buildSessionExport(base).savedPins[0].metadata).toEqual({ kind: 'x', shop: 'y' })
    expect(buildSessionExport({ ...base, metaKeys: ['kind'] }).savedPins[0].metadata).toEqual({ kind: 'x' })
  })
  it('writes no metadata, and no OSM ids, with noMetadata', () => {
    const [first, second] = buildSessionExport({ ...base, metaKeys: ['kind'], noMetadata: true }).savedPins
    for (const pin of [first, second]) {
      expect(pin).not.toHaveProperty('metadata')
      expect(pin).not.toHaveProperty('osmType')
      expect(pin).not.toHaveProperty('osmId')
    }
  })
})
