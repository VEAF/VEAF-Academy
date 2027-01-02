import { paintedName, places, type Scenario, type Strip } from '../exercise/scenario'
import { fromAxis, onAxis, type Point } from '../sim/geo'
import type { ChartMap } from './chartView'

/** Seen from above, nose up, around 0: the same aircraft on the chart and on the cards of a lesson. */
export const PLANE = 'M0 -15 L2.5 -9 L2.5 -4 L16 0 L16 4 L2.5 3 L2 10 L6 13 L6 15 L-6 15 L-6 13 L-2 10 L-2.5 3 L-16 4 L-16 0 L-2.5 -4 L-2.5 -9 Z'

/** Seen from above, nose up, and its two blades. */
export const HELICOPTER = 'M0 -10 C5 -10 5 -3 4 1 L1.5 5 L1.5 15 L5 15 L5 17 L-5 17 L-5 15 L-1.5 15 L-1.5 5 L-4 1 C-5 -3 -5 -10 0 -10 Z'
export const BLADES = 'M-12 -15 L12 9 M12 -15 L-12 9'

/** The airfield, for an exercise that taxis: its taxiway, with the way to the runway and to the parking. With two runways, those of both, in the same order whichever is in use. */
export function taxiwaysOf(s: Scenario): { lines: Point[][]; parking: Point } | undefined {
  const { ground } = s.exercise
  if (!ground) return undefined
  const { taxiwayM } = ground.value
  const linesOf = (strip: Strip) => {
    const { at, exits, holdingPoint, holdingTurn, otherTurn, otherEnd, parking, parkingTurn, parkingAlong } = places({ ...strip, exercise: s.exercise })
    const taxiway = [holdingPoint, holdingTurn, otherTurn, otherEnd]
    // The apron of the other runway is beyond one of the ends.
    const link = strip.apronAt ? [parkingAlong > strip.runwayLengthM / 2 ? otherTurn : holdingTurn, parkingTurn, parking] : [parkingTurn, parking]
    return [taxiway, link, ...exits.map((x) => [at(x, 0), at(x, taxiwayM)])]
  }
  return { lines: stripsOf(s).flatMap(linesOf), parking: places(s).parking }
}

/** The runways of the airfield, always in the same order: the one in use must not come first in the page. */
export const stripsOf = (s: Scenario): Strip[] => (s.parallel ? [s, s.parallel].toSorted((a, b) => Number(Boolean(a.apronAt)) - Number(Boolean(b.apronAt))) : [s])

/** From the end of the runway to its name, and to the side of it, in pixels. */
const [AWAY, NAME_ASIDE] = [22, 14]
/** One of the runways, in pixels, with the names of its two ends. */
export function stripOnScreen(s: Scenario, { world, runwayLengthM, runway: name, otherRunway }: Strip, view: ChartMap) {
  const start = view.px(world.runway)
  const end = view.px(fromAxis(world.runway, runwayLengthM, 0))
  const width = Math.max(s.airfield.runway.value.widthM * view.scale, 9)
  // Each number is written before its threshold, at the same distance whatever the scale.
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const away = { x: ((end.x - start.x) / length) * AWAY, y: ((end.y - start.y) / length) * AWAY }
  // Of two runways side by side, each name goes a little to its own side: from far, they would be one over the other.
  const beside = [s, s.parallel].find((x) => x && x.runway !== name)
  const outside = beside && s.parallel ? Math.sign(onAxis(beside.world.runway, world.runway).right) * NAME_ASIDE : 0
  const aside = { x: (-away.y / AWAY) * outside, y: (away.x / AWAY) * outside }
  const names = [
    { name: paintedName(name), x: start.x - away.x + aside.x, y: start.y - away.y + aside.y },
    { name: paintedName(otherRunway), x: end.x + away.x + aside.x, y: end.y + away.y + aside.y },
    // Always in the same order: the one in use must not come first in the page.
  ].toSorted((a, b) => a.name.localeCompare(b.name))
  return { start, end, width, names }
}

/** The windsock, seen from above, around its pole: the wide opening is at the pole, the thin end up. In pixels. */
export const WINDSOCK_PX = 46
/** Five bands, as in Annex 14: the first and the last ones are red. */
export const WINDSOCK = Array.from({ length: 5 }, (_, i) => {
  const [near, far] = [i, i + 1].map((x) => ({ y: ((-x * WINDSOCK_PX) / 5).toFixed(1), half: 9 - x })) as [{ y: string; half: number }, { y: string; half: number }]
  return { red: i % 2 === 0, d: `M${-near.half} ${near.y} H${near.half} L${far.half} ${far.y} H${-far.half} Z` }
})

/**
 * Where the chart draws the windsock: beside the middle of the runway, always as big on screen, and never over the runway,
 * wherever the wind comes from. `right`: on the right of the runway, from `start` to `end`. Its thin end goes with the wind.
 */
export function windsockAt({ start, end, width }: { start: Point; end: Point; width: number }, right: boolean, fromDeg: number): { x: number; y: number; turnDeg: number; name: Point } {
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  const sign = right ? 1 : -1
  const out = { x: (-(end.y - start.y) / length) * sign, y: ((end.x - start.x) / length) * sign }
  const away = width / 2 + WINDSOCK_PX + 8
  const [x, y] = [(start.x + end.x) / 2 + out.x * away, (start.y + end.y) / 2 + out.y * away]
  const turnDeg = (fromDeg + 180) % 360
  // The name is on the other side from the runway, clear of the thin end.
  const tip = { x: Math.sin((turnDeg * Math.PI) / 180) * WINDSOCK_PX, y: -Math.cos((turnDeg * Math.PI) / 180) * WINDSOCK_PX }
  const up = out.y < 0 ? -1 : 1
  return { x, y, turnDeg, name: { x: x + tip.x / 2, y: y + up * (Math.max(up * tip.y, 9) + 13) } }
}

/** The angle at which the pilot sees a place behind them, on a picture: `a` the aircraft, `b` the place, `c` straight behind. Points of the screen, `room` pixels from the aircraft to its label. */
export function angleOf([a, b, c]: readonly [Point, Point, Point], room: number): { text: string; x: number; y: number } {
  const [toB, toC] = [b, c].map((p) => Math.atan2(p.y - a.y, p.x - a.x)) as [number, number]
  const between = Math.atan2(Math.sin(toC - toB), Math.cos(toC - toB))
  const middle = toB + between / 2
  return { text: `${Math.round((Math.abs(between) * 180) / Math.PI)}°`, x: a.x + room * Math.cos(middle), y: a.y + room * Math.sin(middle) }
}
