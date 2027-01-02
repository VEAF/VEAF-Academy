/**
 * The pilot draws the way of an arrival on the chart: by a reporting point, then the downwind leg, the base leg and the final. This says
 * what is right in it. It judges where the way goes, in which direction and in which order, never a distance nor the shape of a turn: nobody
 * can draw them to the metre. Pure functions: no clock, no randomness.
 */
import { fromAxis, NM_TO_M, offSegment, turnTo, type Point } from '../sim/geo'
import { inCircuit, type Scenario, type Strip } from './scenario'

/** What is checked, in the order of the flight. */
export const checks = ['point', 'downwind', 'order', 'final'] as const
export type Check = (typeof checks)[number]
/** What is wrong. Each one has its own explanation. */
export type Wrong =
  /** The way never goes by the reporting point, or only after the downwind leg. */
  | 'missed' | 'after'
  /** No leg beside the runway, or one in the direction of the landing, or on the side without a circuit. */
  | 'none' | 'reverse' | 'side'
  /**
   * It joins the downwind leg too far along it. It comes to the runway line beyond the threshold. It goes far across that line before
   * the final. It has no base leg: it cuts the corner.
   */
  | 'late' | 'early' | 'across' | 'direct'
  /** It ends on the runway beside, or the other way round, or across the runway. */
  | 'beside' | 'otherEnd' | 'askew'
/** `skipped`: nothing can be said of it, because of another mistake. */
export type Verdict = 'right' | 'skipped' | Wrong
export type Verdicts = Record<Check, Verdict>

// Chosen for the exercise: wide enough for a way drawn by hand, or with a finger.
/** That close to the reporting point, the way goes by it. */
const BY_POINT_M = 1.5 * NM_TO_M
/** That close to the runway, the way is there. */
const AT_RUNWAY_M = 0.5 * NM_TO_M
/** A leg goes in this direction, or nearly: half of a right angle. */
const SAME_WAY_DEG = 45
/** A downwind leg is not above the runway, nor out of sight of it. */
const BESIDE_M = [0.5 * NM_TO_M, 6 * NM_TO_M] as const
/** On the runway line. */
const ON_LINE_M = 0.3 * NM_TO_M
/** Further than that on the other side of the runway line, it is no more a wide turn onto the final. */
const ACROSS_M = NM_TO_M
/** The way is looked at from place to place, this far from one another. */
const EVERY_M = 100

