// ── Toast ─────────────────────────────────────────────────────────────────────
// Status notification (success / error / pending), stacked top-right.
// Rendered by App inside .toast-stack; dismissed via onClose.

export default function Toast({ notif, onClose }) {
  if (!notif) return null
  return (
    <div className={`overpass-toast overpass-toast--${notif.type}`} role="status">
      <span className="overpass-toast-msg">{notif.msg}</span>
      {notif.action && (
        <button className="overpass-toast-action" onClick={notif.action.onClick}>{notif.action.label}</button>
      )}
      <button className="overpass-toast-close" onClick={onClose}>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor">
          <path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/>
        </svg>
      </button>
    </div>
  )
}
