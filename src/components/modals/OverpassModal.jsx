// ── OverpassModal ─────────────────────────────────────────────────────────────
// Lightbox for entering an Overpass QL query:
//   - Collapsible district-filter callout (explains priority tiers)
//   - Inline mini district picker that overrides the main sentiment for this query
//   - Textarea for QL, error display, and Search button
//
// lightboxSentiment / setLightboxSentiment: local override state lives in App
// (needs to persist across lightbox open/close cycles on error)

import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'
import { DISTRICT_NAMES } from '../../config/constants.js'

export default function OverpassModal({
  lightbox,
  setLightbox,
  lightboxSentiment,
  setLightboxSentiment,
  overpassLegendOpen,
  setOverpassLegendOpen,
  onSearch,
}) {
  if (lightbox?.mode !== 'overpass') return null

  const lbKeys = Object.keys(DISTRICT_NAMES)
  const lbAllPlus  = lbKeys.every(k => (lightboxSentiment[k] ?? 0) === 1)
  const lbAllMinus = lbKeys.every(k => (lightboxSentiment[k] ?? 0) === -1)

  return (
    <div
      className="lightbox-overlay"
      onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}
    >
      <div className="lightbox overpass-lightbox">
        <div className="lightbox-header">
          <span>OSM Overpass Query</span>
          <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
        </div>
        <p className="lightbox-desc">
          Enter an Overpass QL query to find OSM points of interest. Paste multiple queries at once by separating them with a{' '}
          <code style={{background:'rgba(255,255,255,0.07)',padding:'1px 4px',borderRadius:'3px',fontSize:'10px'}}># Query Name</code>{' '}
          header line - each runs in sequence and the side panel shows results per named set via a dropdown. Use{' '}
          <code style={{background:'rgba(255,255,255,0.07)',padding:'1px 4px',borderRadius:'3px',fontSize:'10px'}}>{'{{bbox}}'}</code>{' '}
          as a placeholder for the visible map bounds.
        </p>

        {/* ── District Filter Callout ── */}
        <div className="op-district-callout">
          <button className="op-callout-toggle" onClick={() => setOverpassLegendOpen(v => !v)}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor" style={{flexShrink:0}}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
            </svg>
            <span>District filter applies to this query</span>
            {overpassLegendOpen
              ? <ChevronCollapse style={{marginLeft:'auto',flexShrink:0}} />
              : <ChevronExpand style={{marginLeft:'auto',flexShrink:0}} />
            }
          </button>

          {overpassLegendOpen && (
            <div className="op-callout-body">
              <div className="op-legend-rows">
                <div className="op-legend-row">
                  <span className="op-legend-dot op-legend-dot--green"/>
                  <span><strong>Green districts selected</strong> - only those districts are queried; all others are ignored</span>
                </div>
                <div className="op-legend-row">
                  <span className="op-legend-dot op-legend-dot--red"/>
                  <span><strong>Red districts only</strong> - results from those districts are excluded; everything else is included</span>
                </div>
                <div className="op-legend-row">
                  <span className="op-legend-dot op-legend-dot--grey"/>
                  <span><strong>No districts selected</strong> - query area or full map view is used as-is</span>
                </div>
              </div>
              <div className="op-callout-divider"/>
              <div className="op-callout-panel-label">Override districts for this query only:</div>
              <div className="dp-selectall-row">
                <span className="dp-selectall-spacer"/>
                <button
                  className={'dp-selectall-btn dp-selectall-btn--plus' + (lbAllPlus ? ' active' : '')}
                  title={lbAllPlus ? 'Deselect all (+)' : 'Select all (+)'}
                  onClick={() => setLightboxSentiment(Object.fromEntries(lbKeys.map(k => [k, lbAllPlus ? 0 : 1])))}>+</button>
                <span className="dp-selectall-spacer"/>
                <button
                  className={'dp-selectall-btn dp-selectall-btn--minus' + (lbAllMinus ? ' active' : '')}
                  title={lbAllMinus ? 'Deselect all (-)' : 'Select all (-)'}
                  onClick={() => setLightboxSentiment(Object.fromEntries(lbKeys.map(k => [k, lbAllMinus ? 0 : -1])))}>-</button>
              </div>
              <div className="op-district-mini">
                {Object.entries(DISTRICT_NAMES).map(([num, name]) => {
                  const val = lightboxSentiment[num] ?? 0
                  return (
                    <label key={num} className="dp-row" title={name}>
                      <span className="dp-num">{num}</span>
                      <span className="dp-name">{name}</span>
                      <div className="dp-checks">
                        <input type="checkbox" checked={val === 1} onChange={() => setLightboxSentiment(p => ({...p,[num]: p[num]===1?0:1}))} />
                        <span className="dp-plus">+</span>
                        <input type="checkbox" checked={val === -1} onChange={() => setLightboxSentiment(p => ({...p,[num]: p[num]===-1?0:-1}))} />
                        <span className="dp-minus">-</span>
                      </div>
                    </label>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <textarea
          className="lightbox-textarea"
          style={{minHeight:'100px', height:'150px'}}
          value={lightbox.query}
          placeholder="Enter Overpass QL query here..."
          onChange={e => setLightbox(lb => ({ ...lb, query: e.target.value }))}
          spellCheck={false}
        />
        {lightbox.error && <p style={{color:'#f87171',fontSize:'11px',margin:0}}>Error: {lightbox.error}</p>}
        <div className="lightbox-actions">
          <button className="lightbox-btn" onClick={() => setLightbox(null)}>Cancel</button>
          <button
            className="lightbox-btn primary"
            disabled={!lightbox.query?.trim()}
            onClick={() => onSearch(lightbox.query, lightboxSentiment)}
          >
            Search
          </button>
        </div>
      </div>
    </div>
  )
}
