// ── SummaryResultModal ────────────────────────────────────────────────────────
// Shows the finished Export Summary data, with copy and close.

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
          <button className="lightbox-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
