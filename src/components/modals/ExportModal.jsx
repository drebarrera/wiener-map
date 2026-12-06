// ── ExportModal ───────────────────────────────────────────────────────────────
// The export lightbox with two views:
//   Export Session - the pins and district marks, as before (default)
//   Export Summary - the app's metrics as JSON, for the current mode

import { useState } from 'react'
import ExportMetaSelector from './ExportMetaSelector.jsx'
import { buildSessionExport } from '../../utils/data/buildSessionExport.js'
import { stringifyCompact } from '../../utils/data/stringifyCompact.js'
import { summaryOptions, SUMMARY_METRICS, COLOR_EXPORT_KEY } from '../../metrics/export/summary.js'
import { saveTextFile, datedName } from '../../utils/dom/download.js'
import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'

function MetricPicker({ options, selected, setSelected, open, setOpen }) {
  return (
    <div className="op-district-callout" style={{ marginBottom: '10px' }}>
      <button className="op-callout-toggle" onClick={() => setOpen(v => !v)}>
        <span>Metrics · {options.filter(o => selected.has(o.id)).length} of {options.length}</span>
        {open ? <ChevronCollapse style={{ marginLeft: 'auto', flexShrink: 0 }} />
              : <ChevronExpand style={{ marginLeft: 'auto', flexShrink: 0 }} />}
      </button>
      {open && (
        <div className="op-callout-body">
          <div className="op-callout-panel-label" style={{ paddingTop: '10px' }}>
            Metrics available in the current mode. OSM results are not included.
          </div>
          {options.map(({ id, label }) => (
            <label key={id} className="export-check">
              <input type="checkbox" checked={selected.has(id)}
                onChange={() => setSelected(prev => {
                  const next = new Set(prev)
                  next.has(id) ? next.delete(id) : next.add(id)
                  return next
                })} />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ExportModal({
  setLightbox, savedPins, sentiment, isPinVisible, exportMetaKeys, setExportMetaKeys,
  exportNoMeta, setExportNoMeta, exportMetaCalloutOpen, setExportMetaCalloutOpen, summaryContext, onExportSummary,
}) {
  const [view, setView] = useState('session')
  const [unchecked, setUnchecked] = useState(() => new Set(Object.entries(SUMMARY_METRICS).filter(([, m]) => m.off).map(([id]) => id)))     // metrics switched off; default is all on except the large ones
  const [metricsOpen, setMetricsOpen] = useState(true)
  const [summaryKeys, setSummaryKeys] = useState([])              // empty = all metadata keys
  const [summaryKeysOpen, setSummaryKeysOpen] = useState(false)
  const [summaryNoMeta, setSummaryNoMeta] = useState(false)       // export with no metadata at all

  const allMetaKeys = [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
  // The summary can also break counts down by pin color (unless a metadata key already has that name)
  const summaryMetaKeys = allMetaKeys.some(k => k.toLowerCase() === 'color')
    ? allMetaKeys : [...allMetaKeys, COLOR_EXPORT_KEY].sort()
  const close = () => setLightbox(null)

  let json = '', filteredOut = 0, pickers, options = [], selected = new Set()
  if (view === 'session') {
    const session = buildSessionExport({ savedPins, sentiment, isPinVisible, metaKeys: exportMetaKeys, noMetadata: exportNoMeta })
    json = stringifyCompact(session)
    filteredOut = savedPins.length - session.savedPins.length
    pickers = (
      <ExportMetaSelector allKeys={allMetaKeys} selectedKeys={exportMetaKeys}
        setSelectedKeys={setExportMetaKeys} open={exportMetaCalloutOpen} setOpen={setExportMetaCalloutOpen}
        none={exportNoMeta} setNone={setExportNoMeta} />
    )
  } else {
    const { mapMode, heatmapOn } = summaryContext
    options = summaryOptions(mapMode, heatmapOn)
    selected = new Set(options.filter(o => !unchecked.has(o.id)).map(o => o.id))
    pickers = (
      <>
        <MetricPicker options={options} selected={selected} open={metricsOpen} setOpen={setMetricsOpen}
          setSelected={update => setUnchecked(() => {
            const next = update(selected)
            return new Set(options.filter(o => !next.has(o.id)).map(o => o.id))
          })} />
        <ExportMetaSelector allKeys={summaryMetaKeys} selectedKeys={summaryKeys}
          setSelectedKeys={setSummaryKeys} open={summaryKeysOpen} setOpen={setSummaryKeysOpen}
          none={summaryNoMeta} setNone={setSummaryNoMeta} />
      </>
    )
  }

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className="lightbox">
        <div className="lightbox-header">
          <span>Export</span>
          <button className="lightbox-close" onClick={close}>&#10005;</button>
        </div>
        <div className="export-tabs" role="group" aria-label="Export type">
          {[['session', 'Export Session'], ['summary', 'Export Summary']].map(([id, label]) => (
            <button key={id} className={`export-tab${view === id ? ' active' : ''}`}
              aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
        <p className="lightbox-desc">
          {view === 'session'
            ? 'Copy the JSON below to save your pins and district selections.'
            : 'Choose the metrics and metadata keys, then export. The summary covers the current mode and settings, and is prepared in the background. Pins hidden by the Legend or Filter by are left out, as in the counts.'}
        </p>
        {pickers}
        {view === 'session' && (
          <textarea className="lightbox-textarea" value={json} readOnly spellCheck={false} onChange={() => {}} />
        )}
        <div className="lightbox-actions">
          {view === 'session'
            ? <>
                <button className="lightbox-btn primary" onClick={() => navigator.clipboard?.writeText(json)}>Copy to clipboard</button>
                <button className="lightbox-btn" onClick={() => saveTextFile(datedName('wien-session'), json)}>Save to computer</button>
              </>
            : <button className="lightbox-btn primary" disabled={!summaryContext.ready || selected.size === 0}
                onClick={() => {
                  const keys = summaryKeys.filter(k => k !== '')
                  onExportSummary({ metrics: [...selected], keys: summaryNoMeta ? [] : keys.length ? keys : summaryMetaKeys })
                }}>Export</button>}
          <button className="lightbox-btn" onClick={close}>Close</button>
        </div>
        {filteredOut > 0 && (
          <div className="export-warning" role="status">
            {filteredOut} pin{filteredOut !== 1 ? 's' : ''} filtered out
          </div>
        )}
      </div>
    </div>
  )
}
