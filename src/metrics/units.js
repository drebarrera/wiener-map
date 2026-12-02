// Walking distances shared by the metrics engine, the map layers and the UI.

export const WALK_SPEED_KMH = 4.5 / 1.2 / 1.2

// Highest value of the walk radius and time budget sliders. The engine only
// remembers place-to-stop distances up to the distance walked in this time.
export const MAX_RANGE_MIN = 60

// Transmission mode: a stop with less than this much walking left gets no circle.
export const MIN_REACH_M = 50

export const walkMetres = minutes => (minutes / 60) * WALK_SPEED_KMH * 1000
