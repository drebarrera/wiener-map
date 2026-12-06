import { TOOLTIPS } from '../../config/tooltips.js'
import InfoTip from '../shared/InfoTip.jsx'
import { DISTRICT_NAMES } from '../../config/constants.js'
import DistrictPanel from './DistrictPanel.jsx'

export default function DistrictsSection({ breakdownKey, metricColors, result, resultPlaces, sentiment, setLightbox, setSentiment, setShowDistricts, showDistricts }) {
  return (
    <div className="sp-section mobile-full collapsible-section">
      <div className="collapsible-header" onClick={() => setShowDistricts(v => !v)} style={{marginBottom: showDistricts ? '4px' : 0}}>
        <span className="collapsible-chevron">{showDistricts ? '▾' : '▸'}</span>
        <span className="collapsible-title">Districts</span>
        <span onClick={e => e.stopPropagation()}><InfoTip text={TOOLTIPS.districts} /></span>
        <span style={{flex:1}}/>
        {result.visibleSaved.length > 0 && (
          <button className="dp-chart-btn dp-chart-btn--header" title="Chart pins per district" aria-label="Chart districts"
            onClick={e => { e.stopPropagation(); setLightbox({ mode: 'chart', kind: 'districts' }) }}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z"/></svg>
          </button>
        )}
        <button
          className={'dp-selectall-btn dp-selectall-btn--plus' + (Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === 1) ? ' active' : '')}
          title={Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === 1) ? 'Deselect all (+)' : 'Select all (+)'}
          onClick={e => { e.stopPropagation(); const all = Object.keys(DISTRICT_NAMES); if (all.every(k => (sentiment[k] ?? 0) === 1)) setSentiment(Object.fromEntries(all.map(k=>[k,0]))); else setSentiment(Object.fromEntries(all.map(k=>[k,1]))); }}
        >+</button>
        <button
          className={'dp-selectall-btn dp-selectall-btn--minus' + (Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === -1) ? ' active' : '')}
          title={Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === -1) ? 'Deselect all (-)' : 'Select all (-)'}
          onClick={e => { e.stopPropagation(); const all = Object.keys(DISTRICT_NAMES); if (all.every(k => (sentiment[k] ?? 0) === -1)) setSentiment(Object.fromEntries(all.map(k=>[k,0]))); else setSentiment(Object.fromEntries(all.map(k=>[k,-1]))); }}
        >-</button>
      </div>
      {showDistricts && (
        <DistrictPanel
          sentiment={sentiment}
          onChange={(num,val) => setSentiment(p => ({...p,[num]:val}))}
          districtPins={result.districts}
          places={resultPlaces}
          metric={breakdownKey}
          colors={metricColors}
        />
      )}
    </div>
  )
}
