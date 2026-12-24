import { places, type Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'

/** Seen from above, nose up, around 0: the same aircraft on the chart and on the cards of a lesson. */
export const PLANE = 'M0 -15 L2.5 -9 L2.5 -4 L16 0 L16 4 L2.5 3 L2 10 L6 13 L6 15 L-6 15 L-6 13 L-2 10 L-2.5 3 L-16 4 L-16 0 L-2.5 -4 L-2.5 -9 Z'

/** The airfield, for an exercise that taxis: its taxiway, with the way to the runway and to the parking. */
export function taxiwaysOf(s: Scenario): { lines: Point[][]; parking: Point } | undefined {
  if (!s.exercise.ground) return undefined
  const { at, exits, holdingPoint, holdingTurn, otherTurn, otherEnd, parking, parkingTurn } = places(s)
  const { taxiwayM } = s.exercise.ground.value
  const lines = [[holdingPoint, holdingTurn, otherTurn, otherEnd], [parkingTurn, parking], ...exits.map((x) => [at(x, 0), at(x, taxiwayM)])]
  return { lines, parking }
}

/** The angle at which the pilot sees a place behind them, on a picture: `a` the aircraft, `b` the place, `c` straight behind. Points of the screen, `room` pixels from the aircraft to its label. */
export function angleOf([a, b, c]: readonly [Point, Point, Point], room: number): { text: string; x: number; y: number } {
  const [toB, toC] = [b, c].map((p) => Math.atan2(p.y - a.y, p.x - a.x)) as [number, number]
  const between = Math.atan2(Math.sin(toC - toB), Math.cos(toC - toB))
  const middle = toB + between / 2
  return { text: `${Math.round((Math.abs(between) * 180) / Math.PI)}°`, x: a.x + room * Math.cos(middle), y: a.y + room * Math.sin(middle) }
}
