import { describe, it, expect } from 'vitest'
import { parseSession } from './parseSession.js'

describe('parseSession', () => {
  it('returns the parsed session', () => {
    const json = JSON.stringify({ savedPins: [{ coords: [16.37, 48.2] }], sentiment: { 1: 1 } })
    expect(parseSession(json).sentiment).toEqual({ 1: 1 })
  })
  it('accepts a session with no pins', () => {
    expect(parseSession('{"sentiment":{}}')).toEqual({ sentiment: {} })
  })
  it('rejects a pin without valid coords', () => {
    expect(() => parseSession(JSON.stringify({ savedPins: [{ coords: [16.37] }] }))).toThrow('valid coords')
    expect(() => parseSession(JSON.stringify({ savedPins: [{ coords: [16, 95] }] }))).toThrow()
  })
  it('rejects text that is not JSON', () => {
    expect(() => parseSession('not json')).toThrow()
  })
})