interface Place extends Point {
  /** True direction of the way there. */
  deg: number
}
const apart = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const courseOf = (a: Point, b: Point) => (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI

/** The way, place by place. */
function placesOn(way: readonly Point[]): Place[] {
  return way.slice(1).flatMap((end, i) => {
    const start = way[i]!
    const n = Math.ceil(apart(start, end) / EVERY_M)
    const deg = courseOf(start, end)
    return Array.from({ length: n }, (_, k) => ({ x: start.x + ((end.x - start.x) * (k + 1)) / n, y: start.y + ((end.y - start.y) * (k + 1)) / n, deg }))
  })
}

const fromStrip = ({ world: { runway }, runwayLengthM }: Strip, p: Point) => offSegment(runway, fromAxis(runway, runwayLengthM, 0), p)
/** The runway that this place is the closest to, if it is there. */
function stripAt(s: Scenario, p: Point): Strip | undefined {
  const [closest] = [s, ...(s.parallel ? [s.parallel] : [])].toSorted((a, b) => fromStrip(a, p) - fromStrip(b, p))
  return closest && fromStrip(closest, p) <= AT_RUNWAY_M ? closest : undefined
}
/** Does the way end on a runway, whichever it is? Before that, there is nothing to check. */
export const isWhole = (s: Scenario, way: readonly Point[]): boolean => way.length > 1 && stripAt(s, way.at(-1)!) !== undefined

const goes = (place: Place, deg: number) => Math.abs(turnTo(place.deg, deg)) <= SAME_WAY_DEG

/** The stretch of the way along the runway, on one side of it, in this direction. The last one, when there are several. Places of its two ends. */
function legBeside(s: Scenario, places: readonly Place[], deg: number): { from: number; to: number; out: number } | undefined {
  const isOn = (p: Place | undefined) => {
    if (!p || !goes(p, deg)) return false
    const out = Math.abs(inCircuit(s, p).out)
    return out >= BESIDE_M[0] && out <= BESIDE_M[1]
  }
  const abeam = (p: Place) => {
    const { along } = inCircuit(s, p)
    return along >= 0 && along <= s.runwayLengthM
  }
  const last = places.findLastIndex((p) => isOn(p) && abeam(p))
  if (last < 0) return undefined
  let [from, to] = [last, last]
  while (isOn(places[from - 1])) from--
  while (isOn(places[to + 1])) to++
  return { from, to, out: inCircuit(s, places[last]!).out }
}

/** `way`: from the aircraft to the runway. `point`: where the aircraft has to come in. */
export function checkWay(s: Scenario, point: Point, way: readonly Point[]): Verdicts {
  const places = placesOn(way)
  const { runway } = s.world
  const ends = stripAt(s, way.at(-1)!)
  // Where the way gets to the runway for good.
  const lands = ends ? places.findLastIndex((p) => fromStrip(ends, p) > AT_RUNWAY_M) + 1 : places.length
  const before = places.slice(0, lands)

  const downwind = legBeside(s, before, runway.deg + 180)
  const byPoint = before.findIndex((p) => apart(p, point) <= BY_POINT_M)
  const passes = byPoint >= 0 || apart(way[0]!, point) <= BY_POINT_M
  const verdicts: Verdicts = {
    point: !passes ? 'missed' : downwind && byPoint > downwind.to ? 'after' : 'right',
    downwind: downwind ? (downwind.out > 0 ? 'right' : 'side') : legBeside(s, before, runway.deg) ? 'reverse' : 'none',
    order: 'skipped',
    final: finalOf(s, ends, places, lands),
  }
  if (downwind && downwind.out > 0) verdicts.order = orderOf(s, places.slice(0, lands + 1), downwind)
  return verdicts
}

function orderOf(s: Scenario, places: readonly Place[], { from, to }: { from: number; to: number }): Verdict {
  if (inCircuit(s, places[from]!).along < s.runwayLengthM / 2) return 'late'
  const after = places.slice(to).map((p) => inCircuit(s, p))
  // Where it is on the line, or already at the runway.
  const joins = after.find((p) => p.out <= ON_LINE_M) ?? after.at(-1)!
  if (joins.along > 0) return 'early'
  if (after.some((p) => p.out < -ACROSS_M)) return 'across'
  return places.slice(to).some((p) => goes(p, s.world.runway.deg - 90 * s.circuitSign)) ? 'right' : 'direct'
}

function finalOf(s: Scenario, ends: Strip | undefined, places: readonly Place[], lands: number): Verdict {
  if (!ends) return 'skipped'
  if (ends.runway !== s.runway) return 'beside'
  const there = places[Math.min(lands, places.length - 1)]!
  // Over the last half mile before the runway: a corner just there does not count.
  const back = places.slice(0, lands).findLast((p) => apart(p, there) >= AT_RUNWAY_M) ?? places[0]!
  const off = Math.abs(turnTo(s.world.runway.deg, courseOf(back, there)))
  return off <= SAME_WAY_DEG ? 'right' : off >= 180 - SAME_WAY_DEG ? 'otherEnd' : 'askew'
}

/** Where a place is, for who does not see the chart: seen from the middle of the runway in use. */
export function seenFromField({ world: { runway }, runwayLengthM }: Scenario, p: Point): { nm: number; deg: number } {
  const field = fromAxis(runway, runwayLengthM / 2, 0)
  return { nm: apart(field, p) / NM_TO_M, deg: (courseOf(field, p) + 360) % 360 }
}
