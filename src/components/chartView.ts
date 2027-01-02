import { clamp, NM_TO_M, type Point } from '../sim/geo'

/** What the chart shows: the place at its centre, and its scale in pixels for one metre. */
export interface View extends Point {
  scale: number
}

/** From metres to pixels. */
export interface ChartMap {
  scale: number
  px: (p: Point) => Point
}

export interface Size {
  width: number
  height: number
}

interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Farther than that from the airfield, there is nothing to see. In metres. */
const FAR_M = 33_000
/** The whole chart is never narrower than that on screen, and a pixel never less than one metre. */
const WIDEST_M = 80_000
const CLOSEST = 1

export const bounds = (points: Point[]): Bounds => ({
  minX: Math.min(...points.map((p) => p.x)),
  maxX: Math.max(...points.map((p) => p.x)),
  minY: Math.min(...points.map((p) => p.y)),
  maxY: Math.max(...points.map((p) => p.y)),
})

/** Keeps the airfield within reach. */
export const within = ({ x, y, scale }: View, { width, height }: Size): View => ({
  x: clamp(x, -FAR_M, FAR_M),
  y: clamp(y, -FAR_M, FAR_M),
  scale: clamp(scale, Math.min(width, height) / WIDEST_M, CLOSEST),
})

/** Shows all these points, with `room` metres around them. `top`, `bottom`: pixels taken by a label above, and by one below. */
export function framing(points: Point[], size: Size, room: number, top = 0, bottom = 0): View {
  const { minX, maxX, minY, maxY } = bounds(points)
  const scale = Math.min((size.width - 30) / (maxX - minX + 2 * room), (size.height - 30 - top - bottom) / (maxY - minY + 2 * room))
  return within({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 + (top - bottom) / 2 / scale, scale }, size)
}

export const toPx = (view: View, size: Size, p: Point): Point => ({
  x: size.width / 2 + (p.x - view.x) * view.scale,
  y: size.height / 2 - (p.y - view.y) * view.scale,
})

/** The other way round: the place that is under this pixel. */
export const fromPx = (view: View, size: Size, { x, y }: Point): Point => ({ x: view.x + (x - size.width / 2) / view.scale, y: view.y - (y - size.height / 2) / view.scale })

/** In the air, always the unit of the pilot. The metres are for the taxiways only. */
const RULERS = [{ m: 100, text: '100 m' }, ...[0.1, 0.2, 0.5, 1, 2, 5, 10].map((nm) => ({ m: nm * NM_TO_M, text: `${String(nm).replace('.', ',')} NM` }))]
const RULER_PX = 90
/** The longest of these lengths that stays short on screen. */
export const rulerFor = (scale: number) => RULERS.findLast((x) => x.m * scale <= RULER_PX) ?? RULERS[0]!

/** The chart follows the hand: the place that was at `from` is now at `to`, `factor` times larger. In pixels. */
export function move(view: View, size: Size, from: Point, to: Point, factor = 1): View {
  const { scale } = within({ ...view, scale: view.scale * factor }, size)
  return within({
    x: view.x + (from.x - size.width / 2) / view.scale - (to.x - size.width / 2) / scale,
    y: view.y - (from.y - size.height / 2) / view.scale + (to.y - size.height / 2) / scale,
    scale,
  }, size)
}
