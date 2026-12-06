// The heatmap color scale: white at 0 up to red at the busiest. Used by the app's Legend and the network view.
import { heatmapColor } from '../../utils/charts/heatmapColor.js'

const stops = Array.from({ length: 11 }, (_, i) => `${heatmapColor(i / 10)} ${i * 10}%`).join(', ')

export default function HeatScale({ title, max, unit = 'pins' }) {
  return (
    <div className="network-scale">
      {title && <div className="network-scale-title">{title}</div>}
      <div className="network-scale-bar network-scale-bar--ramp" style={{ background: `linear-gradient(90deg, ${stops})` }} />
      <div className="network-scale-labels"><span>0 {unit}</span><span>{max} {unit}</span></div>
    </div>
  )
}
