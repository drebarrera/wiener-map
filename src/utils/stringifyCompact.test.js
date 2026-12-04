import { describe, it, expect } from 'vitest'
import { stringifyCompact } from './stringifyCompact.js'

describe('stringifyCompact', () => {
  it('puts lists of plain values on one line', () => {
    expect(stringifyCompact({ a: [1, 2, 3], b: ['x', null, true], c: [] }))
      .toBe('{\n  "a": [1, 2, 3],\n  "b": ["x", null, true],\n  "c": []\n}')
  })
  it('keeps lists of objects or lists vertical, and nests their plain lists inline', () => {
    expect(stringifyCompact({ p: [{ id: 1, xy: [1, 2] }] }))
      .toBe('{\n  "p": [\n    {\n      "id": 1,\n      "xy": [1, 2]\n    }\n  ]\n}')
  })
  it('gives valid JSON that parses back to the same data', () => {
    const data = { a: [1, [2, 3], { b: 'q"' }], c: { d: [] }, e: null, f: undefined }
    expect(JSON.parse(stringifyCompact(data))).toEqual(JSON.parse(JSON.stringify(data)))
  })
})
