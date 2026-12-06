// Walking distances shared by the metrics engine, the map layers and the UI.

export const WALK_SPEED_KMH = 4.5 / 1.2 / 1.2

// Highest value of the walk radius and time budget sliders. The engine only
// remembers place-to-stop distances up to the distance walked in this time.
export const MAX_RANGE_MIN = 60

// Transmission mode: a stop with less than this much walking left gets no circle.
export const MIN_REACH_M = 50

export const walkMetres = minutes => (minutes / 60) * WALK_SPEED_KMH * 1000

// Transmission mode: only platforms within this many metres of a line's track
// count as stops of that line when looking for where to get off.
export const HOME_SNAP_M = 20

// Transmission mode: a stop whose best exit is further than this walk from the
// origin has no usable service.
export const MAX_ALIGHT_WALK_MIN = 25

// Ride time is the track distance at the line's listed speed divided by this
// factor (a calibration from the first version of the app, kept as it was).
export const RIDE_SPEED_DIVISOR = 1.2

export const walkMinutes = metres => (metres / 1000) / WALK_SPEED_KMH * 60
export const rideMinutes = (km, speedKmh) => km / (speedKmh / RIDE_SPEED_DIVISOR) * 60
