import { initialFt, isBreaking, type Scenario } from '../exercise/scenario'
import { heightFt, type FlightState, type Orders } from '../sim/flight'
import { clamp, fromAxis, NM_TO_M, onAxis, turnTo, type Point } from '../sim/geo'
import { bounds, type ChartMap, type Size, type View } from './chartView'
import type { Box } from './labels'

/** The close view of the chart: when it is there, what it shows, and where it goes. */

/** What the short side of the view shows, in metres: on the ground, then in the air. The long side is 1.4 times longer. */
export const GROUND_VIEW_M = 400
export const AIR_VIEW_M = 800
/** From one to the other between the ground and this height. */
const AIR_VIEW_FT = 200
/** On the ground, two aircraft that wait one behind the other are 26 m apart: on a small picture, the view comes closer, to keep this many pixels between them. */
const APART_M = 26
const APART_PX = 14
/** The view has to be this many times closer than the chart. Otherwise, it shows nothing more. */
const CLOSER = 1.5

/** On final, it comes at this distance from the threshold: about fifteen seconds before it, and twice as close as the chart. */
export const FINAL_M = 0.5 * NM_TO_M
const FINAL_FT = 500
const FINAL_DEG = 45
/** Before a break, it comes at this distance from the threshold. From the threshold only, it would be there for a tenth of a second: the break begins there. */
export const BREAK_M = 0.5 * NM_TO_M
/** From the altitude of the initial point. */
const BREAK_FT = 250
/** Above the runway, higher than that, the aircraft is on its way to a break or across the airfield. */
const OVER_FT = 1000
/** From the axis of the runway: farther, it is on another leg. */
const BESIDE_M = 150

const alongRunway = ({ world: { runway } }: Scenario, flight: FlightState): number | undefined => {
  const { along, right } = onAxis(runway, flight)
  return Math.abs(right) > BESIDE_M || Math.abs(turnTo(flight.headingDeg, runway.deg)) > FINAL_DEG ? undefined : along
}

/** At the altitude of the initial point: on the axis of the runway, up to its end, then in the first part of the break. The break begins at the threshold: without it, the view would go before the aircraft turns. */
export function entersBreak(s: Scenario, flight: FlightState, orders: Orders): boolean {
  if (flight.onGround || orders.lateral.mode !== 'line' || Math.abs(flight.altitudeFt - initialFt(s)) >= BREAK_FT) return false
  const { along } = onAxis(s.world.runway, flight)
  const above = along > -BREAK_M && along < s.runwayLengthM
  return above && (isBreaking(s, orders) ? Math.abs(turnTo(flight.headingDeg, s.world.runway.deg)) < FINAL_DEG : alongRunway(s, flight) !== undefined)
}

/** Does the pilot need to see from close? In the air, being there already tells the runway in use: not to who has to find it. */
export function needsCloseView(s: Scenario, flight: FlightState, orders: Orders, hidesRunway: boolean): boolean {
  if (flight.onGround) return true
  if (hidesRunway) return false
  if (entersBreak(s, flight, orders)) return true
  const along = alongRunway(s, flight)
  if (along === undefined) return false
  const height = heightFt(flight, s.world)
  return along < 0 ? along > -FINAL_M && height < FINAL_FT : along < s.runwayLengthM && height < OVER_FT
}

export interface Near extends Point {
  /** It has landed in formation, and may still be on the runway. */
  pair?: boolean
}

/** Room around the aircraft, in metres, then in pixels for its picture and its number. */
const ROOM_M = 25
const ROOM_PX = 18
/** In the air, a wingman may be alone on the outer side, with its number beyond. */
const AIR_ROOM_PX = 24
/** More of it on the right: the button that hides the view is there. */
const RIGHT_PX = 14
/** Up to there, a wingman is in the picture. From twice that distance, it no longer counts: in between, the view lets it go little by little. */
const NEAR_M = 180
const PAIR_M = 450
/** What is seen of the runway past its threshold, on final, for each metre up to it: less and less, and the view grows slowly. */
const PAST = 0.4

/** The closest scale at this height. It changes little by little, by the same part at each foot. */
function closest(size: Size, height: number): number {
  const short = Math.min(size.width, size.height)
  const ground = Math.max(short / GROUND_VIEW_M, APART_PX / APART_M)
  const part = clamp(height / AIR_VIEW_FT, 0, 1)
  return ground * (short / AIR_VIEW_M / ground) ** (part * part * (3 - 2 * part))
}

/** `height`: above the ground, in feet. */
export type Seen = Point & { onGround: boolean; height: number }

/** The aircraft of the pilot, those that count, and the threshold on final. `alone`: only the aircraft of the pilot. No jump: each of them comes and goes little by little. */
export function closeView(s: Scenario, plane: Seen, wing: Near[], size: Size, alone = false): View {
  const { along } = onAxis(s.world.runway, plane)
  const points: Point[] = [plane]
  if (!alone && !plane.onGround && along < 0) points.push(fromAxis(s.world.runway, -along * PAST, 0))
  for (const x of alone ? [] : wing) {
    const [dx, dy] = [x.x - plane.x, x.y - plane.y]
    const far = Math.hypot(dx, dy)
    const near = x.pair ? PAIR_M : NEAR_M
    const part = far <= near ? 1 : Math.max(2 * near - far, 0) / far
    points.push({ x: plane.x + dx * part, y: plane.y + dy * part })
  }
  const { minX, maxX, minY, maxY } = bounds(points)
  const room = plane.onGround ? ROOM_PX : AIR_ROOM_PX
  const scale = Math.min((size.width - RIGHT_PX - 2 * room) / (maxX - minX + 2 * ROOM_M), (size.height - 2 * room) / (maxY - minY + 2 * ROOM_M), closest(size, plane.onGround ? 0 : plane.height))
  return { x: (minX + maxX) / 2 + RIGHT_PX / 2 / scale, y: (minY + maxY) / 2, scale }
}

/** Does it show more than the chart? Not when the pilot has zoomed in there, on their aircraft. */
export function showsMore(close: View, chart: ChartMap, size: Size, plane: Point): boolean {
  const { x, y } = chart.px(plane)
  return close.scale > CLOSER * chart.scale || Math.min(x, y, size.width - x, size.height - y) < 0
}

/** Where the number of a wingman may be written, from its aircraft, in pixels: beside it first. */
const NUMBERS: readonly Point[] = [{ x: 17, y: 0 }, { x: -17, y: 0 }, { x: 0, y: 18 }, { x: 0, y: -18 }]
const CLEAR_PX = 14

/** Where the number is not on another aircraft. It stays where it is as long as it can: `now`. In pixels. */
export function numberPlace(now: Point | undefined, plane: Point, around: Point[]): Point {
  const room = (at: Point) => Math.min(Infinity, ...around.map((p) => Math.hypot(plane.x + at.x - p.x, plane.y + at.y - p.y)))
  const all = now ? [now, ...NUMBERS] : NUMBERS
  return all.find((at) => room(at) >= CLEAR_PX) ?? all.reduce((best, at) => (room(at) > room(best) ? at : best))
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
