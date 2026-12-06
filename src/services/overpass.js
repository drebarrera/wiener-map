// Overpass (OpenStreetMap): building queries and fetching results.
// No React and no map in here, so it can be read and tested on its own.

// Parse multi-query textarea: blocks separated by lines starting with #
// A line "# Serbia" becomes the query name; block text below it is the QL.
// A block with no # header gets name "Query N".
export function parseQueryBlocks(raw) {
  const lines = raw.split('\n')
  const blocks = []
  let curName = null
  let curLines = []
  const flush = () => {
    const ql = curLines.join('\n').trim()
    if (ql) blocks.push({ name: curName, ql })
    curLines = []
    curName = null
  }
  for (const line of lines) {
    if (/^#/.test(line.trim())) {
      flush()
      curName = line.trim().replace(/^#+\s*/, '').trim() || null
    } else {
      curLines.push(line)
    }
  }
  flush()
  return blocks.map((b, i) => ({ name: b.name || `Query ${i + 1}`, ql: b.ql }))
}

// Strip meta settings that conflict with our timeout/server handling
export const stripMeta = q => q.replace(/\[timeout:\d+\]/gi, '').replace(/\[maxsize:\d+\]/gi, '').trim()

// One query block's QL, narrowed to the given areas (poly:"..." or bbox:s,w,n,e filters)
export function buildAreaQuery(areaFilters, qBase) {
  // areaFilters: array of strings — poly:"lat lon ..." or bbox:s,w,n,e
  // qBase: one query block's QL with meta settings stripped
  const headerMatch = qBase.match(/^(\s*\[out:json\][^;]*;)/i)
  const header = headerMatch ? headerMatch[1].trim() : '[out:json];'
  const body = headerMatch ? qBase.slice(headerMatch[0].length).trim() : qBase.trim()

  // Recursively extract leaf data statements, flattening union blocks.
  // A union block is (...) that contains semicolons at depth 0 inside it.
  const extractStmts = (text) => {
    const stmts = []
    let depth = 0, cur = '', i = 0
    while (i < text.length) {
      const ch = text[i]
      if (ch === '(' && depth === 0) {
        // Collect the whole (...) block
        const blockStart = i
        let bd = 1; i++
        while (i < text.length && bd > 0) {
          if (text[i] === '(') bd++
          else if (text[i] === ')') bd--
          i++
        }
        const block = text.slice(blockStart, i).trim()
        const inner = block.slice(1, -1).trim()
        // Is it a union block? Has ; at depth 0 inside
        let d2 = 0, hasSemi = false
        for (const c of inner) {
          if (c === '(') d2++; else if (c === ')') d2--
          if (c === ';' && d2 === 0) { hasSemi = true; break }
        }
        if (hasSemi) {
          stmts.push(...extractStmts(inner)) // recurse — flatten the union
        } else {
          cur += block // it's a filter like (poly:...) — keep as part of stmt
        }
      } else {
        if (ch === '(') depth++; else if (ch === ')') depth--
        if (ch === ';' && depth === 0) {
          const s = cur.trim(); if (s) stmts.push(s); cur = ''
        } else { cur += ch }
        i++
      }
    }
    if (cur.trim()) stmts.push(cur.trim())
    return stmts
  }

  const allStmts = extractStmts(body)
  const terminalRe = /^(out\b|>>?|<<?|convert\b|make\b)/i
  const dataStmts = allStmts.filter(s => !terminalRe.test(s))
  const termStmts = allStmts.filter(s => terminalRe.test(s))
  const outStmt = termStmts.length ? termStmts.map(s => s + ';').join('\n') : 'out body;'

  const applyArea = (stmt, filter) => {
    if (/\{\{bbox\}\}/.test(stmt)) return stmt.replace(/\{\{bbox\}\}/g, filter)
    if (/\((?:poly|bbox):[^)]*\)/.test(stmt)) return stmt.replace(/\((?:poly|bbox):[^)]*\)/g, `(${filter})`)
    return stmt + `(${filter})`
  }

  const unionLines = areaFilters.flatMap(f => dataStmts.map(s => '  ' + applyArea(s, f) + ';')).join('\n')
  return `${header}\n(\n${unionLines}\n);\n${outStmt}`
}

// POST a query to the first endpoint that answers. `key` is the optional overpass.ch key.
export async function fetchOverpass(q, key) {
  const OVERPASS_ENDPOINTS = [
    // Primary: keyed overpass.ch (10k req/month free, no slot-based rate limiting)
    ...(key ? [`https://api.overpass.ch/v1/${key}/interpreter`] : []),
    // Fallback: public mirrors (rate-limited, used only if key missing or primary fails)
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ]
  const body = 'data=' + encodeURIComponent(q)
  for (const url of OVERPASS_ENDPOINTS) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 35000)
    try {
      const r = await fetch(url, { method: 'POST', body, signal: ctrl.signal })
      clearTimeout(timer)
      if (r.ok) return r
      console.warn(`Overpass ${url} → ${r.status}, trying next…`)
    } catch (e) {
      clearTimeout(timer)
      if (e.name !== 'AbortError') console.warn(`Overpass ${url} failed: ${e.message}`)
    }
  }
  throw new Error('Overpass query failed - try again in a moment, or zoom in to reduce the query area')
}
