/** Angles in degrees, distances in metres unless the name says otherwise. */

export interface Point {
  /** Metres to the east of the reference point. */
  x: number
  /** Metres to the north of the reference point. */
  y: number
}

export const KT_TO_MS = 1852 / 3600
export const FT_TO_M = 0.3048
export const NM_TO_M = 1852

const rad = (deg: number) => (deg * Math.PI) / 180

export const sinDeg = (deg: number) => Math.sin(rad(deg))
export const cosDeg = (deg: number) => Math.cos(rad(deg))

/** 0 ≤ result < 360. */
export const norm360 = (deg: number) => ((deg % 360) + 360) % 360

/** Shortest signed turn from `from` to `to`: positive to the right, in ]-180, 180]. */
export function turnTo(from: number, to: number): number {
  const delta = norm360(to - from)
  return delta > 180 ? delta - 360 : delta
}

/** Is this point inside the shape? Its corners go around it, in either direction. */
export function inside(corners: Point[], p: Point): boolean {
  let odd = false
  corners.forEach((a, i) => {
    const b = corners.at(i - 1)!
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) odd = !odd
  })
  return odd
}

/** How far this point is from the line between two others. */
export function offSegment(a: Point, b: Point, p: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const part = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(a.x + part * dx - p.x, a.y + part * dy - p.y)
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Flat-earth projection, accurate to a few metres over an aerodrome circuit. */
export function project(lat: number, lon: number, lat0: number, lon0: number): Point {
  return { x: (lon - lon0) * 111_320 * cosDeg(lat0), y: (lat - lat0) * 110_574 }
}

/** An axis: a point and a direction. `along` runs forward, `right` is positive to the right. */
export interface Axis extends Point {
  deg: number
}

export function onAxis(axis: Axis, p: Point): { along: number; right: number } {
  const dx = p.x - axis.x
  const dy = p.y - axis.y
  const s = sinDeg(axis.deg)
  const c = cosDeg(axis.deg)
  return { along: dx * s + dy * c, right: dx * c - dy * s }
}

export function fromAxis(axis: Axis, along: number, right: number): Point {
  const s = sinDeg(axis.deg)
  const c = cosDeg(axis.deg)
  return { x: axis.x + along * s + right * c, y: axis.y + along * c - right * s }
}
