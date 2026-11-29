// ── Chevrons ──────────────────────────────────────────────────────────────────
// Lightweight expand / collapse chevron icons used throughout the app.

export const ChevronExpand = ({ size = '13px', style }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height={size} width={size} fill="currentColor" style={style}>
    <path d="M12,21.45L7.01,16.46l1.9-1.89L12,17.66l3.09-3.09l1.9,1.89L12,21.45ZM8.91,9.49L7.01,7.6L12,2.61L16.99,7.6l-1.9,1.89L12,6.4L8.91,9.49Z"/>
  </svg>
)

export const ChevronCollapse = ({ size = '13px', style }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height={size} width={size} fill="currentColor" style={style}>
    <path d="M8.9,20.45L7.05,18.6L12,13.65l4.95,4.95L15.1,20.45L12,17.35l-3.1,3.1ZM12,10.35L7.05,5.4L8.9,3.55L12,6.65l3.1-3.1L16.95,5.4L12,10.35Z"/>
  </svg>
)
