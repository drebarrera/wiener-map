import { describe, it, expect } from 'vitest'
import { passesFilters, COLOR_KEY } from './pinFilters.js'

const fields = { kind: 'bakery', origin: 'turkey' }

describe('passesFilters', () => {
  it('applies a row, and skips it when the row is hidden, exactly as if it were removed', () => {
    const rows = [{ combinator: '&', key: 'kind', value: 'cafe' }]
    expect(passesFilters(fields, rows)).toBe(false)
    expect(passesFilters(fields, [{ ...rows[0], hidden: true }])).toBe(true)
    expect(passesFilters(fields, [])).toBe(true)
  })
  it('hides one row of several and keeps the others in force', () => {
    const rows = [
      { combinator: '&', key: 'kind', value: 'bakery' },
      { combinator: '&!', key: 'origin', value: 'turkey', hidden: true },
    ]
    expect(passesFilters(fields, rows)).toBe(true)
    expect(passesFilters(fields, rows.map(r => ({ ...r, hidden: false })))).toBe(false)
  })
  it('filters on the pin color through the Color key', () => {
    const red = [{ combinator: '&', key: COLOR_KEY, value: 'Red' }]
    expect(passesFilters(fields, red, 'Red')).toBe(true)
    expect(passesFilters(fields, red, 'Blue')).toBe(false)
    expect(passesFilters(fields, [{ combinator: '&!', key: COLOR_KEY, value: 'Red' }], 'Red')).toBe(false)
  })
})
