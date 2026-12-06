import { MAX_RANGE_MIN, walkMetres } from '../../config/constants.js'
import { formatMetricDist } from '../../utils/data/format.js'
import { CountStat } from '../shared/Breakdown.jsx'
import NetworkButton from '../shared/NetworkButton.jsx'

export default function TransportationSettings({ rawData, setLightbox, map, osmStat, result, rowsFor, setTransWalkMin, setTransportOpen, transWalkMin, transportOpen }) {
  return (
    <div className="sp-section collapsible-section">
      <div className="collapsible-header" onClick={() => setTransportOpen(o => !o)} style={{marginBottom: transportOpen ? '6px' : 0}}>
        <span className="collapsible-chevron">{transportOpen ? '▾' : '▸'}</span>
        <span className="collapsible-title">Transportation Settings</span>
        <span style={{flex:1}}/>
        {rawData && <NetworkButton onOpen={() => setLightbox({ mode: 'network' })} />}
      </div>
      {transportOpen && <>
      <div className="sp-label" style={{marginTop:'4px'}}>
        Walk radius
      </div>
      <div className="slider-row">
        <input type="range" min={1} max={MAX_RANGE_MIN} step={1} value={transWalkMin}
          style={{'--pct':`${((transWalkMin - 1) / (MAX_RANGE_MIN - 1) * 100).toFixed(1)}%`}}
          className="slider"
          onChange={e => setTransWalkMin(Number(e.target.value))}
          // Stop circles are visible only while this slider is being dragged
          onPointerDown={() => {
            if (map.current) {
              try { map.current.setLayoutProperty('stop-circles-fill','visibility','visible') } catch { /* layer not on the map yet */ }
              try { map.current.setLayoutProperty('stop-circles-border','visibility','visible') } catch { /* layer not on the map yet */ }
            }
          }}
          onPointerUp={() => {
            if (map.current) {
              try { map.current.setLayoutProperty('stop-circles-fill','visibility','none') } catch { /* layer not on the map yet */ }
              try { map.current.setLayoutProperty('stop-circles-border','visibility','none') } catch { /* layer not on the map yet */ }
            }
          }}
        />
        <span className="slider-val">{transWalkMin} min · {formatMetricDist(walkMetres(transWalkMin))}</span>
      </div>
      <CountStat count={result.transportation.pins.length} label="pins in range"
        rows={rowsFor(result.transportation.pins)} />
      {osmStat}
      </>}
    </div>
  )
}
