// The counts behind the network view's colors (pins in range and walking reach per stop),
// worked out again for the view's own settings: its lines, its Transit Hubs, and the stations
// it has taken out of service. It is the app's own calculation (routes, hubs, then the metrics
// engine), run on the data with the outages cut, so the figures agree with what the app shows
// whenever nothing differs.
//
// Pure functions only: no React, no map.

import { createEngine } from '../runtime/engine.js'
import { buildStops } from '../analysis/reach.js'
import { computeStopRoutes } from './routes.js'
import { extendThroughHubs, combineOrigins } from './transmission.js'
import { computeHubs } from './hubs.js'
import { cutLines } from './outages.js'

// rawData: { stopData, lineData }
// inputs: { places, districts, stopLines, settings, origins: [{ id, coords }], multiOrigin }
// view: { disabledLines, downStops, downHops, unlinked, hubsOn, hubMin }
// Returns the engine's result, or null when there is nothing to count with.
export function networkMetrics({ rawData, inputs, view }) {
  if (!rawData || !inputs?.settings) return null
  const { places = [], districts = [], stopLines, settings, origins = [], multiOrigin = false } = inputs
  const { disabledLines, downStops, downHops = new Set(), unlinked = [], hubsOn, hubMin } = view
  const { stopData, lineData } = cutLines(rawData, downStops, downHops)

  const hubs = hubsOn ? computeHubs({ lineData: rawData.lineData, stopData: rawData.stopData, hubMin, disabledLines, downStops, downHops, unlinked }) : []
  const perOrigin = origins.map(o => {
    const routes = computeStopRoutes(stopData, lineData, o.coords)
    return hubsOn
      ? extendThroughHubs({ stopResults: routes, stopData, lineData, hubs, disabledLines, origin: o.coords, maxMin: settings.timeBudget })
      : routes
  })
  const engine = createEngine()
  engine.update({
    places, districts,
    stops: buildStops(stopData, stopLines),
    stopResults: combineOrigins(perOrigin.length ? perOrigin : [{}]),
    originResults: multiOrigin ? origins.map((o, i) => ({ id: o.id, stopResults: perOrigin[i] })) : null,
  })
  return engine.run({ ...settings, disabledLines })
}
