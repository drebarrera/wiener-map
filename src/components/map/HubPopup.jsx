// ── HubPopup ──────────────────────────────────────────────────────────────────
// Popup for a clicked hub: the time to arrive there, and every line that can be
// changed to or from. Clicking a line number opens a callout with the directions that
// line covers at the hub; clicking a direction opens the popup of the stop responsible.
// Mapbox owns the popup shell and position; React renders the contents into it.

import { useState, useEffect, useEffectEvent } from 'react'
import { createPortal } from 'react-dom'
import mapboxgl from 'mapbox-gl'
import { LINE_COLORS, walkMetres } from '../../config/constants.js'
import { formatMetricDist } from '../../utils/data/format.js'
import { hubArrival, hubLineStops } from '../../metrics/transit/hubInfo.js'

const badgeStyle = (bg, selected) => ({
  background: bg, color: '#fff', borderRadius: '3px', fontSize: '10px', cursor: 'pointer',
  padding: '1px 5px', fontWeight: 600, whiteSpace: 'nowrap', border: 'none',
  outline: selected ? '2px solid #1e293b' : 'none', outlineOffset: '1px',
})

export default function HubPopup({ map, hub, lngLat, hubMin, rawData, stopResults, timeBudget, disabledLines, onSelectStop, onClose }) {
  const [container] = useState(() => document.createElement('div'))
  const [openLine, setOpenLine] = useState(null)
  const handleClose = useEffectEvent(() => onClose())

  // A new popup for each click (lngLat is a new object per click)
  useEffect(() => {
    if (!map.current) return
    const popup = new mapboxgl.Popup({ closeButton: true, maxWidth: '280px' })
      .setLngLat(lngLat)
      .setDOMContent(container)
      .addTo(map.current)
    popup.on('close', handleClose)
    return () => {
      popup.off('close', handleClose)
      popup.remove()
    }
  }, [map, lngLat, container])

  const lineData = rawData?.lineData
  const colorOf = ref => LINE_COLORS[ref] || (lineData?.[ref]?.route_type === 'subway' ? '#555' : LINE_COLORS.tram) || '#888'
  const nearby = hub.stops.length - 1
  const arrival = hubArrival(hub, stopResults, disabledLines)
  const rows = openLine ? hubLineStops(hub, openLine, rawData?.stopData, stopResults, disabledLines) : []

  const openStop = row => {
    onSelectStop({ osmId: row.id, stopName: row.name, lngLat: row.coords })
    onClose()
  }

  return createPortal(
    <div style={{ fontFamily: 'sans-serif', fontSize: '12px', lineHeight: 1.6 }}>
      <strong style={{ fontSize: '13px' }}>{hub.name}</strong>
      <div style={{ marginTop: '4px' }}>
        {arrival == null
          ? <span style={{ color: '#94a3b8' }}>Not reachable within {timeBudget} min</span>
          : <>
              <span style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>{Math.round(arrival)} min</span>
              <span style={{ color: '#64748b' }}> to arrive</span>
              {arrival > timeBudget && <span style={{ color: '#f87171' }}> (outside {timeBudget} min budget)</span>}
            </>}
      </div>
      <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {hub.lines.map(ref => (
          <button key={ref} type="button" style={badgeStyle(colorOf(ref), openLine === ref)}
            onClick={() => setOpenLine(v => v === ref ? null : ref)}
            title={`Directions of ${ref} at this hub`}>{ref}</button>
        ))}
      </div>
      {openLine && (
        <div style={{ marginTop: '6px', paddingLeft: '6px', borderLeft: `3px solid ${colorOf(openLine)}` }}>
          {rows.length === 0 && <span style={{ color: '#94a3b8' }}>No stops found</span>}
          {rows.map(row => (
            <div key={`${row.id}-${row.direction}`} onClick={() => openStop(row)}
              style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '8px' }}
              title={`Open ${row.name}`}>
              <span>&rarr; {row.direction || 'unknown'} <span style={{ color: '#94a3b8' }}>({row.name})</span></span>
              <span style={{ color: '#64748b', whiteSpace: 'nowrap' }}>{row.total == null ? '-' : `${Math.round(row.total)} min`}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ color: '#94a3b8', fontSize: '11px', marginTop: '6px' }}>
        {hub.lines.length} lines &middot; hub size {hubMin} min ({formatMetricDist(walkMetres(hubMin))})
        {nearby > 0 && <><br />Includes {nearby} nearby {nearby === 1 ? 'stop' : 'stops'}</>}
      </div>
    </div>,
    container
  )
}
