import { describe, it, expect } from 'vitest'
import { leadingValues, mapColor } from './leading.js'

const at = x => [16.3 + x / 74.4, 48.2]
const stopData = { a: { coords: at(0) }, b: { coords: at(5) } }
const places = [
  { coords: at(0.05), colorId: 'red', fields: { kind: 'cafe' } },
  { coords: at(0.06), colorId: 'blue', fields: { kind: 'bar' } },
  { coords: at(0.07), colorId: 'blue', fields: { kind: 'bar' } },
  { coords: at(5.02), colorId: 'red', fields: { kind: 'cafe' } },
]
const result = { visibleSaved: [0, 1, 2, 3], transportation: { stopRadius: { a: 300, b: 300 } } }

describe('leading values', () => {
  it('finds the value with the most pins at each stop', () => {
    const lead = leadingValues(result, 'transportation', places, stopData, 'kind')
    expect(lead.a.label).toBe('bar')
    expect(lead.b.label).toBe('cafe')
    expect(lead.a.total).toBe(3)
  })
  it('works on pin colour', () => {
    const lead = leadingValues(result, 'transportation', places, stopData, null)
    expect(lead.a.label).toBe('Blue')
    expect(lead.b.label).toBe('Red')
  })
  it('leaves out stops with no pins in range', () => {
    const lead = leadingValues({ ...result, visibleSaved: [3] }, 'transportation', places, stopData, 'kind')
    expect(Object.keys(lead)).toEqual(['b'])
  })
  it('hands the map hex colours, since it cannot read the charts\' space-separated hsl()', () => {
    expect(mapColor('hsl(0 100% 50%)')).toBe('#ff0000')
    expect(mapColor('hsl(120 100% 25%)')).toBe('#008000')
    expect(mapColor('#abcdef')).toBe('#abcdef')
    const lead = leadingValues(result, 'transportation', places, stopData, 'kind', new Map([['bar', 'hsl(240 100% 50%)']]))
    expect(lead.a.color).toBe('#0000ff')
  })
})
