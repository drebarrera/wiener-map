// MODE, heatmap and pin toggles, district legend, line badges and the Breakdown Metric.
import DistrictLegend from "../shared/DistrictLegend.jsx"
import LineToggles from "./LineToggles.jsx"
import { TOOLTIPS } from '../../config/tooltips.js'
import InfoTip from '../shared/InfoTip.jsx'
import { MAP_MODES } from '../../config/constants.js'
import { CountStat } from '../shared/Breakdown.jsx'
import HeatScale from '../shared/HeatScale.jsx'

export default function ModeSection({ heatLegend, maxMapOn, setMaxMapOn, breakdownKey, breakdownKeys, disabledLines, heatmapOn, legendFilter, mapMode, pinsVisible, rawData, result, rowsFor, setBreakdownKey, setDisabledLines, setHeatmapOn, setLegendFilter, setMapMode, setPinsVisible }) {
  return (
    <div className="sp-section mode-section">
      <div className="sp-label">
        MODE
        <InfoTip text={TOOLTIPS.mode} />
      </div>
      <select className="mode-select" value={mapMode} onChange={e => setMapMode(e.target.value)}>
        <option value={MAP_MODES.MAP}>{MAP_MODES.MAP}</option>
        <option value={MAP_MODES.TRANSPORTATION}>{MAP_MODES.TRANSPORTATION}</option>
        <option value={MAP_MODES.TRANSMISSION}>{MAP_MODES.TRANSMISSION}</option>
      </select>
      <div className="heatmap-toggle-row" style={{ flexWrap: 'wrap' }}>
        <button
          className={`heatmap-toggle-btn${heatmapOn ? ' heatmap-on' : ' heatmap-off'}`}
          onClick={() => { setMaxMapOn(false); setHeatmapOn(v => !v) }}
          title={heatmapOn ? 'Turn off heatmap' : 'Show pin density heatmap'}
        >Heatmap</button>
        {mapMode !== MAP_MODES.MAP && (
          <button
            className={`heatmap-toggle-btn${maxMapOn ? ' heatmap-on' : ' heatmap-off'}`}
            onClick={() => { setHeatmapOn(false); setMaxMapOn(v => !v) }}
            title={maxMapOn ? 'Turn off Max-Map' : 'Color the stops by the Breakdown Metric value with the most pins in range'}
          >Max-Map</button>
        )}
        <button
          className={`heatmap-toggle-btn${pinsVisible ? ' heatmap-off' : ' heatmap-on'}`}
          onClick={() => setPinsVisible(v => !v)}
          title={pinsVisible ? 'Hide all pins on the map' : 'Show all pins on the map'}
        >Hide Pins</button>
      </div>
      <div className="sp-label" style={{marginTop:'2px'}}>
        Legend
        <InfoTip text={TOOLTIPS.legend} />
      </div>
      <DistrictLegend legendFilter={legendFilter} setLegendFilter={setLegendFilter} />
      {heatmapOn && heatLegend && <HeatScale title={`Heatmap (${heatLegend.label})`} max={heatLegend.max} />}

      {mapMode !== MAP_MODES.MAP && (
        <LineToggles rawData={rawData} disabledLines={disabledLines} setDisabledLines={setDisabledLines} />
      )}

      <div className="sp-label" style={{marginTop:'6px'}}>
        Breakdown Metric
        <InfoTip text={TOOLTIPS.breakdown} />
      </div>
      <select className="mode-select breakdown-select" aria-label="Breakdown Metric"
        value={breakdownKey === null ? 'color' : `key:${breakdownKey}`}
        onChange={e => setBreakdownKey(e.target.value === 'color' ? null : e.target.value.slice(4))}>
        <option value="color">COLOR</option>
        {breakdownKeys.map(k => <option key={k} value={`key:${k}`}>{k}</option>)}
      </select>
      <CountStat count={result.visibleSaved.length} label="total pins" rows={rowsFor(result.visibleSaved)} />
    </div>
  )
}
