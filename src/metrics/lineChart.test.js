import { describe, it, expect } from 'vitest'
import { lineChartData } from './lineChart.js'
import { buildPlaces } from './places.js'

const at = metres => [16.37, 48.2 + metres / 111195]
// B has two platforms, one per direction, 20 m apart
const stopData = { a: { name: 'A', coords: at(0) }, b: { name: 'B', coords: at(1000) }, b2: { name: 'B', coords: at(1020) }, c: { name: 'C', coords: at(2000) } }
const lineData = { U9: { directions: { Far: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], Near: [{ id: 'c' }, { id: 'b2' }, { id: 'a' }] } } }
const pins = [
  { id: 1, coords: at(10), colorId: 'red', metadata: { kind: 'x' } },
  { id: 2, coords: at(20), colorId: 'blue' },
  { id: 3, coords: at(990), colorId: 'red', metadata: { kind: 'Z' } },
]
const places = buildPlaces(pins, [])
const base = { ref: 'U9', lineData, stopData, places, visibleSaved: [0, 1, 2], lineRadius: { U9: { a: 100, b: 100, b2: 100 } } }

describe('lineChartData', () => {
  it('lists stations in running order, once each, with the pins counted at each', () => {
    const data = lineChartData({ ...base, metric: null })
    expect(data.unit).toBe('Station')
    expect(data.bars.map(s => s.name)).toEqual(['A', 'B', 'C'])
    expect(data.bars.map(s => s.total)).toEqual([2, 1, 0])
    expect(data.bars.map(s => s.measured)).toEqual([true, true, false])
    expect(data.values).toEqual(['Blue', 'Red'])
    expect(data.bars[0].counts).toEqual({ Red: 1, Blue: 1 })
  })

  it('splits by a metadata key, alphabetically with No Value last', () => {
    const data = lineChartData({ ...base, metric: 'kind' })
    expect(data.values).toEqual(['x', 'Z', 'No Value'])
    for (const s of data.bars) expect(Object.values(s.counts).reduce((n, v) => n + v, 0)).toBe(s.total)
  })

  it('counts nothing at stops that are out of range for the line', () => {
    const data = lineChartData({ ...base, lineRadius: {}, metric: null })
    expect(data.bars.every(s => s.total === 0)).toBe(true)
  })
})

describe('chart colors', () => {
  it('a value keeps its color on every line, whatever the line shows', () => {
    const first = lineChartData({ ...base, metric: 'kind' })
    const second = lineChartData({ ...base, visibleSaved: [2], metric: 'kind' })
    expect(second.values).toEqual(['Z'])
    expect(second.colors.get('Z')).toBe(first.colors.get('Z'))
    expect([...first.colors.keys()]).toEqual(['x', 'Z', 'No Value'])
    expect(new Set(first.colors.values()).size).toBe(3)
  })
})

describe('district and line charts', () => {
  it('has a bar per district in order, adding up to the visible pins', async () => {
    const { districtChartData, linesChartData } = await import('./lineChart.js')
    const data = districtChartData({ districtPins: { 1: [0, 1], 10: [2] }, places, metric: null })
    expect(data.bars).toHaveLength(23)
    expect(data.bars.slice(0, 2).map(b => b.name)).toEqual(['1 Innere Stadt', '2 Leopoldstadt'])
    expect(data.bars.reduce((n, b) => n + b.total, 0)).toBe(3)
    expect(data.bars[9].counts).toEqual({ Red: 1 })
    const hidden = districtChartData({ districtPins: {}, hiddenDistricts: new Set(['3']), places, metric: null })
    expect(hidden.bars.filter(b => !b.measured).map(b => b.id)).toEqual(['3'])
    const lines = linesChartData({ lineData: { 2: {}, U2: {}, U1: {}, D: {} }, linePins: { U1: [0, 1], 2: [2] },
      disabledLines: new Set(['U2']), places, metric: 'kind' })
    expect(lines.bars.map(b => b.name)).toEqual(['U1', 'U2', '2', 'D'])
    expect(lines.bars.map(b => b.total)).toEqual([2, 0, 1, 0])
    expect(lines.bars.map(b => b.measured)).toEqual([true, false, true, true])
    expect(lines.unit).toBe('Line')
  })
})

describe('max pins charts', () => {
  it('one bar per stop in range or occupied cell, with its pin count', async () => {
    const { stopTotalsChartData, cellTotalsChartData } = await import('./lineChart.js')
    const stops = stopTotalsChartData({ a: 4, b: 0, c: 2 })
    expect(stops.bars.map(b => b.total)).toEqual([4, 0, 2])
    expect(stops.unit).toBe('Stop')
    const cells = cellTotalsChartData([[0, 0, 3], [1, 2, 5]])
    expect(cells.bars.map(b => b.total)).toEqual([3, 5])
    expect(cells.unit).toBe('Cell')
  })
})

describe('breakdown row colors', () => {
  it('rows take the same colors as the charts, with No Value included', async () => {
    const { breakdownRows } = await import('./breakdown.js')
    const { valueColors } = await import('./chartData.js')
    const colors = valueColors(places, 'kind')
    const rows = breakdownRows(places, [0, 1, 2], 'kind', colors)
    for (const row of rows) expect(row.color).toBe(colors.get(row.label))
    expect(new Set(rows.map(r => r.color)).size).toBe(rows.length)
    // without a color map the rows stay grey, and pin colors are unchanged
    expect(breakdownRows(places, [0], 'kind')[0].color).toBe('#94a3b8')
    expect(breakdownRows(places, [0, 1], null, colors).map(r => r.label)).toEqual(['Red', 'Blue'])
  })
})
