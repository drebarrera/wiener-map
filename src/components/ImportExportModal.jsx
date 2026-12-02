// ── ImportExportModal ─────────────────────────────────────────────────────────
// Shared overlay for import and export lightbox modes.
//   - export: read-only textarea showing pre-built JSON (exportJson is computed by LightboxRouter
//             and passed in, along with the metadata key selector)
//   - import: editable textarea, "Load demo data" shortcut, Import button
//
// Props:
//   lightbox         - { mode: 'export'|'import', text: string }
//   setLightbox      - setter
//   onImport(text)   - called with raw import text when user confirms
//   exportJson       - pre-built JSON string (export mode only)
//   exportMetaSlot   - optional JSX rendered above the textarea in export mode
//                      (the ExportMetaSelector callout, supplied by LightboxRouter)

export default function ImportExportModal({ lightbox, setLightbox, onImport, exportJson, exportMetaSlot, filteredOut }) {
  if (lightbox?.mode !== 'export' && lightbox?.mode !== 'import') return null
  const isExport = lightbox.mode === 'export'

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
      <div className="lightbox">
        <div className="lightbox-header">
          <span>{isExport ? 'Export Session' : 'Import Session'}</span>
          <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
        </div>
        <p className="lightbox-desc">
          {isExport
            ? 'Copy the JSON below to save your pins and district selections.'
            : 'Paste a previously exported JSON to restore your session. Add "integration": "update" to merge with the current map rather than replace it.'}
        </p>

        {isExport ? (
          <>
            {exportMetaSlot}
            <textarea className="lightbox-textarea" value={exportJson} readOnly spellCheck={false} onChange={() => {}} />
            <div className="lightbox-actions">
              <button className="lightbox-btn primary" onClick={() => navigator.clipboard?.writeText(exportJson)}>Copy to clipboard</button>
              <button className="lightbox-btn" onClick={() => setLightbox(null)}>Close</button>
            </div>
            {filteredOut > 0 && (
              <div className="export-warning" role="status">
                {filteredOut} pin{filteredOut !== 1 ? 's' : ''} filtered out
              </div>
            )}
          </>
        ) : (
          <>
            <textarea className="lightbox-textarea"
              value={lightbox.text}
              onChange={e => setLightbox(lb => ({ ...lb, text: e.target.value }))}
              spellCheck={false} />
            <div className="lightbox-actions">
              <button className="lightbox-btn" onClick={async () => {
                const r = await fetch('/demo.json'); const txt = await r.text()
                setLightbox(lb => ({ ...lb, text: txt }))
              }}>Load demo data</button>
              <button className="lightbox-btn primary" onClick={() => onImport(lightbox.text)}>Import</button>
              <button className="lightbox-btn" onClick={() => setLightbox(null)}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
