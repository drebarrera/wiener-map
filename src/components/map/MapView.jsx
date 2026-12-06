// The map canvas, plus the legend that stands in for the side panel on small screens.
import DistrictLegend from "../shared/DistrictLegend.jsx"
import { LINE_COLORS } from '../../config/constants.js'

export default function MapView({ legendFilter, mapContainer, setLegendFilter }) {
  return (
    <div ref={mapContainer} className="map-container">
      <div className="mobile-legend">
        <DistrictLegend legendFilter={legendFilter} setLegendFilter={setLegendFilter} />
      <div className="lines-row">
        {Object.entries(LINE_COLORS).filter(([k]) => k.startsWith('U')).map(([ref,color]) => (
          <span key={ref} className="lbadge" style={{background:color}}>{ref}</span>
        ))}
        <span className="lbadge" style={{background:LINE_COLORS.tram}}>Tram</span>
      </div>
      </div>
    </div>
  )
}
