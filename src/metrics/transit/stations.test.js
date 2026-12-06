import { describe, it, expect } from 'vitest'
import { stationsOfLine, stationPins } from './stations.js'
import { buildPlaces } from '../analysis/places.js'

const at = metres => [16.37, 48.2 + metres / 111195]
const stop = (name, metres) => ({ name, coords: at(metres) })
const names = list => list.map(s => s.name)

describe('stationsOfLine', () => {
  it('puts a station seen in only one direction in its running place, not at the end', () => {
    const stopData = {
      a1: stop('A', 0), b1: stop('B', 1000), c1: stop('C', 2000), d1: stop('D', 3000),
      d2: stop('D', 3010), x2: stop('X', 1500), c2: stop('C', 2010), b2: stop('B', 1010), a2: stop('A', 10),
    }
    const lineData = { L: { directions: {
      Far: [{ id: 'a1' }, { id: 'b1' }, { id: 'c1' }, { id: 'd1' }],
      Near: [{ id: 'd2' }, { id: 'c2' }, { id: 'x2' }, { id: 'b2' }, { id: 'a2' }],
    } } }
    const list = stationsOfLine('L', lineData, stopData)
    expect(names(list)).toEqual(['A', 'B', 'X', 'C', 'D'])
    expect(list.find(s => s.name === 'B').platforms).toHaveLength(2)
  })

  it('adds stops that only the track-proximity fallback assigns to the line', () => {
    const stopData = {
      a: stop('A', 0), b: stop('B', 1000), c: stop('C', 2000),
      bFallback: stop('B', 1030),      // same name: joins station B
      mid: stop('Mid', 1480),          // no direction entry: goes between B and C
    }
    const lineData = { L: { directions: { Far: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } } }
    const stopLines = { a: ['L'], b: ['L'], c: ['L'], bFallback: ['L'], mid: ['L'], other: ['M'] }
    const list = stationsOfLine('L', lineData, stopData, stopLines)
    expect(names(list)).toEqual(['A', 'B', 'Mid', 'C'])
    expect(list[1].platforms.map(p => p.id).sort()).toEqual(['b', 'bFallback'])
  })

  it('moves a stop the direction list puts a few places off', () => {
    const stopData = Object.fromEntries(['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => [n, stop(n, i * 1000)]))
    const lineData = { L: { directions: { Far: ['B', 'C', 'A', 'D', 'E', 'F'].map(id => ({ id })) } } }
    const list = names(stationsOfLine('L', lineData, stopData))
    expect(list.join('')).toMatch(/^(ABCDEF|FEDCBA)$/)
  })
})

describe('station names', () => {
  it('turns a narrow no-break space into a normal space, and merges platforms that differ only by it', () => {
    const stopData = { a: stop('Ober\u202fSt. Veit', 0), b: stop('Ober St. Veit', 20), c: stop('Next', 1000) }
    const lineData = { L: { directions: { Far: [{ id: 'a' }, { id: 'c' }], Near: [{ id: 'c' }, { id: 'b' }] } } }
    const list = stationsOfLine('L', lineData, stopData)
    expect(names(list)).toEqual(['Ober St. Veit', 'Next'])
    expect(list[0].platforms).toHaveLength(2)
  })
})

describe('stationPins', () => {
  it('counts a pin once when it is in range of both platforms', () => {
    const places = buildPlaces([{ id: 1, coords: at(1010), colorId: 'red' }], [])
    const station = { name: 'B', platforms: [{ id: 'b1', coords: at(1000) }, { id: 'b2', coords: at(1020) }] }
    expect(stationPins(station, { b1: 100, b2: 100 }, [0], places)).toEqual({ indices: [0], measured: true })
    expect(stationPins(station, {}, [0], places)).toEqual({ indices: [], measured: false })
  })
})
