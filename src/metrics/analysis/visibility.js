import { passesFilters } from '../../utils/data/pinFilters.js'
import { PIN_COLORS } from '../../config/constants.js'

const colorName = id => PIN_COLORS.find(c => c.id === id)?.label ?? null

// The one visibility rule.
//   Legend + District sentiment applies to saved pins and OSM results.
//     Places outside every district count as Neutral.
//   "Filter by" applies to saved pins only.
export function isVisible(place, district, { sentiment, legend, filters }) {
  const value = district ? sentiment[district] ?? 0 : 0
  const shown = value === 1 ? legend.pos : value === -1 ? legend.neg : legend.neu
  if (!shown) return false
  return place.source !== 'saved' || passesFilters(place.fields, filters, colorName(place.colorId))
}
