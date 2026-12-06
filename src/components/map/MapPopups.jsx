import StopPopup from './StopPopup.jsx'
import HubPopup from './HubPopup.jsx'

export default function MapPopups({ breakdownKey, clickedStop, disabledLines, hiddenStopIds, hubMin, hubs, hubsVisible, map, mapMode, mapReady, metricColors, rawData, routeResults, selectedHub, setClickedStop, setSelectedHub, snapshot, timeBudget, transWalkMin }) {
  return (
    <>
      {mapReady && clickedStop && !hiddenStopIds.has(clickedStop.osmId) && (
        <StopPopup
          map={map}
          clickedStop={clickedStop}
          mapMode={mapMode}
          stopResults={routeResults}
          rawData={rawData}
          timeBudget={timeBudget}
          transWalkMin={transWalkMin}
          disabledLines={disabledLines}
          snapshot={snapshot}
          metric={breakdownKey}
          colors={metricColors}
          onSelectStop={setClickedStop}
          onClose={() => setClickedStop(null)}
        />
      )}

      {mapReady && hubsVisible && selectedHub && hubs.find(h => h.id === selectedHub.id) && (
        <HubPopup
          map={map}
          hub={hubs.find(h => h.id === selectedHub.id)}
          lngLat={selectedHub.lngLat}
          hubMin={hubMin}
          rawData={rawData}
          stopResults={routeResults}
          timeBudget={timeBudget}
          disabledLines={disabledLines}
          onSelectStop={setClickedStop}
          onClose={() => setSelectedHub(null)}
        />
      )}
    </>
  )
}
