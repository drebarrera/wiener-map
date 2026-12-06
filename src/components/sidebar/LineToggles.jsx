// U-Bahn and tram badges that switch lines on and off. Tram lines expand into a callout.
import { useState } from 'react'
import { LINE_COLORS } from '../../config/constants.js'
import { compareLines } from '../../metrics/transit/lineOrder.js'

export default function LineToggles({ disabledLines, rawData, setDisabledLines }) {
  const [tramExpanded, setTramExpanded] = useState(false)   // individual tram line list

  return (
    <>
      <div className="lines-row">
        {Object.entries(LINE_COLORS).filter(([k]) => k.startsWith('U')).map(([ref,color]) => {
          const off = disabledLines.has(ref)
          return (
            <span key={ref}
              className={`lbadge line-toggle${off ? ' line-toggle-off' : ''}`}
              style={{background:color, opacity: off ? 0.35 : 1}}
              onClick={() => setDisabledLines(s => { const n = new Set(s); if(n.has(ref)) n.delete(ref); else n.add(ref); return n })}
              title={off ? `Enable ${ref}` : `Disable ${ref}`}
            >{ref}</span>
          )
        })}
        {(() => {
          const tramRefs = rawData?.lineData
            ? Object.entries(rawData.lineData)
                .filter(([,info]) => info.route_type === 'tram')
                .sort(([a],[b]) => compareLines(a, b))
                .map(([ref]) => ref)
            : []
          const allTramOff = tramRefs.length > 0 && tramRefs.every(r => disabledLines.has(r))
          const someTramOff = tramRefs.some(r => disabledLines.has(r))
          const toggleAllTram = () => setDisabledLines(s => {
            const n = new Set(s)
            if (allTramOff) tramRefs.forEach(r => n.delete(r))
            else tramRefs.forEach(r => n.add(r))
            return n
          })
          return (
            <span
              className={`lbadge line-toggle${allTramOff ? ' line-toggle-off' : someTramOff ? ' line-toggle-partial' : ''}`}
              style={{background:LINE_COLORS.tram, opacity: allTramOff ? 0.35 : 1, cursor:'pointer', userSelect:'none', paddingRight:'2px'}}
              title={allTramOff ? 'Enable all tram lines' : 'Disable all tram lines (click arrow to expand)'}
            >
              <span
                onPointerDown={e => { const t = setTimeout(() => { e.currentTarget._fired = true; toggleAllTram() }, 1000); e.currentTarget._timer = t }}
                onPointerUp={e => { clearTimeout(e.currentTarget._timer); if (!e.currentTarget._fired) setTramExpanded(v => !v); e.currentTarget._fired = false }}
                onPointerLeave={e => { clearTimeout(e.currentTarget._timer); e.currentTarget._fired = false }}
                style={{cursor:'pointer'}}
                title="Click to expand · Hold 1s to toggle all"
              >Tram{someTramOff && !allTramOff ? ' ~' : ''}</span>
              <span onClick={e => { e.stopPropagation(); setTramExpanded(v => !v) }} style={{paddingLeft:'3px', opacity:0.85}}>{tramExpanded ? '▾' : '▸'}</span>
            </span>
          )
        })()}
      </div>
      {tramExpanded && rawData?.lineData && (
        <div className="tram-lines-callout">
          {(() => {
            const tramRefs2 = Object.entries(rawData.lineData)
              .filter(([,info]) => info.route_type === 'tram')
              .map(([ref]) => ref)
            const allOff2 = tramRefs2.length > 0 && tramRefs2.every(r => disabledLines.has(r))
            return (
              <span
                className={`lbadge line-toggle${allOff2 ? ' line-toggle-off' : ''}`}
                style={{background: LINE_COLORS.tram, opacity: allOff2 ? 0.35 : 1, fontWeight: 600}}
                onClick={() => setDisabledLines(s => {
                  const n = new Set(s)
                  if (allOff2) tramRefs2.forEach(r => n.delete(r))
                  else tramRefs2.forEach(r => n.add(r))
                  return n
                })}
                title={allOff2 ? 'Enable all tram lines' : 'Disable all tram lines'}
              >All</span>
            )
          })()}
          {Object.entries(rawData.lineData)
            .filter(([,info]) => info.route_type === 'tram')
            .sort(([a],[b]) => compareLines(a, b))
            .map(([ref]) => {
              const off = disabledLines.has(ref)
              return (
                <span key={ref}
                  className={`lbadge line-toggle${off ? ' line-toggle-off' : ''}`}
                  style={{background:LINE_COLORS.tram, opacity: off ? 0.35 : 1}}
                  onClick={() => setDisabledLines(s => { const n = new Set(s); if(n.has(ref)) n.delete(ref); else n.add(ref); return n })}
                  title={off ? `Enable tram ${ref}` : `Disable tram ${ref}`}
                >{ref}</span>
              )
            })
          }
        </div>
      )}
    </>
  )
}
