import { MAP_MODES } from '../../config/constants.js'
import DistributionIcon from '../shared/DistributionIcon.jsx'
import { formatMetricDist } from '../../utils/data/format.js'
import { CountStat } from '../shared/Breakdown.jsx'

export default function HeatmapSettings({ heatmapCellM, heatmapOpacity, heatmapOpen, heatmapTX, heatmapTY, inRange, mapMode, result, setHeatmapCellM, setHeatmapOpacity, setHeatmapOpen, setHeatmapTX, setHeatmapTY, setLightbox }) {
  return (
    <div className="sp-section collapsible-section">
      <div className="collapsible-header" onClick={() => setHeatmapOpen(o => !o)} style={{marginBottom: heatmapOpen ? '6px' : 0}}>
        <span className="collapsible-chevron">{heatmapOpen ? '▾' : '▸'}</span>
        <span className="collapsible-title">Heatmap Settings</span>
        <span style={{flex:1}}/>
        {(mapMode === MAP_MODES.MAP ? result.grid.max : inRange.maxPerStop) > 0 && (
          <button className="dp-chart-btn dp-chart-btn--header"
            title={`Distribution of pins per ${mapMode === MAP_MODES.MAP ? 'cell' : 'stop'}`}
            aria-label={`Distribution of pins per ${mapMode === MAP_MODES.MAP ? 'cell' : 'stop'}`}
            onClick={e => {
              e.stopPropagation()
              setLightbox({ mode: 'chart', kind: mapMode === MAP_MODES.MAP ? 'maxCell' : 'maxStop', histogramOnly: true })
            }}>
            <DistributionIcon size={13} />
          </button>
        )}
      </div>
      {heatmapOpen && <>
      {mapMode === MAP_MODES.MAP && <>
      <div className="sp-label">Cell size</div>
      <div className="slider-row">
        <input type="range" min={250} max={2500} step={50} value={heatmapCellM}
          style={{'--pct':`${((heatmapCellM - 250) / (2500 - 250)) * 100}%`}}
          onChange={e => setHeatmapCellM(Number(e.target.value))}
          className="slider" />
        <span className="slider-val">{formatMetricDist(heatmapCellM)}</span>
      </div>
      <div className="sp-label" style={{marginTop:'6px'}}>Opacity</div>
      <div className="slider-row">
        <input type="range" min={5} max={80} step={1} value={Math.round(heatmapOpacity * 100)}
          style={{'--pct':`${((heatmapOpacity * 100 - 5) / (80 - 5)) * 100}%`}}
          onChange={e => setHeatmapOpacity(Number(e.target.value) / 100)}
          className="slider" />
        <span className="slider-val">{Math.round(heatmapOpacity * 100)}%</span>
      </div>
      <div className="sp-label" style={{marginTop:'6px'}}>Translation</div>
      <div className="heatmap-trans-row">
        <div className="slider-row" style={{flex:1,minWidth:0}}>
          <span className="heatmap-trans-lbl">X</span>
          <input type="range" min={0} max={100} step={1} value={Math.round(heatmapTX * 100)}
            style={{'--pct':`${heatmapTX * 100}%`}}
            onChange={e => setHeatmapTX(Number(e.target.value) / 100)}
            className="slider" />
        </div>
        <div className="slider-row" style={{flex:1,minWidth:0}}>
          <span className="heatmap-trans-lbl">Y</span>
          <input type="range" min={0} max={100} step={1} value={Math.round(heatmapTY * 100)}
            style={{'--pct':`${heatmapTY * 100}%`}}
            onChange={e => setHeatmapTY(Number(e.target.value) / 100)}
            className="slider" />
        </div>
      </div>
      </>}
      {mapMode === MAP_MODES.MAP
        ? <CountStat count={result.grid.max} label="max pins per cell" />
        : <CountStat count={inRange.maxPerStop} label="max pins per stop" />}
      </>}
    </div>
  )
}
