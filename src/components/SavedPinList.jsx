// ── SavedPinList ──────────────────────────────────────────────────────────────
// Left-panel section showing the list of saved pins with:
//   - metadata filter controls (key/value dropdowns, combinators)
//   - per-pin rows: label, OSM data tooltip, link icon, expand toggle
//   - expanded pin editor: rename, link, color picker, delete
//   - highlight state for the pin most recently scrolled-to from a map click
//
// Scroll-to and highlight are driven by scrollToPinId / highlightPinId from App
// (via the useEffect in App that sets them). pinListRef is attached here so the
// parent effect can querySelector into this list.

import { useState } from 'react'
import InfoTip from './InfoTip.jsx'
import { PIN_COLORS } from '../constants.jsx'

const ChevronUp = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="currentColor">
    <path d="M8.9,20.45L7.05,18.6L12,13.65l4.95,4.95L15.1,20.45L12,17.35l-3.1,3.1ZM12,10.35L7.05,5.4L8.9,3.55L12,6.65l3.1-3.1L16.95,5.4L12,10.35Z"/>
  </svg>
)
const ChevronDown = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="currentColor">
    <path d="M12,21.45L7.01,16.46l1.9-1.89L12,17.66l3.09-3.09l1.9,1.89L12,21.45ZM8.91,9.49L7.01,7.6L12,2.61L16.99,7.6l-1.9,1.89L12,6.4L8.91,9.49Z"/>
  </svg>
)

const TOOLTIPS_SAVED_PINS = 'Apartments or locations saved for comparison. Click a pin name to fly to it. Use the chevron to edit name, link, and color.'

