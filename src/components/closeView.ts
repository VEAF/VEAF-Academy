import type { Scenario } from '../exercise/scenario'
import { heightFt, type FlightState } from '../sim/flight'
import { fromAxis, NM_TO_M, onAxis, turnTo, type Point } from '../sim/geo'
import { bounds, type Size, type View } from './chartView'
import type { Box } from './labels'

/** The close view of the chart: when it is there, what it shows, and where it goes. */

/** On final, it comes at this distance from the threshold: about fifteen seconds before it, and twice as close as the chart. */
export const FINAL_M = 0.5 * NM_TO_M
const FINAL_FT = 500
const FINAL_DEG = 45
/** Above the runway, higher than that, the aircraft is on its way to a break or across the airfield. */
const OVER_FT = 1000
/** From the axis of the runway: farther, it is on another leg. */
const BESIDE_M = 150

/** Does the pilot need to see from close? In the air, being there already tells the runway in use: not to who has to find it. */
export function needsCloseView(s: Scenario, flight: FlightState, hidesRunway: boolean): boolean {
  if (flight.onGround) return true
  if (hidesRunway) return false
  const { runway } = s.world
  const { along, right } = onAxis(runway, flight)
  const height = heightFt(flight, s.world)
  if (Math.abs(right) > BESIDE_M || Math.abs(turnTo(flight.headingDeg, runway.deg)) > FINAL_DEG) return false
  return along < 0 ? along > -FINAL_M && height < FINAL_FT : along < s.runwayLengthM && height < OVER_FT
}

export interface Near extends Point {
  /** It has landed in formation, and may still be on the runway. */
  pair?: boolean
}

/** Room around the aircraft, in metres, then in pixels for its picture and its number. */
const ROOM_M = 25
const ROOM_PX = 18
/** More of it on the right: the button that hides the view is there. */
const RIGHT_PX = 14
/** The least that the short side shows: one aircraft alone is not a giant. In metres. */
const LEAST_M = 170
/** Up to there, a wingman is in the picture. From twice that distance, it no longer counts: in between, the view lets it go little by little. */
const NEAR_M = 180
const PAIR_M = 450
/** What is seen of the runway past its threshold, on final, for each metre up to it: less and less, and the view grows slowly. */
const PAST = 0.4

/** The aircraft of the pilot, those that count, and the threshold on final. No jump: each of them comes and goes little by little. */
export function closeView(s: Scenario, plane: Point & { onGround: boolean }, wing: Near[], size: Size): View {
  const { along } = onAxis(s.world.runway, plane)
  const points: Point[] = [plane]
  if (!plane.onGround && along < 0) points.push(fromAxis(s.world.runway, -along * PAST, 0))
  for (const x of wing) {
    const [dx, dy] = [x.x - plane.x, x.y - plane.y]
    const far = Math.hypot(dx, dy)
    const near = x.pair ? PAIR_M : NEAR_M
    const part = far <= near ? 1 : Math.max(2 * near - far, 0) / far
    points.push({ x: plane.x + dx * part, y: plane.y + dy * part })
  }
  const { minX, maxX, minY, maxY } = bounds(points)
  const scale = Math.min((size.width - RIGHT_PX - 2 * ROOM_PX) / (maxX - minX + 2 * ROOM_M), (size.height - 2 * ROOM_PX) / (maxY - minY + 2 * ROOM_M), Math.min(size.width, size.height) / LEAST_M)
  return { x: (minX + maxX) / 2 + RIGHT_PX / 2 / scale, y: (minY + maxY) / 2, scale }
}

/** What is always in the corners of the chart: the zoom buttons, the ruler, the wind and the source of the map. In pixels. */
const EDGE = 12
const BUTTONS = { width: 60, bottom: 184 }
const RULER = 54
const SOURCE = 24
const WIND = 52

/** Big enough to be read on a phone, without taking the whole chart. */
export function closeSize({ width, height }: Size): Size {
  const high = Math.min(Math.max(height * 0.42, 130), 240, height - RULER - EDGE)
  return { width: Math.round(Math.min(high * 1.4, width * 0.52)), height: Math.round(high) }
}

export const corners = ['bottomRight', 'bottomLeft', 'topLeft', 'topRight'] as const
export type Corner = (typeof corners)[number]

export function cornerBox(corner: Corner, chart: Size, { width, height }: Size, wind: boolean): Box {
  const y = corner === 'bottomRight' ? chart.height - height - SOURCE : corner === 'bottomLeft' ? chart.height - height - RULER : corner === 'topLeft' && wind ? WIND : EDGE
  const left = corner === 'bottomLeft' || corner === 'topLeft'
  return { x: left ? EDGE : chart.width - width - (y < BUTTONS.bottom ? BUTTONS.width : EDGE), y, width, height }
}

const share = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** Stays where it is as long as it covers nothing. `avoid`: from the most important one. When every corner covers something, the least important. */
export function cornerFor(now: Corner, chart: Size, picture: Size, avoid: Box[], wind: boolean): Corner {
  const covers = (corner: Corner) => avoid.findIndex((x) => share(cornerBox(corner, chart, picture, wind), x) > 0)
  const rank = (corner: Corner) => (covers(corner) < 0 ? avoid.length : covers(corner))
  return [now, ...corners].reduce((best, x) => (rank(x) > rank(best) ? x : best))
}
