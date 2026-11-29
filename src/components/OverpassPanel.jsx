// ── OverpassPanel ─────────────────────────────────────────────────────────────
// Left-panel section showing OSM Overpass query results:
//   - Query set selector dropdown (when multiple query blocks ran)
//   - Save-all / clear-all row with color picker
//   - Per-result list: name, OSM data tooltip, save-to-pin, delete

import { PIN_COLORS } from '../constants.jsx'

// All query markers share the same grey; this palette mirrors the one in handleOverpassSearch.
const QUERY_COLORS = ['#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8']

export default function OverpassPanel({
  overpassQuerySets,
  activeQueryIdx,
  setActiveQueryIdx,
  overpassTooltipId,
  setOverpassTooltipId,
  overpassColorPickId,
  setOverpassColorPickId,
  saveAllColor,
  setSaveAllColor,
  showSaveAllPicker,
  setShowSaveAllPicker,
  highlightPinId,
  onFlyTo,
  onSave,
  onSaveAll,
  onDelete,
  onClearAll,
}) {
  if (overpassQuerySets.length === 0) return null

  const activeSet = overpassQuerySets[activeQueryIdx] || overpassQuerySets[0]
  const dotColor = QUERY_COLORS[activeQueryIdx % QUERY_COLORS.length]

  return (
    <div className="sp-section mobile-full">
      <div className="sp-label">
        Query Results
        <span style={{color:'#475569',fontWeight:400,textTransform:'none',letterSpacing:'normal',fontSize:'10px',marginLeft:'4px'}}>
          ({activeSet?.pins?.length ?? 0})
        </span>
      </div>

      {overpassQuerySets.length > 1 && (
        <select
          className="overpass-query-select"
          value={activeQueryIdx}
          onChange={e => { setActiveQueryIdx(Number(e.target.value)); setOverpassTooltipId(null); setOverpassColorPickId(null) }}
        >
          {overpassQuerySets.map((qs, i) => (
            <option key={i} value={i}>
              {qs.name} ({qs.pins.length})
            </option>
          ))}
        </select>
      )}

      {(activeSet?.pins?.length ?? 0) > 0 && (
        <div className="osm-saveall-row">
          <div className="osm-saveall-left">
            <div className="osm-color-swatch-btn-wrap">
              <button
                className="osm-color-swatch-btn"
                style={{ background: (PIN_COLORS.find(c => c.id === saveAllColor) || PIN_COLORS[0]).fill }}
                title="Pick color"
                onClick={() => setShowSaveAllPicker(v => !v)}
              />
              {showSaveAllPicker && (
                <div className="osm-color-palette-tooltip">
                  {PIN_COLORS.map(col => (
                    <button key={col.id}
                      className={`color-swatch${saveAllColor === col.id ? ' selected' : ''}`}
                      style={{ background: col.fill, borderColor: saveAllColor === col.id ? '#fff' : col.fill }}
                      title={col.label}
                      onClick={() => { setSaveAllColor(col.id); setShowSaveAllPicker(false) }}
                    />
                  ))}
                </div>
              )}
            </div>
            <button className="osm-saveall-btn osm-saveall-btn--save" title="Save all results"
              onClick={() => { onSaveAll(activeSet.pins, saveAllColor); setShowSaveAllPicker(false) }}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="#4ade80">
                <path d="M9.55,18.45L3.4,12.3l1.89-1.89l4.26,4.26l9.16-9.16L20.6,7.4L9.55,18.45Z"/>
              </svg>
              Save All
            </button>
          </div>
          <button className="osm-saveall-btn osm-saveall-btn--clear" title="Clear all results"
            onClick={() => onClearAll(activeSet.pins)}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="#f87171">
              <path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/>
            </svg>
            Clear All
          </button>
        </div>
      )}

      <div className="saved-pins-list">
        {(activeSet?.pins || []).map(pin => {
          const isTooltipOpen = overpassTooltipId === pin.id
          const isColorOpen = overpassColorPickId === pin.id
          return (
            <div key={pin.id} data-pin-id={pin.id} className={`saved-pin-entry${highlightPinId === pin.id ? ' pin-highlight' : ''}`}>
              <div className="saved-pin-row">
                <span className="saved-pin-dot" style={{color: dotColor}}>&#9679;</span>
                <span className="saved-pin-label"
                  onClick={() => onFlyTo(pin.coords)}>
                  {pin.name}
                </span>
                <button className="pin-data-btn" title="View OSM data"
                  onClick={() => setOverpassTooltipId(isTooltipOpen ? null : pin.id)}>
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor">
                    <path d="M6,13.86h8v-2H6v2Zm0-3H18v-2H6v2Zm0-3H18v-2H6v2Zm6,14.62L9.11,18.21H4.17q-1.11,0-1.88-0.77T1.52,15.56V4.17q0-1.11 0.77-1.88T4.17,1.52H19.83q1.11,0 1.88,0.77t0.77,1.88V15.56q0,1.11-0.77,1.88t-1.88,0.77H14.87L12,22.48Zm0-4.74l1.47-2.16h6.37V4.16H4.16V15.58h6.37L12,17.74Zm0-7.88Z"/>
                  </svg>
                </button>
                <button className="pin-save-op-btn" title="Save pin"
                  onClick={() => setOverpassColorPickId(isColorOpen ? null : pin.id)}>
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor">
                    <path d="M9.55,18.45L3.4,12.3l1.89-1.89l4.26,4.26l9.16-9.16L20.6,7.4L9.55,18.45Z"/>
                  </svg>
                </button>
                <button className="pin-delete-btn" title="Delete"
                  onClick={() => onDelete(pin.id)}>
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor">
                    <path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/>
                  </svg>
                </button>
              </div>

              {isTooltipOpen && (
                <div className="overpass-data-box">
                  <div className="overpass-data-title">
                    OSM {pin.osmType} · <a
                      href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{color:'#60a5fa',fontSize:'10px'}}
                    >view &#8599;</a>
                  </div>
                  {Object.entries(pin.tags).length === 0
                    ? <div style={{color:'#475569',fontSize:'10px'}}>No tags</div>
                    : Object.entries(pin.tags).map(([k, v]) => (
                        <div key={k} className="overpass-tag-row">
                          <span className="overpass-tag-key">{k}</span>
                          <span className="overpass-tag-val">{v}</span>
                        </div>
                      ))
                  }
                </div>
              )}

              {isColorOpen && (
                <div className="pin-editor" style={{paddingTop:'6px'}}>
                  <div style={{fontSize:'10px',color:'#64748b',marginBottom:'2px'}}>Pick a color to save:</div>
                  <div className="pin-color-row">
                    {PIN_COLORS.map(col => (
                      <button key={col.id}
                        className="color-swatch"
                        style={{ background: col.fill, borderColor: col.fill }}
                        title={col.label}
                        onClick={() => onSave(pin, col.id)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