export default function SavedPinList({
  savedPins,
  pinFilters,
  setPinFilters,
  pinPassesFilters,
  pinListRef,
  highlightPinId,
  expandedPinId,
  setExpandedPinId,
  savedOsmTooltipId,
  setSavedOsmTooltipId,
  savedPinsOpen,
  setSavedPinsOpen,
  onFlyTo,
  onRename,
  onLink,
  onColor,
  onDelete,
}) {
  const [pinFilterOpen, setPinFilterOpen] = useState(false)

  const metaKeys = [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
  const metaValues = key => [...new Set(savedPins.flatMap(p => p.metadata && p.metadata[key] != null && p.metadata[key] !== '' ? [String(p.metadata[key])] : []))].sort()

  const visiblePins = savedPins.filter(pin => pinPassesFilters(pin, pinFilters))

  return (
    <div className="sp-section mobile-full">
      <div
        className="collapsible-header sp-label"
        onClick={() => setSavedPinsOpen(o => !o)}
        style={{ cursor: 'pointer', marginBottom: '4px' }}
      >
        <span className="collapsible-chevron">{savedPinsOpen ? '▾' : '▸'}</span>
        <span>&#128205; Saved pins</span>
        <InfoTip text={TOOLTIPS_SAVED_PINS} />
      </div>

      {savedPinsOpen && (
        <>
          {/* ── Metadata filters ── */}
          {metaKeys.length > 0 && (
            <div className="pin-filter-section">
              <div className="pin-filter-header" onClick={() => setPinFilterOpen(o => !o)} style={{ cursor: 'pointer' }}>
                <span className="pin-filter-title">
                  <span className="pin-filter-chevron">
                    {pinFilterOpen ? <ChevronUp /> : <ChevronDown />}
                  </span>
                  Filter by
                </span>
                {pinFilters.length > 0 && (
                  <button
                    className="pin-filter-clear-all"
                    onClick={e => { e.stopPropagation(); setPinFilters([]) }}
                  >
                    clear all
                  </button>
                )}
              </div>

              {pinFilterOpen && (
                <>
                  {pinFilters.map((f, fi) => (
                    <div key={fi} className="pin-filter-row">
                      <select
                        className="pin-filter-combinator"
                        value={f.combinator || '&'}
                        onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? { ...x, combinator: e.target.value } : x))}
                      >
                        <option value="&">&</option>
                        <option value="|">|</option>
                        <option value="&!">&!</option>
                        <option value="|!">|!</option>
                      </select>
                      <select
                        className="pin-filter-select"
                        value={f.key}
                        onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? { combinator: x.combinator || '&', key: e.target.value, value: '' } : x))}
                      >
                        <option value="">— key —</option>
                        {metaKeys.map(k => <option key={k} value={k}>{k}</option>)}
                      </select>
                      {f.key && (
                        <select
                          className="pin-filter-select"
                          value={f.value}
                          onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? { ...x, value: e.target.value } : x))}
                        >
                          <option value="">— any —</option>
                          {metaValues(f.key).map(v => <option key={v} value={v}>{v}</option>)}
                        </select>
                      )}
                      <button className="pin-filter-remove" onClick={() => setPinFilters(prev => prev.filter((_, i) => i !== fi))}>✕</button>
                    </div>
                  ))}
                  <button
                    className="pin-filter-add"
                    onClick={() => setPinFilters(prev => [...prev, { combinator: '&', key: '', value: '' }])}
                  >
                    + Add filter
                  </button>
                </>
              )}
            </div>
          )}

          {/* ── Pin list ── */}
          <div className="saved-pins-list" ref={pinListRef}>
            {visiblePins.map(pin => {
              const c = PIN_COLORS.find(x => x.id === pin.colorId) || PIN_COLORS[0]
              const isExpanded = expandedPinId === pin.id
              const isOsmOpen = savedOsmTooltipId === pin.id

              return (
                <div
                  key={pin.id}
                  data-pin-id={pin.id}
                  className={`saved-pin-entry${highlightPinId === pin.id ? ' pin-highlight' : ''}`}
                >
                  <div className="saved-pin-row">
                    <span className="saved-pin-dot" style={{ color: c.fill }}>&#9679;</span>
                    <span
                      className="saved-pin-label"
                      onClick={() => onFlyTo(pin.coords)}
                    >
                      {pin.name || pin.label.split(',')[0]}
                    </span>

                    {pin.metadata && (
                      <button
                        className="pin-data-btn"
                        title="View OSM data"
                        onClick={() => setSavedOsmTooltipId(isOsmOpen ? null : pin.id)}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor">
                          <path d="M6,13.86h8v-2H6v2Zm0-3H18v-2H6v2Zm0-3H18v-2H6v2Zm6,14.62L9.11,18.21H4.17q-1.11,0-1.88-0.77T1.52,15.56V4.17q0-1.11 0.77-1.88T4.17,1.52H19.83q1.11,0 1.88,0.77t0.77,1.88V15.56q0,1.11-0.77,1.88t-1.88,0.77H14.87L12,22.48Zm0-4.74l1.47-2.16h6.37V4.16H4.16V15.58h6.37L12,17.74Zm0-7.88Z"/>
                        </svg>
                      </button>
                    )}

                    {pin.link && (
                      <a
                        href={pin.link.startsWith('http') ? pin.link : 'https://' + pin.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pin-link-icon"
                        title={pin.link}
                        onClick={e => e.stopPropagation()}
                      >
                        &#8599;
                      </a>
                    )}

                    <button
                      className={`pin-toggle-btn${isExpanded ? ' open' : ''}`}
                      onClick={() => setExpandedPinId(isExpanded ? null : pin.id)}
                      title={isExpanded ? 'Collapse' : 'Edit pin'}
                    >
                      {isExpanded ? '▼' : '▶'}
                    </button>
                  </div>

                  {/* OSM tag data */}
                  {isOsmOpen && pin.metadata && (
                    <div className="overpass-data-box">
                      <div className="overpass-data-title">
                        OSM {pin.osmType} · <a
                          href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#60a5fa', fontSize: '10px' }}
                        >
                          view &#8599;
                        </a>
                      </div>
                      {Object.entries(pin.metadata).length === 0
                        ? <div style={{ color: '#475569', fontSize: '10px' }}>No tags</div>
                        : Object.entries(pin.metadata).map(([k, v]) => (
                          <div key={k} className="overpass-tag-row">
                            <span className="overpass-tag-key">{k}</span>
                            <span className="overpass-tag-val">{v}</span>
                          </div>
                        ))
                      }
                    </div>
                  )}

                  {/* Expanded editor */}
                  {isExpanded && (
                    <div className="pin-editor">
                      <input
                        className="pin-name-input"
                        value={pin.name || ''}
                        placeholder="Rename pin..."
                        autoFocus
                        onChange={e => onRename(pin.id, e.target.value)}
                      />
                      <input
                        className="pin-name-input"
                        value={pin.link || ''}
                        placeholder="Add a link (optional)..."
                        onChange={e => onLink(pin.id, e.target.value)}
                      />
                      <div className="pin-editor-footer">
                        <div className="pin-color-row">
                          {PIN_COLORS.map(col => (
                            <button
                              key={col.id}
                              className={`color-swatch${pin.colorId === col.id ? ' selected' : ''}`}
                              style={{ background: col.fill, borderColor: pin.colorId === col.id ? '#fff' : col.fill }}
                              title={col.label}
                              onClick={() => onColor(pin.id, col.id)}
                            />
                          ))}
                        </div>
                        <button className="pin-delete-btn" onClick={() => onDelete(pin.id)} title="Delete pin">
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="#e3e3e3">
                            <path d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z"/>
                          </svg>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
