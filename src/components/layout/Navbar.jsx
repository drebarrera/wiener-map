// ── Navbar ────────────────────────────────────────────────────────────────────
// Top navigation bar: app title/logo, POI address search + Save button,
// and the OSM / Import / Export / Capture / Help action buttons.

import GeoSearch from '../map/GeoSearch.jsx'
import WienLogo from '../shared/WienLogo.jsx'

export default function Navbar({
  poiGeoSearchRef,
  onPoiSelect,
  onPoiClear,
  pendingPoi,
  onSavePin,
  onHelp,
  onExport,
  onImport,
  onOverpass,
  onScreenshot,
  overpassSearching,
  importing,
  exporting,
}) {
  return (
    <nav className="navbar">
      <div className="welcome-title-row nav-title-main" style={{display:'flex', flexDirection:'row', alignItems:'center', justifyContent:'center'}}>
        <WienLogo />
        <span>Wien Social Data Map</span>
      </div>

      <div className="poi-search-wrap" ref={poiGeoSearchRef}>
        <GeoSearch
          placeholder="Drop a pin anywhere..."
          icon="&#128205;"
          iconColor="#6366f1"
          onSelect={onPoiSelect}
          onClear={onPoiClear}
          onRegisterClear={fn => { poiGeoSearchRef.current = { _clear: fn } }}
        />
        <button
          className={`save-pin-btn${pendingPoi ? ' active' : ''}`}
          onClick={onSavePin}
          disabled={!pendingPoi}
          title="Save this pin"
        >
          Save
        </button>
      </div>

      <div className="nav-actions nav-actions-btns">
        <button className="nav-btn overpass-btn" title="Overpass Query" onClick={onOverpass}>
          <span style={{fontSize:'11px', fontWeight:600, letterSpacing:'0.03em', color: overpassSearching ? '#334155' : '#64748b', marginRight:'3px'}}>OSM</span>
          {overpassSearching
            ? <span className="overpass-spinner" />
            : <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#94a3b8">
                <path d="M19.57,21.54l-6.4-6.4q-0.74,0.54-1.7,0.87T9.39,16.33q-2.85,0-4.84-1.99T2.56,9.5T4.55,4.66T9.39,2.67t4.84,1.99T16.21,9.5q0,1.13-0.32,2.08t-0.87,1.68l6.41,6.43l-1.87,1.85ZM9.39,13.67q1.75,0 2.96-1.21T13.56,9.5T12.35,6.54T9.39,5.33T6.43,6.54T5.21,9.5t1.21,2.96t2.96,1.21Z"/>
              </svg>
          }
        </button>
        <button className="nav-btn import-btn" onClick={onImport} disabled={importing}>
          Import
          {importing && <span className="overpass-spinner" />}
        </button>
        <button className="nav-btn import-btn" onClick={onExport} disabled={exporting}>
          Export
          {exporting && <span className="overpass-spinner" />}
        </button>
        <button className="nav-btn screenshot-btn" onClick={onScreenshot} title="Capture">
          Capture
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="14px" width="14px" fill="currentColor" style={{display:'block'}}>
            <path d="M12,17.61q1.92,0 3.27-1.34T16.61,13T15.27,9.73T12,8.39T8.73,9.73T7.39,13t1.34,3.27T12,17.61Zm0-2.37q-0.95,0-1.6-0.65T9.75,13t0.65-1.6T12,10.75t1.6,0.65T14.25,13T13.6,14.6T12,15.25ZM4.17,21.48q-1.11,0-1.88-0.77T1.52,18.83V7.17q0-1.11 0.77-1.88T4.17,4.52H6.9l2.05-2h6.11l2.05,2h2.73q1.11,0 1.88,0.77t0.77,1.88V18.83q0,1.11-0.77,1.88t-1.88,0.77H4.17Zm0-2.65H19.83V7.17H15.99l-1.98-2H10.03l-2.07,2H4.17V18.83ZM12,13Z"/>
          </svg>
        </button>
        <button className="nav-btn help-btn" onClick={onHelp}>
          Help <span className="help-btn-icon">?</span>
        </button>
      </div>
    </nav>
  )
}
