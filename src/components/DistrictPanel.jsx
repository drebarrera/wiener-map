// ── DistrictPanel ─────────────────────────────────────────────────────────────
// Grid of 23 Vienna districts with +/- checkboxes and select-all controls.
// Also shows a per-district pin count badge (expandable) when savedPins are present.

import { useState, useMemo } from 'react'
import * as turf from '@turf/turf'
import { DISTRICT_NAMES, PIN_COLORS } from '../constants.js'

export default function DistrictPanel({ sentiment, onChange, onSelectAll, onClearAll, savedPins, districtFeatures, pinFilters, pinPassesFilters }) {
  const [expandedDistrict, setExpandedDistrict] = useState(null)
  const keys = Object.keys(DISTRICT_NAMES)
  const allPlus  = onSelectAll && keys.every(k => (sentiment[k] ?? 0) === 1)
  const allMinus = onClearAll  && keys.every(k => (sentiment[k] ?? 0) === -1)

  const handleSelectAll = () => {
    if (allPlus) {
      keys.forEach(k => onChange(k, 0))
    } else {
      onSelectAll()
    }
  }
  const handleClearAll = () => {
    if (allMinus) {
      keys.forEach(k => onChange(k, 0))
    } else {
      onClearAll()
    }
  }

  // compute pins-per-district once per render (pins and features are small)
  const pinsByDistrict = useMemo(() => {
    const result = {}
    const visiblePins = (pinFilters?.length && pinPassesFilters)
      ? savedPins.filter(p => pinPassesFilters(p, pinFilters))
      : savedPins
    if (!visiblePins?.length || !districtFeatures?.length) return result
    visiblePins.forEach(pin => {
      try {
        const pt = turf.point(pin.coords)
        const feat = districtFeatures.find(f => turf.booleanPointInPolygon(pt, f))
        const num = feat?.properties?.districtNum
        if (!num) return
        if (!result[num]) result[num] = { total: 0, byColor: {} }
        result[num].total++
        const colorId = pin.colorId || 'yellow'
        result[num].byColor[colorId] = (result[num].byColor[colorId] || 0) + 1
      } catch {}
    })
    return result
  }, [savedPins, districtFeatures])

  return (
    <>
      {(onSelectAll || onClearAll) && (
        <div className="dp-selectall-row">
          <span className="dp-selectall-spacer"/>
          {onSelectAll && (
            <button
              className={'dp-selectall-btn dp-selectall-btn--plus' + (allPlus ? ' active' : '')}
              title={allPlus ? 'Deselect all (+)' : 'Select all (+)'}
              onClick={handleSelectAll}>+</button>
          )}
          <span className="dp-selectall-spacer"/>
          {onClearAll && (
            <button
              className={'dp-selectall-btn dp-selectall-btn--minus' + (allMinus ? ' active' : '')}
              title={allMinus ? 'Deselect all (-)' : 'Select all (-)'}
              onClick={handleClearAll}>-</button>
          )}
        </div>
      )}
      <div className="dp-grid">
        {Object.entries(DISTRICT_NAMES).map(([num, name]) => {
          const val = sentiment[num] ?? 0
          const distPins = pinsByDistrict[num]
          const isOpen = expandedDistrict === num
          return (
            <div key={num} className="dp-district-block">
              <div className="dp-row">
                <span className="dp-num">{num}</span>
                <span className="dp-name">{name}</span>
                {distPins && (
                  <button
                    className={'dp-pin-count-btn' + (isOpen ? ' open' : '')}
                    onClick={() => setExpandedDistrict(isOpen ? null : num)}
                    title={isOpen ? 'Collapse' : `${distPins.total} pin${distPins.total !== 1 ? 's' : ''} in this district`}>
                    <span className="dp-pin-count-num">{distPins.total}</span>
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
              {distPins && isOpen && (
                <div className="dp-pin-breakdown">
                  <div className="dp-pin-breakdown-total">
                    PINS <span style={{color:'#334155',fontWeight:700}}>{distPins.total}</span>
                  </div>
                  {PIN_COLORS.filter(c => distPins.byColor[c.id]).map(c => (
                    <div key={c.id} className="dp-pin-breakdown-row">
                      <span className="dp-pin-breakdown-dot" style={{color: c.fill}}>&#9679;</span>
                      <span className="dp-pin-breakdown-label">{c.label}</span>
                      <span className="dp-pin-breakdown-count">{distPins.byColor[c.id]}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
