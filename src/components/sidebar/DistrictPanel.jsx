// ── DistrictPanel ─────────────────────────────────────────────────────────────
// Grid of 23 Vienna districts with +/- checkboxes.
// Shows a per-district pin count badge (expandable) where there are visible pins.
//
// districtPins: { districtNum: [indices into places] } from the metrics engine

import { useState } from 'react'
import { DISTRICT_NAMES } from '../../config/constants.js'
import { BreakdownRows } from '../shared/Breakdown.jsx'
import { breakdownRows } from '../../metrics/analysis/breakdown.js'

export default function DistrictPanel({ sentiment, onChange, districtPins, places, metric, colors }) {
  const [expandedDistrict, setExpandedDistrict] = useState(null)

  return (
    <div className="dp-grid">
      {Object.entries(DISTRICT_NAMES).map(([num, name]) => {
        const val = sentiment[num] ?? 0
        const pins = districtPins[num]
        const isOpen = expandedDistrict === num
        return (
          <div key={num} className="dp-district-block">
            <div className="dp-row">
              <span className="dp-num">{num}</span>
              <span className="dp-name">{name}</span>
              {pins && (
                <button
                  className={'dp-pin-count-btn' + (isOpen ? ' open' : '')}
                  onClick={() => setExpandedDistrict(isOpen ? null : num)}
                  title={isOpen ? 'Collapse' : `${pins.length} pin${pins.length !== 1 ? 's' : ''} in this district`}>
                  <span className="dp-pin-count-num">{pins.length}</span>
                  <span className="dp-pin-count-chevron">{isOpen ? '▾' : '▸'}</span>
                </button>
              )}
              <div className="dp-checks">
                <input type="checkbox" checked={val === 1} onChange={() => onChange(num, val === 1 ? 0 : 1)} />
                <span className="dp-plus">+</span>
                <input type="checkbox" checked={val === -1} onChange={() => onChange(num, val === -1 ? 0 : -1)} />
                <span className="dp-minus">-</span>
              </div>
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
