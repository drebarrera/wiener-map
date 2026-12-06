// The hub circles on the map: one source and two layers (fill and a thick outline),
// drawn under the transit lines and stops so stop clicks keep working.
// Clicking a hub circle reports it through onSelect; a click that lands on a stop
// is left to the stop popup.

import { useEffect, useEffectEvent, useRef } from 'react'
import { circleAt } from '../utils/geo/geometry.js'
import { HUB_COLOR } from '../config/constants.js'

const SOURCE = 'hubs'
const FILL = 'hubs-fill'
const BORDER = 'hubs-border'

export function useHubLayer({ map, mapReady, hubs, visible, onSelect }) {
  const hubsRef = useRef(hubs)
  const select = useEffectEvent(onSelect)

  // Source, layers and click handling: once, when the map is ready
  useEffect(() => {
    const m = map.current
    if (!mapReady || !m) return
    const before = m.getLayer('transit-lines-layer') ? 'transit-lines-layer' : undefined
    m.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    m.addLayer({ id: FILL, type: 'fill', source: SOURCE, layout: { visibility: 'none' },
      paint: { 'fill-color': HUB_COLOR, 'fill-opacity': 0.10 } }, before)
    m.addLayer({ id: BORDER, type: 'line', source: SOURCE, layout: { visibility: 'none' },
      paint: { 'line-color': HUB_COLOR, 'line-width': 3, 'line-opacity': 0.9 } }, before)

    const onClick = e => {
      if (m.queryRenderedFeatures(e.point, { layers: ['transit-stops-layer'] }).length) return
      const hub = hubsRef.current.find(h => h.id === e.features[0]?.properties.id)
      if (hub) select({ id: hub.id, lngLat: e.lngLat })
    }
    const pointer = on => () => { m.getCanvas().style.cursor = on ? 'pointer' : '' }
    const enter = pointer(true), leave = pointer(false)
    m.on('click', FILL, onClick)
    m.on('mouseenter', FILL, enter)
    m.on('mouseleave', FILL, leave)
    return () => {
      try {
        m.off('click', FILL, onClick)
        m.off('mouseenter', FILL, enter)
        m.off('mouseleave', FILL, leave)
        for (const id of [FILL, BORDER]) if (m.getLayer(id)) m.removeLayer(id)
        if (m.getSource(SOURCE)) m.removeSource(SOURCE)
      } catch { /* the map was already removed */ }
    }
  }, [map, mapReady])

  // Circles follow the hubs (and so the slider and the toggled lines)
  useEffect(() => {
    hubsRef.current = hubs
    map.current?.getSource?.(SOURCE)?.setData({
      type: 'FeatureCollection',
      features: hubs.map(h => circleAt(h.coords, h.radiusM, { id: h.id, name: h.name })),
    })
  }, [map, mapReady, hubs])

  useEffect(() => {
    const m = map.current
    if (!mapReady || !m?.getLayer(FILL)) return
    for (const id of [FILL, BORDER]) m.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
  }, [map, mapReady, visible])
}
