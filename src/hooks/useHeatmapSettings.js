import { useState } from 'react'

// The Heatmap Settings section: on/off, and the grid of the MAP-mode heatmap.
export function useHeatmapSettings() {
  const [heatmapOn, setHeatmapOn] = useState(false)
  const [maxMapOn, setMaxMapOn] = useState(false)               // Max-Map: stops colored by the leading breakdown value (instead of Heatmap)
  const [heatmapOpen, setHeatmapOpen] = useState(true)             // settings section collapsed/expanded
  const [heatmapCellM, setHeatmapCellM] = useState(500)            // grid cell size in metres (MAP mode)
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.30)
  const [heatmapTX, setHeatmapTX] = useState(0)                    // grid offset, 0-1 fraction of cell width
  const [heatmapTY, setHeatmapTY] = useState(0)                    // grid offset, 0-1 fraction of cell height

  return {
    heatmapOn, setHeatmapOn, maxMapOn, setMaxMapOn, heatmapOpen, setHeatmapOpen, heatmapCellM, setHeatmapCellM,
    heatmapOpacity, setHeatmapOpacity, heatmapTX, setHeatmapTX, heatmapTY, setHeatmapTY,
  }
}
