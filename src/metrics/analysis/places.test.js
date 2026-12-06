import { describe, it, expect } from 'vitest'
import { toFields, buildPlaces, listKeys, listValues } from './places.js'
import { passesFilters, NO_VALUE } from '../../utils/data/pinFilters.js'

describe('places', () => {
  it('lowercases keys and drops empty values', () => {
    expect(toFields({ 'Name:EN': ' Bar ', note: '', other: null, n: 3 })).toEqual({ 'name:en': 'Bar', n: '3' })
  })

  it('gives values that differ in capitals one spelling', () => {
    const places = buildPlaces(['Thai', 'thai', 'Thai'].map((v, i) => ({ id: i, coords: [0, 0], metadata: { c: v } })), [])
    expect(listValues(places, 'c')).toEqual(['Thai'])
  })

  it('lists keys from saved pins and OSM results alphabetically', () => {
    const places = buildPlaces([{ id: 1, coords: [0, 0], metadata: { zoo: 'a' } }],
      [{ pins: [{ id: 'x', osmType: 'node', osmId: 1, coords: [0, 0], tags: { amenity: 'cafe' } }] }])
    expect(listKeys(places)).toEqual(['amenity', 'zoo'])
  })

  it('does not trip over keys that are object internals', () => {
    expect(passesFilters(toFields({}), [{ key: 'constructor', value: '' }])).toBe(false)
  })
})

describe('Filter by', () => {
  const fields = toFields({ cuisine: 'turkish;kebab', shop: 'Bakery' })
  const passes = (...rows) => passesFilters(fields, rows.map(([key, value, combinator = '&']) => ({ key, value, combinator })))

  it('matches whole values, ignoring capitals', () => {
    expect(passes(['cuisine', 'turkish'])).toBe(false)
    expect(passes(['cuisine', 'Turkish;Kebab'])).toBe(true)
    expect(passes(['shop', 'bakery'])).toBe(true)
    expect(passes(['shop', 'bake'])).toBe(false)
  })

  it('matches any value, or No Value', () => {
    expect(passes(['shop', ''])).toBe(true)
    expect(passes(['name', ''])).toBe(false)
    expect(passes(['name', NO_VALUE])).toBe(true)
    expect(passes(['shop', NO_VALUE])).toBe(false)
  })

  it('combines rows', () => {
    expect(passes(['shop', 'bakery', '&!'])).toBe(false)
    expect(passes(['shop', 'x', '|'], ['cuisine', 'turkish;kebab', '|'])).toBe(true)
    expect(passes(['shop', 'x', '|'])).toBe(false)
    expect(passes(['shop', 'bakery', '|!'])).toBe(false)
    expect(passes(['', 'anything'])).toBe(true)
  })
})
