// ── SummaryResultModal ────────────────────────────────────────────────────────
// Shows the finished Export Summary data, with copy, save to computer and close.

import { saveTextFile, datedName } from '../../utils/dom/download.js'

export default function SummaryResultModal({ text, onClose }) {
  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox">
        <div className="lightbox-header">
          <span>Export Summary</span>
          <button className="lightbox-close" onClick={onClose}>&#10005;</button>
        </div>
        <textarea className="lightbox-textarea" value={text} readOnly spellCheck={false} onChange={() => {}} />
        <div className="lightbox-actions">
          <button className="lightbox-btn primary" onClick={() => navigator.clipboard?.writeText(text)}>Copy to clipboard</button>
          <button className="lightbox-btn" onClick={() => saveTextFile(datedName('wien-summary'), text)}>Save to computer</button>
          <button className="lightbox-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
