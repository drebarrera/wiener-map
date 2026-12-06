import { TOOLTIPS } from '../../config/tooltips.js'
import InfoTip from '../shared/InfoTip.jsx'
import LinePanel from './LinePanel.jsx'

export default function LinesSection({ breakdownKey, disabledLines, inRange, metricColors, rawData, resultPlaces, setLightbox, setShowLines, showLines }) {
  return (
    <div className="sp-section mobile-full collapsible-section">
      <div className="collapsible-header" onClick={() => setShowLines(v => !v)} style={{marginBottom: showLines ? '4px' : 0}}>
        <span className="collapsible-chevron">{showLines ? '▾' : '▸'}</span>
        <span className="collapsible-title">Lines</span>
        <span onClick={e => e.stopPropagation()}><InfoTip text={TOOLTIPS.lines} /></span>
        <span style={{flex:1}}/>
        {inRange.pins.length > 0 && (
          <button className="dp-chart-btn dp-chart-btn--header" title="Chart pins per line" aria-label="Chart lines"
            onClick={e => { e.stopPropagation(); setLightbox({ mode: 'chart', kind: 'lines' }) }}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z"/></svg>
          </button>
        )}
      </div>
      {showLines && (
        <LinePanel
          lineData={rawData.lineData}
          linePins={inRange.lines}
          places={resultPlaces}
          metric={breakdownKey}
          colors={metricColors}
          disabledLines={disabledLines}
          onChart={ref => setLightbox({ mode: 'chart', kind: 'line', ref })}
        />
      )}
    </div>
  )
}
