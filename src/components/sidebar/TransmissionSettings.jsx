import { TransmissionToggles, OriginsStat } from './TransmissionToggles.jsx'
import { TOOLTIPS } from '../../config/tooltips.js'
import InfoTip from '../shared/InfoTip.jsx'
import { DEFAULT_DEST, MAX_RANGE_MIN } from '../../config/constants.js'
import GeoSearch from '../map/GeoSearch.jsx'
import HubsControl from './HubsControl.jsx'
import NetworkButton from '../shared/NetworkButton.jsx'
import { CountStat } from '../shared/Breakdown.jsx'

export default function TransmissionSettings({ rawData, setLightbox, breakdownKey, changeHubMin, dest, hubMin, hubs, hubsOn, hubsVisible, map, metricColorOfPin, multiOrigin, originPins, osmStat, result, rowsFor, setDest, setHubsVisible, setMultiOrigin, scrollToPin, setTimeBudget, setTransmissionOpen, timeBudget, toggleHubs, toggleOriginPin, transmissionOpen }) {
  const pct = ((timeBudget - 5) / (MAX_RANGE_MIN - 5) * 100).toFixed(1)   // slider fill

  return (
    <div className="sp-section collapsible-section">
      <div className="collapsible-header" onClick={() => setTransmissionOpen(o => !o)} style={{marginBottom: transmissionOpen ? '6px' : 0}}>
        <span className="collapsible-chevron">{transmissionOpen ? '▾' : '▸'}</span>
        <span className="collapsible-title">Transmission Settings</span>
        <span style={{flex:1}}/>
        {rawData && <NetworkButton onOpen={() => setLightbox({ mode: 'network' })} />}
      </div>
      {transmissionOpen && <>
      <TransmissionToggles multiOn={multiOrigin} onMulti={() => setMultiOrigin(v => !v)}
        hubsOn={hubsOn} onHubs={toggleHubs} hubsVisible={hubsVisible} onHubsVisible={setHubsVisible} />
      {multiOrigin
        ? <OriginsStat origins={originPins} metricColorOfPin={metricColorOfPin}
            pinsByOrigin={result.transmission.byOrigin} rowsFor={rowsFor} metric={breakdownKey}
            onToggleOrigin={toggleOriginPin}
            onGoTo={pin => { map.current?.flyTo({ center: pin.coords, zoom: 15, duration: 500 }); scrollToPin(pin.id) }} />
        : <>
            <div className="sp-label" style={{marginTop:'8px'}}>
              <span style={{"fontSize":"14px"}}>&#9873;</span> Origin
              <InfoTip text={TOOLTIPS.destination} />
            </div>
            <GeoSearch placeholder="Set origin..." icon="&#128205;" iconColor="#6366f1"
              onSelect={setDest} initialLabel={DEFAULT_DEST.label} label={dest.label} />
          </>}

      <div className="sp-label" style={{marginTop:'8px'}}>
        <span style={{"fontSize":"14px"}}>⏱</span> Time budget
        <InfoTip text={TOOLTIPS.timeBudget} />
      </div>
      <div className="slider-row">
        <input type="range" min={5} max={MAX_RANGE_MIN} step={1} value={timeBudget}
          style={{'--pct':`${pct}%`}} onChange={e => setTimeBudget(Number(e.target.value))}
          className="slider" />
        <span className="slider-val">{timeBudget} min</span>
      </div>
      {hubsOn && <HubsControl hubMin={hubMin} onChange={changeHubMin} hubCount={hubs.length} />}
      <CountStat count={Object.keys(result.transmission.stopRadius).length} label="stops in range" />
      <CountStat count={result.transmission.pins.length} label="pins in range"
        rows={rowsFor(result.transmission.pins)} />
      {osmStat}
      </>}
    </div>
  )
}
