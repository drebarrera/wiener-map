// ── StopPopup ─────────────────────────────────────────────────────────────────
// Popup for a clicked transit stop. Mapbox owns the popup shell and position;
// React renders the contents into it through a portal.
//
//   TRANSPORTATION mode : lines at the stop + saved pins within the walk radius
//   otherwise           : transit time to the origin, opposite-platform hints,
//                         and saved pins within the remaining walk radius
//
// Render only while a stop is selected and the map is ready.

import { useState, useEffect, useEffectEvent } from 'react'
import { createPortal } from 'react-dom'
import mapboxgl from 'mapbox-gl'
import * as turf from '@turf/turf'
import { PIN_COLORS, LINE_COLORS, WALK_SPEED_KMH, MAX_ALIGHT_WALK_MIN, MAP_MODES } from '../constants.jsx'
import { formatMetricDist } from '../utils/format.js'

const mutedStyle = { color: '#94a3b8', fontSize: '11px' }
const bigNumberStyle = { fontSize: '16px', fontWeight: 700, color: '#1e293b' }
const toggleStyle = { cursor: 'pointer', marginLeft: '2px', color: '#94a3b8', fontSize: '11px' }
const badgeStyle = (bg, weight) => ({
  background: bg, color: '#fff', borderRadius: '3px', fontSize: '10px',
  padding: '1px 5px', fontWeight: weight, whiteSpace: 'nowrap',
})

// Count saved pins (passing the active filters) inside a walk circle, by colour
function countPinsInRadius(coords, radiusKm, steps, { savedPins, pinFilters, pinPassesFilters }) {
  const byColor = {}
  let total = 0
  if (!coords || !savedPins.length) return { total, byColor }
  try {
    const circle = turf.circle(coords, radiusKm, { steps, units: 'kilometers' })
    for (const pin of savedPins) {
      if (!pinPassesFilters(pin, pinFilters)) continue
      if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) {
        byColor[pin.colorId] = (byColor[pin.colorId] || 0) + 1
        total++
      }
    }
  } catch { /* degenerate radius or coords: report whatever was counted */ }
  return { total, byColor }
}

function StopName({ children }) {
  return <strong style={{ fontSize: '13px' }}>{children}</strong>
}

function Muted({ marginTop = '4px', children }) {
  return <div style={{ ...mutedStyle, marginTop }}>{children}</div>
}

// One row per line + direction; rows for which isActive() is false are dimmed
function LineBadges({ routes, lineData, isActive }) {
  return (
    <div style={{ marginTop: '6px' }}>
      {routes.map((r, i) => {
        const bg = LINE_COLORS[r.line] || (lineData?.[r.line]?.route_type === 'subway' ? '#555' : LINE_COLORS.tram) || '#888'
        const active = isActive(r.line)
        return (
          <div key={`${r.line}-${r.direction}-${i}`}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px', opacity: active ? 1 : 0.35 }}>
            <span style={badgeStyle(bg, active ? 600 : 400)}>{r.line}</span>
            <span style={{ color: active ? '#475569' : '#94a3b8' }}>&#8594; {r.direction}</span>
          </div>
        )
      })}
    </div>
  )
}

function PinCount({ total, byColor, radiusM }) {
  const [open, setOpen] = useState(false)
  const radius = formatMetricDist(radiusM)
  if (total === 0) return <div style={mutedStyle}>No pins within {radius} walk</div>
  const rows = PIN_COLORS.filter(c => byColor[c.id])
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <span style={bigNumberStyle}>{total}</span>
        <span style={{ color: '#64748b' }}>pins within {radius} walk</span>
        {rows.length > 0 && (
          <span style={toggleStyle} onClick={() => setOpen(v => !v)}>{open ? '▼' : '▶'}</span>
        )}
      </div>
      <div style={{ display: open ? 'block' : 'none' }}>
        {rows.map(c => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '3px' }}>
            <span style={{ color: c.fill, fontSize: '10px' }}>&#9679;</span>
            <span style={{ fontWeight: 600 }}>{byColor[c.id]}</span>
            <span style={{ color: '#64748b' }}>{c.label}</span>
          </div>
        ))}
      </div>
    </>
  )
}

