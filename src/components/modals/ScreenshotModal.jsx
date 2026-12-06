// ── ScreenshotModal ───────────────────────────────────────────────────────────
// Preview of the captured map canvas with a download link.

export default function ScreenshotModal({ dataUrl, onClose }) {
  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox screenshot-lightbox">
        <div className="lightbox-header">
          <span>Screenshot</span>
          <button className="lightbox-close" onClick={onClose}>&#10005;</button>
        </div>
        <div className="screenshot-preview">
          <img src={dataUrl} alt="Map screenshot" style={{width:'100%',borderRadius:'6px',display:'block'}} />
        </div>
        <div className="lightbox-actions">
          <a
            className="lightbox-btn primary"
            href={dataUrl}
            download="wiener-map.png"
          >Save image</a>
          <button className="lightbox-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
