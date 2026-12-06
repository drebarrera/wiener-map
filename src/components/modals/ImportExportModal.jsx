// ── ImportExportModal ─────────────────────────────────────────────────────────
// The import lightbox: an editable textarea, a "Load demo data" shortcut and an
// Import button. (Export has its own modal, ExportModal.)
//
// Props:
//   lightbox         - { mode: 'import', text: string }
//   setLightbox      - setter
//   onImport(text)   - called with raw import text when user confirms

export default function ImportExportModal({ lightbox, setLightbox, onImport }) {
  if (lightbox?.mode !== 'import') return null

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
      <div className="lightbox">
        <div className="lightbox-header">
          <span>Import Session</span>
          <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
        </div>
        <p className="lightbox-desc">
          Paste a previously exported JSON to restore your session. Add "integration": "update" to merge with the current map rather than replace it.
        </p>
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
      </div>
    </div>
  )
}