// Total travel time, expandable into walk + transit legs
function TravelTime({ option, timeBudget }) {
  const [open, setOpen] = useState(false)
  const remaining = timeBudget - option.total
  const radiusM = remaining > 0 ? Math.round((remaining / 60) * WALK_SPEED_KMH * 1000) : 0
  const legStyle = { display: 'flex', alignItems: 'center', gap: '5px' }
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '8px' }}>
        <span style={bigNumberStyle}>{option.total.toFixed(0)} min</span>
        <span style={{ color: '#64748b' }}>total</span>
        <span style={toggleStyle} onClick={() => setOpen(v => !v)}>{open ? '▼' : '▶'}</span>
      </div>
      <div style={{ display: open ? 'block' : 'none', marginTop: '4px', paddingLeft: '4px', borderLeft: '2px solid #e2e8f0' }}>
        <div style={{ ...legStyle, marginBottom: '2px' }}>
          <span style={{ color: '#64748b' }}>Walk to station</span>
          <span style={{ fontWeight: 600 }}>{option.walk_min.toFixed(0)} min</span>
        </div>
        <div style={legStyle}>
          <span style={{ color: '#64748b' }}>Transit ({option.line})</span>
          <span style={{ fontWeight: 600 }}>{option.transit_min.toFixed(0)} min</span>
        </div>
        {remaining > 0
          ? <div style={{ color: '#6366f1', marginTop: '3px' }}>{radiusM}m remaining walk radius</div>
          : <div style={{ color: '#f87171', marginTop: '3px' }}>Outside {timeBudget} min budget</div>}
      </div>
    </>
  )
}

function TransportationContent({ clickedStop, rawData, transWalkMin, disabledLines, pinData }) {
  const rawStop = rawData?.stopData?.[clickedStop.osmId]
  const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
  const pins = countPinsInRadius(rawStop?.coords, radiusKm, 48, pinData)
  return (
    <>
      <StopName>{rawStop?.name || clickedStop.stopName || 'Station'}</StopName>
      <LineBadges routes={rawStop?.routes || []} lineData={rawData?.lineData}
        isActive={line => !disabledLines.has(line)} />
      <div style={{ marginTop: '8px' }}>
        <PinCount {...pins} radiusM={Math.round(radiusKm * 1000)} />
      </div>
    </>
  )
}

