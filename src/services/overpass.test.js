import { describe, it, expect } from 'vitest'
import { parseQueryBlocks, stripMeta, buildAreaQuery } from './overpass.js'

describe('parseQueryBlocks', () => {
  it('names blocks from their # header and numbers the rest', () => {
    const blocks = parseQueryBlocks('# Bakeries\nnode[shop=bakery];\nnode[shop=deli];\n# \nnode[amenity=cafe];')
    expect(blocks.map(b => b.name)).toEqual(['Bakeries', 'Query 2'])
    expect(blocks[0].ql).toBe('node[shop=bakery];\nnode[shop=deli];')
  })
  it('skips empty blocks', () => {
    expect(parseQueryBlocks('# A\n\n# B\nnode[x];').map(b => b.name)).toEqual(['B'])
  })
})

describe('stripMeta', () => {
  it('drops timeout and maxsize settings', () => {
    expect(stripMeta('[out:json][timeout:25][maxsize:1000];node;')).toBe('[out:json];node;')
  })
})

describe('buildAreaQuery', () => {
  it('repeats each data statement per area and keeps the output statement', () => {
    const q = buildAreaQuery(['bbox:1,2,3,4', 'poly:"1 2 3 4"'], '[out:json];\n(node["a"]; way["b"];);\nout center;')
    expect(q.startsWith('[out:json];')).toBe(true)
    expect(q).toContain('node["a"](bbox:1,2,3,4);')
    expect(q).toContain('way["b"](poly:"1 2 3 4");')
    expect(q.trim().endsWith('out center;')).toBe(true)
  })
  it('replaces {{bbox}} in place', () => {
    expect(buildAreaQuery(['bbox:1,2,3,4'], 'node["a"]({{bbox}});')).toContain('node["a"](bbox:1,2,3,4);')
  })
})
