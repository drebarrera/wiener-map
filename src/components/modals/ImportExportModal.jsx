// ── ImportExportModal ─────────────────────────────────────────────────────────
// The import lightbox: an editable textarea, a "Load demo data" shortcut and an
// Import button, and an Import from computer button that reads a JSON file. (Export has its own modal, ExportModal.)
//
// Props:
//   lightbox         - { mode: 'import', text: string }
//   setLightbox      - setter
//   onImport(text)   - called with raw import text when user confirms

import { useRef } from 'react'

export default function ImportExportModal({ lightbox, setLightbox, onImport }) {
  const fileRef = useRef(null)
  if (lightbox?.mode !== 'import') return null

  // A JSON file from the computer is imported as soon as it is chosen
  const importFile = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''   // so the same file can be chosen again
    if (file) onImport(await file.text())
  }

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
      <div className="lightbox">
        <div className="lightbox-header">
          <span>Import Session</span>
          <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
        </div>
        <p className="lightbox-desc">
          Paste a previously exported JSON, or import a JSON file from your computer, to restore your session. Add "integration": "update" to merge with the current map rather than replace it.
        </p>
        <textarea className="lightbox-textarea"
          value={lightbox.text}
          onChange={e => setLightbox(lb => ({ ...lb, text: e.target.value }))}
          spellCheck={false} />
        <div className="lightbox-actions">
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={importFile} />
          <button className="lightbox-btn" onClick={() => fileRef.current?.click()}>Import from computer</button>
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
