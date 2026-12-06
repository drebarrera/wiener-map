import WienLogo from '../shared/WienLogo.jsx'

// The scrolling column left of the map. The sections are passed in as children.
export default function SidePanel({ children }) {
  return (
    <div className="side-panel">
      <div className="mobile-panel-title">
        <WienLogo />
        {' '}Wien Social Data Map
      </div>
      {children}
    </div>
  )
}
