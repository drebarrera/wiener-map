// ── LinePanel ─────────────────────────────────────────────────────────────────
// One row per U-Bahn and tram line, styled like DistrictPanel.
// A pin counts for every line that has a stop with the pin in its range (in
// Transmission mode, that line's own remaining walk). A pin near several lines
// counts once for each, so the rows add up to more than "pins in range".
// Toggled-off lines are dimmed and show no count.
//
// linePins: { line ref: [indices into places] } from the metrics engine

import { useState } from 'react'
import { LINE_COLORS } from '../../config/constants.js'
import { BreakdownRows } from '../shared/Breakdown.jsx'
import { compareLines } from '../../metrics/transit/lineOrder.js'
import { breakdownRows } from '../../metrics/analysis/breakdown.js'

export default function LinePanel({ lineData, linePins, disabledLines, places, metric, colors, onChart }) {
  const [expandedLine, setExpandedLine] = useState(null)

  return (
    <div className="dp-grid">
      {Object.keys(lineData).sort(compareLines).map(ref => {
        const off = disabledLines.has(ref)
        const pins = off ? null : linePins[ref]
        const isOpen = expandedLine === ref
        const name = Object.keys(lineData[ref].directions || {}).slice(0, 2).join(' - ')
        return (
          <div key={ref} className={'dp-district-block' + (off ? ' dp-line-off' : '')}>
            <div className="dp-row">
              <span className="lbadge dp-line-badge" style={{background: LINE_COLORS[ref] || LINE_COLORS.tram}}>{ref}</span>
              <span className="dp-name" title={name}>{name}</span>
              {pins && (
                <button
                  className={'dp-pin-count-btn' + (isOpen ? ' open' : '')}
                  onClick={() => setExpandedLine(isOpen ? null : ref)}
                  title={isOpen ? 'Collapse' : `${pins.length} pin${pins.length !== 1 ? 's' : ''} near this line`}>
                  <span className="dp-pin-count-num">{pins.length}</span>
                  <span className="dp-pin-count-chevron">{isOpen ? '▾' : '▸'}</span>
                </button>
              )}
              {pins && (
                <button className="dp-chart-btn" title={`Chart pins per stop on ${ref}`} aria-label={`Chart line ${ref}`}
                  onClick={() => onChart(ref)}>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z"/></svg>
                </button>
              )}
            </div>
            {pins && isOpen && (
              <div className="dp-pin-breakdown">
                <div className="dp-pin-breakdown-total">
                  PINS <span style={{color:'#334155',fontWeight:700}}>{pins.length}</span>
                </div>
                <BreakdownRows key={metric} variant="panel" rows={breakdownRows(places, pins, metric, colors)} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
