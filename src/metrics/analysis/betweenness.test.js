import { describe, it, expect } from 'vitest'
import { betweenness, betweennessScores } from './betweenness.js'

describe('betweenness', () => {
  it('counts the middle of a path', () => {
    const b = betweenness([1, 2, 3], [[1, 2, 1], [2, 3, 1]])
    expect(b).toEqual({ 1: 0, 2: 1, 3: 0 })
  })

  it('gives a star its centre: one per pair of leaves', () => {
    const b = betweenness([0, 1, 2, 3, 4], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]])
    expect(b[0]).toBe(6)
    expect(b[1]).toBe(0)
  })

  it('splits a pair between two equally short paths', () => {
    // a square: a-b-c and a-d-c are equally short, so b and d take half of the a-c pair each
    const b = betweenness(['a', 'b', 'c', 'd'], [['a', 'b', 1], ['b', 'c', 1], ['c', 'd', 1], ['d', 'a', 1]])
    expect(b.b).toBeCloseTo(0.5)
    expect(b.d).toBeCloseTo(0.5)
    expect(b.a).toBeCloseTo(0.5)
  })

  it('follows the least weight, not the fewest links', () => {
    // a-c direct costs 10; a-b-c costs 2, so b lies on the shortest path
    const b = betweenness(['a', 'b', 'c'], [['a', 'c', 10], ['a', 'b', 1], ['b', 'c', 1]])
    expect(b.b).toBe(1)
  })

  it('ignores pairs with no path between them', () => {
    const b = betweenness([1, 2, 3, 4], [[1, 2, 1], [3, 4, 1]])
    expect(Object.values(b).every(v => v === 0)).toBe(true)
  })
})

describe('link betweenness', () => {
  it('counts the pairs whose shortest path uses a link', () => {
    // a path a-b-c: the link a-b is used by a-b and a-c, the link b-c by b-c and a-c
    expect(betweennessScores([1, 2, 3], [[1, 2, 1], [2, 3, 1]]).links).toEqual([2, 2])
  })

  it('gives each link of a star the leaf itself plus the three other leaves', () => {
    const { links } = betweennessScores([0, 1, 2, 3, 4], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]])
    expect(links).toEqual([4, 4, 4, 4])
  })

  it('splits a pair between two equally short paths', () => {
    const { links } = betweennessScores(['a', 'b', 'c', 'd'], [['a', 'b', 1], ['b', 'c', 1], ['c', 'd', 1], ['d', 'a', 1]])
    // each link is its own pair (1) plus half of each of the two pairs that can go either way (0.5 + 0.5)
    links.forEach(v => expect(v).toBeCloseTo(2))
  })

  it('keeps parallel links apart: the shortest one takes the whole share', () => {
    const { links } = betweennessScores(['a', 'b'], [['a', 'b', 1], ['a', 'b', 3]])
    expect(links).toEqual([1, 0])
  })
})
