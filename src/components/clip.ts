import type { Point } from '../sim/geo'
import type { Size } from './chartView'

/**
 * Only what is on screen is drawn. Seen closely, a road or a river goes on for tens of thousands of pixels, and the
 * browser would follow all of them at each image, dash by dash.
 */

/** Drawn around the chart too: half of the widest line, with its corners. In pixels. */
const MARGIN = 40

/** The part of a segment inside the chart, from 0 to 1. Nothing: it is outside. */
function inside(a: Point, b: Point, { width, height }: Size): [number, number] | undefined {
  let from = 0
  let to = 1
  const sides = [
    [a.x - b.x, a.x + MARGIN], [b.x - a.x, width + MARGIN - a.x],
    [a.y - b.y, a.y + MARGIN], [b.y - a.y, height + MARGIN - a.y],
  ] as const
  for (const [slope, room] of sides) {
    if (slope === 0) {
      if (room < 0) return undefined
    } else if (slope < 0) from = Math.max(from, room / slope)
    else to = Math.min(to, room / slope)
  }
  return from < to ? [from, to] : undefined
}

const text = (points: Point[]) => points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')

/**
 * A line, in pixels, as an SVG path. `dash`: the length of its pattern. Each piece begins at a whole number of
 * patterns from the beginning of the line, so the dashes stay in place when the chart moves.
 */
export function linePath(points: Point[], size: Size, dash = 0): string {
  const pieces: Point[][] = []
  let open: Point[] | undefined
  let before = 0
  points.slice(1).forEach((b, i) => {
    const a = points[i]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const part = inside(a, b, size)
    if (part) {
      const at = (share: number) => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share })
      if (!open || part[0] > 0) {
        const start = part[0] * length
        // Back to the beginning of a pattern, even if it is a little before this segment.
        const back = dash ? (before + start) % dash : 0
        pieces.push((open = [at((start - back) / (length || 1))]))
      }
      open.push(at(part[1]))
      if (part[1] < 1) open = undefined
    } else open = undefined
    before += length
  })
  return pieces.map(text).join('')
}

/** The outline of a shape, in pixels. Whole when all of it is on screen: its corners are then all joined. */
export function outlinePath(corners: Point[], size: Size, dash = 0): string {
  const whole = corners.every(({ x, y }) => x >= -MARGIN && x <= size.width + MARGIN && y >= -MARGIN && y <= size.height + MARGIN)
  return whole && corners.length ? `${text(corners)}Z` : linePath([...corners, ...corners.slice(0, 1)], size, dash)
}

/** The inside of a shape, in pixels: cut along each side of the chart. */
export function areaPath(corners: Point[], { width, height }: Size): string {
  const cut = (points: Point[], axis: 'x' | 'y', limit: number, sign: 1 | -1) =>
    points.flatMap((b, i) => {
      const a = points.at(i - 1)!
      const [da, db] = [(a[axis] - limit) * sign, (b[axis] - limit) * sign]
      const share = da / (da - db)
      const crossing = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }
      return [...(da >= 0 !== db >= 0 ? [crossing] : []), ...(db >= 0 ? [b] : [])]
    })
  let left = cut(corners, 'x', -MARGIN, 1)
  left = cut(left, 'x', width + MARGIN, -1)
  left = cut(left, 'y', -MARGIN, 1)
  left = cut(left, 'y', height + MARGIN, -1)
  return left.length ? `${text(left)}Z` : ''
}