function TransmissionContent({ clickedStop, stopResults, rawData, timeBudget, disabledLines, pinData, onSelectStop }) {
  const { osmId, stopName } = clickedStop
  const result = stopResults?.[osmId]
  const rawStop = rawData?.stopData?.[osmId]
  const name = result?.name || rawStop?.name || stopName
  const noService = `No lines serve this stop within ${MAX_ALIGHT_WALK_MIN} min walk of destination`

  if (!result?.allOptions?.length && !result?.wrongDirRoutes?.length) {
    return rawStop
      ? <><StopName>{name}</StopName><Muted>{noService}</Muted></>
      : <><StopName>{stopName || 'Stop'}</StopName><Muted>Bus or regional stop - not on a tracked line</Muted></>
  }

  // Reachable options whose line is not toggled off, fastest first
  const activeOptions = (result.allOptions || [])
    .filter(o => !disabledLines.has(o.line))
    .sort((a, b) => a.total - b.total)
  const activeBest = activeOptions[0] || null
  const validLines = new Set(activeOptions.map(o => o.line))

  // The stop across the road that serves `line` in the useful direction
  const findOppositeId = (line) => result.opposite_ids?.[line] || Object.keys(stopResults).find(id => {
    if (id === osmId) return false
    if (rawData?.stopData?.[id]?.name !== name) return false
    const routes = rawData?.stopData?.[id]?.routes || []
    return routes.some(r => r.line === line) && stopResults[id]?.allOptions?.some(o => o.line === line)
  }) || null

  const selectPartner = (partnerId) => {
    const partner = rawData?.stopData?.[partnerId]
    if (!partner) return
    onSelectStop({ osmId: partnerId, stopName: name, lngLat: { lng: partner.coords[0], lat: partner.coords[1] } })
  }

  // Wrong-direction hints for lines not usefully served from this platform
  const oppositeHints = (result.wrongDirRoutes || []).flatMap((wd, i) => {
    if (validLines.has(wd.line)) return []
    const oppId = findOppositeId(wd.line)
    if (!oppId) return []
    const oppRoutes = rawData?.stopData?.[oppId]?.routes || []
    const direction = oppRoutes.find(r => r.line === wd.line)?.direction
      || stopResults[oppId]?.best?.direction || oppRoutes[0]?.direction || ''
    return [(
      <div key={`${wd.line}-${i}`} onClick={() => selectPartner(oppId)}
        style={{ color: '#fb923c', fontSize: '11px', marginTop: '3px', cursor: 'pointer' }}>
        Line {wd.line}: board opposite platform &#8594; {direction}
      </div>
    )]
  })

  const badges = (
    <LineBadges routes={rawStop?.routes || []} lineData={rawData?.lineData}
      isActive={line => validLines.has(line) && !disabledLines.has(line)} />
  )

  // Within budget
  if (activeBest && activeBest.total < timeBudget) {
    const radiusKm = ((timeBudget - activeBest.total) / 60) * WALK_SPEED_KMH
    const pins = countPinsInRadius(rawStop?.coords, radiusKm, 32, pinData)
    return (
      <>
        <StopName>{name}</StopName>
        {badges}
        {oppositeHints}
        <TravelTime option={activeBest} timeBudget={timeBudget} />
        <div style={{ marginTop: '8px' }}>
          <PinCount {...pins} radiusM={radiusKm * 1000} />
        </div>
      </>
    )
  }

  // Reachable, but over budget
  if (activeBest) {
    return (
      <>
        <StopName>{name}</StopName>
        {badges}
        {oppositeHints}
        <TravelTime option={activeBest} timeBudget={timeBudget} />
        <Muted marginTop="8px">Outside {timeBudget} min budget</Muted>
      </>
    )
  }

  // Every useful line is toggled off
  if (disabledLines.size && result.allOptions?.length) {
    const toggledOff = [...new Set(result.allOptions.map(o => o.line))].filter(l => disabledLines.has(l))
    return (
      <>
        <StopName>{name}</StopName>
        {badges}
        <Muted marginTop="6px">
          Lines toggled off:{' '}
          {toggledOff.map(l => (
            <span key={l} style={{ ...badgeStyle(LINE_COLORS[l] || '#888', 600), marginRight: '3px' }}>{l}</span>
          ))}
        </Muted>
      </>
    )
  }

  // Wrong direction only
  return (
    <>
      <StopName>{name}</StopName>
      {oppositeHints.length > 0 ? oppositeHints : <Muted>{noService}</Muted>}
    </>
  )
}

export default function StopPopup({
  map,
  clickedStop,
  mapMode,
  stopResults,
  rawData,
  timeBudget,
  transWalkMin,
  disabledLines,
  savedPins,
  pinFilters,
  pinPassesFilters,
  onSelectStop,
  onClose,
}) {
  // One DOM node for the portal, reused for the lifetime of the component
  const [container] = useState(() => document.createElement('div'))
  const handleClose = useEffectEvent(() => onClose())

  // Open a fresh Mapbox popup for each click (clickedStop is a new object per click).
  // The close listener is detached before removal, so only user-initiated closes
  // reach onClose.
  useEffect(() => {
    if (!map.current) return
    const popup = new mapboxgl.Popup({ closeButton: true, maxWidth: '260px' })
      .setLngLat(clickedStop.lngLat)
      .setDOMContent(container)
      .addTo(map.current)
    popup.on('close', handleClose)
    return () => {
      popup.off('close', handleClose)
      popup.remove()
    }
  }, [map, clickedStop, container])

  const pinData = { savedPins, pinFilters, pinPassesFilters }
  const Content = mapMode === MAP_MODES.TRANSPORTATION ? TransportationContent : TransmissionContent

  return createPortal(
    <div style={{ fontFamily: 'sans-serif', fontSize: '12px', lineHeight: 1.6 }}>
      {/* key: reset the expand/collapse toggles when the stop or mode changes */}
      <Content
        key={`${mapMode}-${clickedStop.osmId}`}
        clickedStop={clickedStop}
        stopResults={stopResults}
        rawData={rawData}
        timeBudget={timeBudget}
        transWalkMin={transWalkMin}
        disabledLines={disabledLines}
        pinData={pinData}
        onSelectStop={onSelectStop}
      />
    </div>,
    container
  )
}
