import type { Airfield } from '../data/schema'
import { fromAxis, NM_TO_M, onAxis, sinDeg, turnTo, type Axis, type Point } from '../sim/geo'
import type { RunwayEnd } from './scenario'

export interface Named extends Point {
  name: string
}

/** A way in or out, drawn from its courses. An aircraft that comes for a break follows the way in: see `entryRoute`. */
export interface ChartRoute {
  points: Point[]
  /** Magnetic course of the leg between the reporting point and the runway line. */
  courseDeg: number
  /** Where the course is written: the middle of that leg. */
  at: Point
}

/** The approach chart of an airfield, seen from above. */
export interface ApproachChart {
  zone: Point[]
  /** `said`: its name on the radio. `runways`: those an aircraft may come to from there. */
  points: (Named & { said: string; likeDirection?: true; by?: string; runways: string[] })[]
  initials: (Named & { runway: string })[]
  entries: ChartRoute[]
  exits: ChartRoute[]
}

/** A reporting point, for the runway in use. `off`: on the chart, it serves the other one. */
export interface Served {
  point: ApproachChart['points'][number]
  off: boolean
  /** Then: the runway that it serves. */
  serves?: string
}
/**
 * All the reporting points, the ones that serve this runway first. Without ways in the data, they all serve both runways: the first
 * way out is then the one that needs the smallest turn after the take-off. `beside`: a runway that the pilot may choose as well.
 */
export function pointsFor({ points }: ApproachChart, { visualRoutes }: Airfield, { name, axis, lengthM }: RunwayEnd, ways: 'entries' | 'exits', beside?: string): Served[] {
  if (visualRoutes) {
    const routes = (x: Named) => visualRoutes[ways].value.filter((r) => r.point === x.name)
    const isOff = (x: Named) => !routes(x).some((r) => r.runway === name || r.runway === beside)
    return points.map((point) => ({ point, off: isOff(point), ...(isOff(point) && { serves: routes(point)[0]?.runway }) })).toSorted((a, b) => Number(a.off) - Number(b.off))
  }
  const from = fromAxis(axis, lengthM, 0)
  const turn = (p: Point) => Math.abs(turnTo(axis.deg, (Math.atan2(p.x - from.x, p.y - from.y) * 180) / Math.PI))
  return (ways === 'exits' ? points.toSorted((a, b) => turn(a) - turn(b)) : points).map((point) => ({ point, off: false }))
}

/** Where the line through `from`, on this true course, meets the line of the runway. */
function meet(axis: Axis, from: Point, trueDeg: number): Point {
  const { along, right } = onAxis(axis, from)
  const angle = trueDeg - axis.deg
  return fromAxis(axis, along - (right * sinDeg(angle + 90)) / sinDeg(angle), 0)
}

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/**
 * `ends`: the thresholds, by name of runway. `breaks`: the flight comes for a break. Without an initial point on the chart, it sees
 * those at `initialNm`, on both sides: they do not tell the runway in use. Nothing: the data have no chart of this airfield.
 */
export function approachChart(field: Airfield, place: (x: { lat: number; lon: number }) => Point, ends: RunwayEnd[], breaks = false): ApproachChart | undefined {
  const { zone, reportingPoints, visualRoutes } = field
  if (!zone || !reportingPoints) return undefined
  // The points alone, where the data have no way in or out.
  const none = { value: [] }
  const { initials, entries, exits } = visualRoutes ?? { initials: none, entries: none, exits: none }
  const variation = field.magneticVariationDeg.value
  /** The line of this runway: the same one from both ends. */
  const lineOf = (name: string) => ends.find((x) => x.name === name || x.other === name)!.axis
  const find = <T extends { name: string }>(items: T[], name: string): T => {
    const found = items.find((x) => x.name === name)
    if (!found) throw new Error(`${field.id}: no ${name} on the chart`)
    return found
  }
  const points = reportingPoints.value.map((x) => ({ name: x.name, said: x.radio ?? x.name, ...(x.likeDirection && { likeDirection: x.likeDirection }), ...(x.by && { by: x.by }), ...place(x), runways: entries.value.filter((e) => e.point === x.name).map((e) => e.runway) }))
  const { initialNm } = field
  const marks = visualRoutes || !breaks || !initialNm
    ? initials.value.map((x) => ({ name: x.name, runway: x.runway, ...place(x) }))
    : ends.map(({ name, axis }) => ({ name: `Initial ${name}`, runway: name, ...fromAxis(axis, -initialNm.value * NM_TO_M, 0) }))
  return {
    zone: zone.value.corners.map(place),
    points,
    initials: marks,
    entries: entries.value.map(({ point, runway, courseDeg, meetsNm }) => {
      const from = find(points, point)
      const turn = meetsNm ? fromAxis(find(ends, runway).axis, -meetsNm * NM_TO_M, 0) : meet(lineOf(runway), from, courseDeg + variation)
      const initial = marks.find((x) => x.runway === runway)
      if (!initial) throw new Error(`${field.id}: no initial point for runway ${runway}`)
      return { points: [from, turn, initial, find(ends, runway).axis], courseDeg, at: middle(from, turn) }
    }),
    exits: exits.value.map(({ point, runway, courseDeg, first }) => {
      const to = find(points, point)
      const turn = meet(lineOf(runway), to, courseDeg + variation)
      // From the far end of the runway used to take off.
      const last = ends.find((x) => x.other === runway)!.axis
      if (!first) return { points: [last, turn, to], courseDeg, at: middle(turn, to) }
      const leaves = fromAxis(last, -first.leavesNm * NM_TO_M, 0)
      const bend = meet({ ...leaves, deg: first.courseDeg + variation }, to, courseDeg + variation)
      return { points: [last, leaves, bend, to], courseDeg, at: middle(bend, to) }
    }),
  }
}
