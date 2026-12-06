// The Positive / Negative / Neutral toggles that filter pins by district sentiment.
export default function DistrictLegend({ legendFilter, setLegendFilter }) {
  return (
    <div className="legend-row">
      {[
        { key:'pos', cls:'pos', label:'Positive' },
        { key:'neg', cls:'neg', label:'Negative' },
        { key:'neu', cls:'neu', label:'Neutral'  },
      ].map(({ key, cls, label }) => (
        <span
          key={key}
          className={`legend-toggle${!legendFilter[key] ? ' legend-toggle-off' : ''}`}
          onClick={() => setLegendFilter(f => ({ ...f, [key]: !f[key] }))}
          title={legendFilter[key] ? `Hide ${label} districts` : `Show ${label} districts`}
        >
          <span className={`sw ${cls}`} style={{opacity: legendFilter[key] ? 1 : 0.3}}/>
          <span style={{opacity: legendFilter[key] ? 1 : 0.4}}>{label}</span>
        </span>
      ))}
    </div>
  )
}
