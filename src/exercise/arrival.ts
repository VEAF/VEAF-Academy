/**
 * The ways into the circuit, for an arrival. Everything is measured in the circuit itself: `along` the
 * runway from its threshold, `out` from the centre line towards the circuit side. So the same ways work for
 * both runways, whatever the direction the aircraft comes from.
 */
import type { Direction, OrderData } from '../data/schema'
import { bankFor, headingForTrack, step as fly, turnRadius, usualBank, usualRadius, type Circle, type FlightState, type Orbit, type Orders } from '../sim/flight'
import { clamp, fromAxis, inside, KT_TO_MS, NM_TO_M, norm360, offSegment, onAxis, turnTo, type Point } from '../sim/geo'
import { pointsFor, type Named } from './chart'
import { ilsPlace } from './ils'
import { tacanPlace } from './tacan'
import { circuitCorners } from './reference'
import { inCircuit, initialFt, phaseOf, type Scenario } from './scenario'
import { slopeHeightFt } from './slope'

type Place = Exclude<Extract<OrderData, { do: 'goTo' }>['place'], 'downwind'>

export { slopeHeightFt }

export const at = (s: Scenario, along: number, out: number) => fromAxis(s.world.runway, along, out * s.circuitSign)
const fieldOf = (s: Scenario) => at(s, s.runwayLengthM / 2, 0)

/** From here, the place where the airfield is just on the left of the aircraft: the pilot looks at it from there. */
function besideField(s: Scenario, here: Point): Point {
  const field = fieldOf(s)
  const away = Math.hypot(field.x - here.x, field.y - here.y)
  const besideM = s.exercise.arrival?.value.besideM ?? 0
  if (away <= besideM) return field
  const deg = (Math.atan2(field.x - here.x, field.y - here.y) * 180) / Math.PI
  return fromAxis({ ...here, deg: norm360(deg + (Math.asin(besideM / away) * 180) / Math.PI) }, Math.sqrt(away ** 2 - besideM ** 2), 0)
}

/** How far the middle of the runway is, and how far off the nose. */
export function fromField(s: Scenario, state: FlightState): { m: number; offDeg: number } {
  const field = fieldOf(s)
  const bearing = (Math.atan2(field.x - state.x, field.y - state.y) * 180) / Math.PI
  return { m: Math.hypot(field.x - state.x, field.y - state.y), offDeg: Math.abs(turnTo(state.headingDeg, bearing)) }
}

/** Where the aircraft is, seen from the airfield: true degrees. */
export function bearingFromField(s: Scenario, p: Point): number {
  const field = fieldOf(s)
  return norm360((Math.atan2(p.x - field.x, p.y - field.y) * 180) / Math.PI)
}

/** The downwind leg begins at least this far past the end of the runway, for an arrival. */
const ENTRY_PAST_M = 2600
/** Where it begins, along the runway from its threshold. */
export const downwindStart = (s: Scenario): number => s.runwayLengthM + ENTRY_PAST_M
/** The entry may move away by such steps, up to that many, to leave the pilot enough time. */
const FURTHER_M = 250
const FURTHER_MOST = 18
/** The wide turn begins that far from the runway line, on the circuit side: the wind pushes an aircraft that follows the line. */
const BESIDE_M = 600
/** Between two ways, one degree less to turn is worth this many seconds: straight on for longer, rather than a loop. */
const PER_DEGREE_S = 1
/** From the beginning of the wide turn to the descent, at least: time to look, then to talk. */
const JUDGING_S = 25
/** At the height of the circuit this long before the leg, and no sooner: until then, the pilot sees the circuit from above. */
const EARLY_S = 5
/** That close to an altitude, the aircraft is there. */
const THERE_FT = 50
/** Wings almost level: on the leg. */
const LEVEL_DEG = 10
/** That close to the beginning of the leg, in radii of the wide turn, the aircraft is there. */
const NEAR_ENTRY = 0.6
/** Around the place where the pilot waits: a little wider than the tightest turn, for the wind. */
const WAITING_ROOM = 1.2
/** Rolling out of the wide turn. */
const ENTRY_DEG = 30
/** Nobody takes longer to get there. Beyond that, the way is wrong. */
export const LONGEST_S = 900

const side = (s: Scenario) => (s.circuitSign === 1 ? 'right' : 'left')

/** Has the aircraft reached the downwind leg, at the end of its wide turn? */
export function atEntry(s: Scenario, state: FlightState, { centre, radius, first }: Orbit): boolean {
  if (first && state.t < first.untilT) return false
  const end = entryPlace(s, { centre, radius })
  const downwind = headingForTrack(s.world.runway.deg + 180, state.speedKt, s.world.wind)
  return Math.hypot(state.x - end.x, state.y - end.y) < radius * NEAR_ENTRY && Math.abs(turnTo(state.headingDeg, downwind)) < ENTRY_DEG
}

/** On the downwind leg, that far from the runway. */
export const downwindLine = (s: Scenario, spacingM: number): Orders['lateral'] => ({ mode: 'line', axis: { ...at(s, 0, spacingM), deg: norm360(s.world.runway.deg + 180) } })

/** Seconds to go down from one altitude to the other: the flight itself says it. */
export function descentS(s: Scenario, state: FlightState, fromFt: number, toFt: number, fpm = s.world.performance.climbFpm): number {
  if (fromFt <= toFt + THERE_FT) return 0
  const orders: Orders = { ...levelAlong(s, state, []), lateral: { mode: 'heading', deg: state.headingDeg }, vertical: { mode: 'altitude', ft: toFt, fpm } }
  let now: FlightState = { ...state, altitudeFt: fromFt, verticalFpm: 0 }
  while (now.altitudeFt > toFt + THERE_FT) now = fly(now, orders, s.world)
  return now.t - state.t
}

/** When to leave this altitude to be at the height of the circuit just before that second. */
export const lateDescentT = (s: Scenario, state: FlightState, fromFt: number, joinT: number, fpm?: number): number =>
  joinT - EARLY_S - descentS(s, state, fromFt, s.patternAltitudeFt, fpm)

const costOf = (arriveT: number, turnedDeg: number) => arriveT + turnedDeg * PER_DEGREE_S

interface Way extends Orbit {
  arriveT: number
  descendT: number
  /** All the degrees turned on the way, left and right. */
  turnedDeg: number
}

/** In the control zone, on the side of the runway beside, too low to be above its circuit. */
const isOverOthers = (s: Scenario, now: FlightState): boolean =>
  now.altitudeFt < s.patternAltitudeFt + LEAST_ABOVE_FT - THERE_FT && inCircuit(s, now).out < inCircuit(s, s.parallel!.world.runway).out && inside(s.zone!.corners, now)

/**
 * This way to the downwind leg, with its times: when the aircraft gets there, and when it comes down from `highFt` to be at the
 * height of the circuit just before the end of its turn. The flight itself says it, wind included. Nothing: it never gets
 * there, or costs at least `most`, and there is no need to fly it to its end. `anywhere`: even over the runway beside.
 */
function timed(s: Scenario, state: FlightState, orders: Orders, orbit: Orbit, highFt: number, most = Infinity, anywhere = !s.parallel): Way | undefined {
  let arriveT: number | undefined
  let turnedDeg = 0
  const end = entryPlace(s, orbit)
  const fastest = (Math.max(state.speedKt, orders.speedKt) + s.world.wind.kt) * KT_TO_MS
  const joins: Orders = { ...orders, bankDeg: s.aircraft.circuitBankDeg.value, lateral: downwindLine(s, s.spacingM) }
  for (let now = state, before = state; now.t < state.t + LONGEST_S; before = now, now = fly(now, arriveT === undefined ? { ...orders, lateral: orbit } : joins, s.world)) {
    turnedDeg += Math.abs(turnTo(before.headingDeg, now.headingDeg))
    if (!anywhere && isOverOthers(s, now)) return undefined
    if (atEntry(s, now, orbit)) arriveT ??= now.t
    const off = turnTo(now.headingDeg, headingForTrack(s.world.runway.deg + 180, now.speedKt, s.world.wind))
    // At best: straight to the entry, and no more than what is left to turn.
    const soonest = arriveT ?? now.t + Math.max(Math.hypot(now.x - end.x, now.y - end.y) - orbit.radius * NEAR_ENTRY, 0) / fastest
    if (costOf(soonest, turnedDeg + Math.max(Math.abs(off) - LEVEL_DEG, 0)) >= most) return undefined
    if (arriveT !== undefined && Math.abs(off) < LEVEL_DEG) return { ...orbit, arriveT, descendT: lateDescentT(s, state, highFt, now.t), turnedDeg }
  }
  return undefined
}

/**
 * The way to the beginning of the downwind leg, above the circuit. It ends with a half circle from the runway line, on the
 * circuit side. To get there, the aircraft turns left or right, whatever is shorter. Too short to look, talk and come down:
 * the downwind leg begins further, without another turn.
 */
export function wideTurn(s: Scenario, state: FlightState, orders: Orders): Orbit {
  const radius = (s.spacingM - BESIDE_M) / 2
  const highFt = wideTurnFt(s, state)
  // An arrival may still be coming down to the altitude of this turn: the pilot looks at the circuit meanwhile.
  const readyT = state.t + Math.max(descentS(s, state, state.altitudeFt, highFt), JUDGING_S)
  const cost = (x?: Way) => (x ? costOf(x.arriveT, x.turnedDeg) : Infinity)
  let best: Way | undefined
  let tooShort: Way | undefined
  // Beside another runway, never over it, but for an aircraft that has no other way.
  for (const anywhere of s.parallel ? [false, true] : [true]) if (!best && !tooShort)
  // The side of the circuit first: it is often the right one, and the others stop sooner.
  for (const join of side(s) === 'left' ? (['left', 'right'] as const) : (['right', 'left'] as const)) for (let i = 0; i <= FURTHER_MOST; i++) {
    const orbit: Orbit = { mode: 'orbit', centre: at(s, s.runwayLengthM + ENTRY_PAST_M + i * FURTHER_M, BESIDE_M + radius), radius, turn: side(s), join }
    const way = timed(s, state, orders, orbit, highFt, cost(best), anywhere)
    if (way && way.descendT >= readyT) best = way
    else if (cost(way) < cost(tooShort)) tooShort = way
  }
  const chosen = best ?? tooShort
  if (!chosen) throw new Error('No wide turn gets to the downwind leg')
  return chosen
}

/** In the wide turn above the circuit, the bank of the fast turns, for an aircraft that would turn wider than that with the usual one. */
export const wideTurnBank = (s: Scenario, speedKt: number): number | undefined =>
  bankFor(speedKt, (s.spacingM - BESIDE_M) / 2) > usualBank(speedKt, s.world.performance) - 1 ? s.aircraft.circuitBankDeg.value : undefined

/** A whole turn from here, then the same way to the downwind leg. */
export function waitingTurn(s: Scenario, state: FlightState, orders: Orders): Orbit {
  const last = orders.lateral.mode === 'orbit' ? orders.lateral : wideTurn(s, state, orders)
  const radius = WAITING_ROOM * usualRadius(state.speedKt, s.world.performance)
  const centre = fromAxis({ x: state.x, y: state.y, deg: state.headingDeg }, 0, radius * s.circuitSign)
  const orbit: Orbit = { ...last, first: { centre, radius, untilT: state.t + (2 * Math.PI * radius) / (state.speedKt * KT_TO_MS) } }
  const way = timed(s, state, orders, orbit, orders.vertical.mode === 'altitude' ? orders.vertical.ft : state.altitudeFt, Infinity, true)
  if (!way) throw new Error('The waiting turn never gets to the downwind leg')
  return way
}

/** Where a wide turn meets the downwind leg. */
export const entryPlace = (s: Scenario, { centre, radius }: Circle): Point => fromAxis({ ...centre, deg: s.world.runway.deg }, 0, radius * s.circuitSign)

/** The second when the aircraft joins the downwind leg. Nothing: it is not on its way there. */
export const entryTime = ({ lateral }: Orders): number | undefined => (lateral.mode === 'orbit' ? lateral.arriveT : undefined)

/** Clear of the circuit on every side. */
const OUTSIDE_M = 4000
/** Beyond any turn onto the final. */
const LINE_UP_M = 12_000
/** Before that, the pilot is on the final or at the initial point, and follows the runway line. */
const LINE_END_M = 5000

/** The way around the zone passes this far from its middle, compared with its corners. */
const AROUND_ZONE = 1.25
const LOOK_EVERY_M = 200

/** `high`: mountains, nobody goes around the zone by this corner. */
type Corner = Point & { high?: true }

const middleOf = (zone: Point[]): Point => ({ x: zone.reduce((sum, p) => sum + p.x, 0) / zone.length, y: zone.reduce((sum, p) => sum + p.y, 0) / zone.length })

/** A reporting point that close to the limit of the zone is on it: the end of the way there may touch the zone. */
const ON_LIMIT_M = 1000

/** From one place to another without going through the control zone, both of them out of it, or on its limit. */
function aroundZone(zone: Corner[], from: Point, to: Point): Point[] {
  const middle = middleOf(zone)
  const corners = zone.map((p) => ({ ...p, x: middle.x + (p.x - middle.x) * AROUND_ZONE, y: middle.y + (p.y - middle.y) * AROUND_ZONE }))
  const onLimit = zone.some((p, i) => offSegment(p, zone[(i + 1) % zone.length]!, to) < ON_LIMIT_M)
  const isThere = (p: Point) => onLimit && Math.hypot(p.x - to.x, p.y - to.y) < 2 * ON_LIMIT_M
  const legs = (way: Point[]) => way.slice(1).map((end, i) => ({ start: way[i]!, end, m: Math.hypot(end.x - way[i]!.x, end.y - way[i]!.y) }))
  const clear = (way: Point[]) =>
    legs(way).every(({ start, end, m }) => {
      const n = Math.ceil(m / LOOK_EVERY_M)
      return Array.from({ length: n + 1 }, (_, i) => i / (n || 1)).map((x) => ({ x: start.x + (end.x - start.x) * x, y: start.y + (end.y - start.y) * x })).every((p) => isThere(p) || !inside(zone, p))
    })
  const shortest = (all: Corner[][]) => all.filter((x) => !x.some((p) => p.high)).map((x) => [from, ...x, to]).filter(clear).toSorted((a, b) => lengthOf(a) - lengthOf(b))[0]
  const few = shortest([[], ...corners.flatMap((a, i) => [[a], [a, corners.at(i - 1)!], [a, corners[(i + 1) % corners.length]!]])])
  if (few) return few
  // The other side of a zone with many corners.
  const run = (i: number, n: number, on: number) => Array.from({ length: n }, (_, k) => corners[(i + on * k + corners.length * n) % corners.length]!)
  return shortest(corners.flatMap((_, i) => corners.slice(3).flatMap((_, n) => [run(i, n + 3, 1), run(i, n + 3, -1)]))) ?? [from, to]
}

/** Sent to another point than the one on its way, an aircraft comes to it from straight outside: from that far, it turns there without cutting the zone. */
const STRAIGHT_IN_M = 0.8 * NM_TO_M

/** The way to the point where the downwind leg begins. */
function toDownwindPoint(s: Scenario, zone: Corner[], from: Point, point: Point): Point[] {
  const far = Math.hypot(from.x - point.x, from.y - point.y)
  if (s.gate === s.downwindGate || far < STRAIGHT_IN_M) return aroundZone(zone, from, point)
  const middle = middleOf(zone)
  const m = Math.hypot(point.x - middle.x, point.y - middle.y)
  const outside = { x: point.x + ((point.x - middle.x) / m) * STRAIGHT_IN_M, y: point.y + ((point.y - middle.y) / m) * STRAIGHT_IN_M }
  return [...aroundZone(zone, from, outside), point]
}

/** The high corner of the zone, and the direction of the runway line that leads away from it. */
const mountains = ({ zone }: Scenario) => zone?.corners.find((x) => x.high)
/** Along the runway line, away from the mountains around the zone. Without any: back to the approach. */
export function clearDeg(s: Scenario): number {
  const { deg } = s.world.runway
  const high = mountains(s)
  return high && onAxis(s.world.runway, high).along < 0 ? deg : norm360(deg + 180)
}
/** To get to that direction, +1 by the right. Almost the other way round: away from the mountains. */
export function clearSide(s: Scenario, { x, y, headingDeg }: FlightState): 1 | -1 {
  const high = mountains(s)
  const diff = turnTo(headingDeg, clearDeg(s))
  const off = high && Math.abs(diff) > TURN_BACK_DEG ? -turnTo(headingDeg, (Math.atan2(high.x - x, high.y - y) * 180) / Math.PI) : diff
  return off < 0 ? -1 : 1
}
const TURN_BACK_DEG = 120

/** Further than any flight goes before it turns back. */
const AWAY_M = 60_000

/** The reporting points that serve the runway in use: all of them, where the data have no ways of a chart. */
export const servingPoints = ({ chart, airfield, runway, otherRunway, runwayLengthM, world }: Scenario, ways: 'entries' | 'exits') =>
  chart ? pointsFor(chart, airfield, { name: runway, other: otherRunway, axis: world.runway, lengthM: runwayLengthM }, ways).flatMap((x) => (x.off ? [] : [x.point])) : []

/** How far this reporting point is for an arrival, which goes around the control zone. */
export const metresTo = (s: Scenario, { x, y }: Point, point: Point): number => lengthOf(s.zone ? toPoint(s, s.zone.corners, { x, y }, point) : [{ x, y }, point])

/** The way to this reporting point, around the control zone. With mountains around it: by another point, then across the zone. */
function toPoint({ chart }: Scenario, zone: Corner[], from: Point, point: Point & { by?: string }): Point[] {
  const by = chart?.points.find((x) => x.name === point.by)
  return by ? [...aroundZone(zone, from, by), point] : aroundZone(zone, from, point)
}

/**
 * The way in that is the shortest from here, for who names none. Among all the points of the chart when nothing gives the runway
 * in use: the way of the aircraft would tell it.
 */
export function usualEntry(s: Scenario, from: Point) {
  const points = (s.runwayKnown ? servingPoints(s, 'entries') : (s.chart?.points ?? [])).map((point) => ({ point, m: metresTo(s, from, point) }))
  return points.toSorted((a, b) => a.m - b.m)[0]?.point
}
/** The first way out of the list, for who names none. */
export const usualExit = (s: Scenario) => servingPoints(s, 'exits').at(0)

/** Past the crosswind leg by that much, a departure may turn. */
const PAST_CROSSWIND_M = 1000
/** From one place to another without going through the circuit of the runway in use. Without the first one. */
export function aroundCircuit(s: Scenario, from: Point, to: Point): Point[] {
  const corners: Corner[] = circuitCorners(s)
  // Beside another runway, only by the outside: on the inside, it is the circuit of the others.
  return aroundZone(s.parallel ? corners.map((p, i) => (i === 0 || i === 3 ? { ...p, high: true } : p)) : corners, from, to).slice(1)
}
/** On the runway line, out of the control zone: nobody crosses the line of the runway beside before that. */
function outOfZone(s: Scenario, zone: Point[], along: number): Point {
  while (inside(zone, at(s, along, 0))) along += LOOK_EVERY_M
  return at(s, along + OUT_BY_M, 0)
}
/** Out of the control zone by that much: room for the turn. */
const OUT_BY_M = 2000
/** Out by a point that the chart does not give for this runway: past the circuit first, then around it. Without the point. */
function clearOfCircuit(s: Scenario, state: FlightState, to: Point): Point[] {
  if (s.parallel && inCircuit(s, to).out < 0) {
    const out = outOfZone(s, s.zone!.corners, inCircuit(s, state).along)
    return [out, ...aroundZone(s.zone!.corners, out, to).slice(1, -1)]
  }
  const past = at(s, Math.max(inCircuit(s, state).along, inCircuit(s, circuitCorners(s)[0]).along + PAST_CROSSWIND_M), 0)
  return [past, ...aroundCircuit(s, past, to).slice(0, -1)]
}

/** The way through this reporting point. `named`: the one the pilot announced. Another one, or nothing: the usual one. */
function wayThrough(s: Scenario, state: FlightState, place: 'entryPoint' | 'downwindPoint' | 'exitPoint', named?: string): Point[] {
  const { chart, zone, airfield } = s
  const routes = airfield.visualRoutes?.[place === 'exitPoint' ? 'exits' : 'entries'].value ?? []
  if (!chart || !zone) throw new Error(`${airfield.id} has no reporting points`)
  const here = { x: state.x, y: state.y }
  const point = (place === 'downwindPoint' ? s.downwindGate : s.gate) ?? chart.points.find((x) => x.name === named) ?? (place === 'exitPoint' ? usualExit(s) : usualEntry(s, here))!
  if (place === 'downwindPoint') return [...toDownwindPoint(s, zone.corners, here, point), besideField(s, point)]
  if (place === 'entryPoint') return [...toPoint(s, zone.corners, here, point), besideField(s, point)]
  // As on the chart: along the runway line, then the course to the point. The aircraft may already be past that corner.
  const turns = chart.exits[routes.findIndex((r) => r.point === point.name && r.runway === s.runway)]?.points.slice(1, -1)
  const corner = turns ? turns.filter((x) => inCircuit(s, x).along > inCircuit(s, state).along) : s.gate ? [] : clearOfCircuit(s, state, point)
  const from = corner.at(-1) ?? here
  const deg = (Math.atan2(point.x - from.x, point.y - from.y) * 180) / Math.PI
  return [here, ...corner, point, fromAxis({ ...point, deg }, AWAY_M, 0)]
}

/** The reporting point the aircraft goes to, or has just left behind. `pastM`: how far behind it is. Before it, less than zero. */
export function pointAhead(s: Scenario, state: FlightState, { lateral }: Orders): { point: Named; pastM: number } | undefined {
  if (!s.points || lateral.mode !== 'path') return undefined
  const { points } = lateral
  const placeOf = (point: Point) => points.findIndex((p) => p.x === point.x && p.y === point.y)
  // The last one, when the way passes by another one before it.
  for (const point of s.chart!.points.toSorted((a, b) => placeOf(b) - placeOf(a))) {
    const index = placeOf(point)
    if (index < 0) return undefined
    const off = points.slice(1).map((end, i) => offSegment(points[i]!, end, state))
    const past = index < off.length && Math.min(...off.slice(index)) <= Math.min(...off.slice(0, index))
    const m = Math.hypot(point.x - state.x, point.y - state.y)
    return { point, pastM: past ? m : -m }
  }
  return undefined
}

/** Tighter than usual on the way to the initial point: from the chart to the runway line, or to turn back above the circuit. */
const TIGHT_DEG = 45
/** A faster aircraft banks more, up to the radius of an aircraft at 250 kt: there is no more room on the way of the chart. */
const TIGHT_M = 1690
export const tightDeg = (s: Scenario): number => Math.max(TIGHT_DEG, bankFor(phaseOf(s, 'arrival').speedKt, TIGHT_M))
/** Around the place where the tower makes the pilot wait, out of the control zone: the radius of an aircraft at 220 kt. */
const CIRCLE_M = 1310
/** How far ahead an aircraft looks on its way at least, in radii of a turn. */
const LEAST_AHEAD = 0.25
export const circleDeg = (speedKt: number): number => Math.max(TIGHT_DEG, bankFor(speedKt, CIRCLE_M))

/** Where the way of the chart from this reporting point meets the runway line. Nothing: the point does not serve this runway. */
export function entryTurn(s: Scenario, state: FlightState, orders: Orders): Point | undefined {
  const name = pointAhead(s, state, orders)?.point.name
  const index = s.airfield.visualRoutes?.entries.value.findIndex((x) => x.point === name && x.runway === s.runway) ?? -1
  return s.chart?.entries[index]?.points[1]
}

/**
 * From a reporting point to the initial point, along the way of the chart if it has one. Nothing: the aircraft does not come from a
 * point, or a tower sent it to one that does not serve this runway, or it has already looked at the airfield from above.
 */
export function entryRoute(s: Scenario, state: FlightState, orders: Orders): Extract<Orders['lateral'], { mode: 'path' }> | undefined {
  // Who waited there has turned beside the point, and still goes in by it.
  const waited = orders.lateral.mode === 'fullTurn' && s.gate
  const ahead = waited ? { point: waited, pastM: -1 } : pointAhead(s, state, orders)
  if (!ahead) return undefined
  const onChart = entryTurn(s, state, orders)
  const turn = onChart ?? (s.gate && s.airfield.visualRoutes ? undefined : at(s, -s.initialM - MEETS_BEFORE_M, 0))
  if (!turn) return undefined
  // A tower gives the circuit of the side where the aircraft is not. Without one, the pilot goes around it.
  const around = onChart || s.gate ? [] : aroundCircuit(s, ahead.point, turn).slice(0, -1)
  const { x, y } = around.at(-1) ?? ahead.point
  const angle = Math.abs(turnTo((Math.atan2(turn.x - x, turn.y - y) * 180) / Math.PI, s.world.runway.deg))
  const radius = turnRadius(phaseOf(s, 'arrival').speedKt, tightDeg(s))
  // Almost the other way round: two turns, with a leg across the runway line between them, on the side of the point.
  const { along, out } = inCircuit(s, turn)
  const across = angle > 90 ? [at(s, along, Math.sign(inCircuit(s, { x, y }).out - out) * 2.2 * radius)] : []
  const way = {
    mode: 'path' as const,
    points: [...(ahead.pastM < 0 ? [{ x: state.x, y: state.y }] : []), { x: ahead.point.x, y: ahead.point.y }, ...around, ...across, turn, at(s, 0, 0)],
    // Just what this turn needs: earlier, the aircraft would still be coming to the line at the initial point. For a way that is nearly
    // straight, that is nothing: an aircraft that has just turned at the point would swing from one side of it to the other.
    aheadM: radius * Math.max(Math.tan((Math.min(angle, 90) * Math.PI) / 360), LEAST_AHEAD),
  }
  const flown = { ...levelAlong(s, state, way.points, tightDeg(s)), lateral: way }
  return { ...way, arriveT: firstAtInitial(s, state, flown) }
}
/** A pilot calls a reporting point from that far, and has as much again to say it. Then the aircraft leaves for the circuit. */
export const AROUND_POINT_M = 1.5 * NM_TO_M
/** Without a way on the chart, the aircraft meets the runway line this far before the initial point. */
const MEETS_BEFORE_M = 2 * NM_TO_M
/** Along the runway line before the initial point: that close to it, and to its direction. */
const LINED_UP = { m: 100, deg: 5 }
/** Where a way to the initial point may meet the runway line, and how far aside it may begin. */
const MEETS_M = [-8000, -10_000, -12_000, -14_000, -16_000]
const ASIDE_M = [0, 5000, -5000, 8000, -8000]

/** Along these points, in level flight, at the speed of an arrival. */
function levelAlong(s: Scenario, state: FlightState, points: Point[], bankDeg?: number): Orders {
  const { speedKt, flapsDeg, gearDown } = phaseOf(s, 'arrival')
  return { lateral: { mode: 'path', points }, power: 'speed', speedKt, flapsDeg, gearDown, bankDeg, rotateKt: Infinity, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: 500 } }
}

/** Along the runway line, before the initial point. */
function isLinedUp(s: Scenario, state: FlightState): boolean {
  const { along, out } = inCircuit(s, state)
  const off = Math.abs(turnTo(state.headingDeg, headingForTrack(s.world.runway.deg, state.speedKt, s.world.wind)))
  return along <= -s.initialM && Math.abs(out) < LINED_UP.m && off < LINED_UP.deg
}

/** Does this way bring the aircraft along the runway line before the initial point, without coming back through the control zone? */
function linesUp(s: Scenario, state: FlightState, points: Point[]): boolean {
  const orders = levelAlong(s, state, points)
  // From above the airfield, the aircraft begins there: it must not come back.
  let hasLeft = false
  for (let now = state; now.t < state.t + LONGEST_S; now = fly(now, orders, s.world)) {
    if (isLinedUp(s, now)) return true
    // The way in through a reporting point is free: the others know that the pilot is there.
    const there = s.points || !s.zone ? inCircuit(s, now).along > 0 : inside(s.zone.corners, now)
    if (there && hasLeft) return false
    hasLeft ||= !there
  }
  return false
}

/** At the initial point, this close to the runway line, and to its direction. */
export const INITIAL_ASIDE_M = 300
const INITIAL_DEG = 15
/** Is this aircraft at its initial point, or past it, on its way to the runway? */
export function atInitial(s: Scenario, state: FlightState): boolean {
  const { along, out } = inCircuit(s, state)
  return along < 0 && along >= -s.initialM && Math.abs(out) < INITIAL_ASIDE_M && Math.abs(turnTo(state.headingDeg, headingForTrack(s.world.runway.deg, state.speedKt, s.world.wind))) < INITIAL_DEG
}

function firstAtInitial(s: Scenario, state: FlightState, orders: Orders): number | undefined {
  for (let now = state; now.t < state.t + LONGEST_S; now = fly(now, orders, s.world)) if (atInitial(s, now)) return now.t
  return undefined
}

/** The second when this way brings the aircraft to the initial point. */
export const initialTime = (s: Scenario, state: FlightState, points: Point[], bankDeg?: number): number | undefined =>
  firstAtInitial(s, state, levelAlong(s, state, points, bankDeg))

/** To level off gently at the altitude of the initial point. */
const LEVEL_OFF_S = 15
/** The descent takes this long to begin. */
const EASES_S = 5
/**
 * The same, or sooner: on this descent, the aircraft is no higher than the arrivals of the chart when it enters the control zone.
 * Then it is early at the altitude of the initial point.
 */
export function initialTimeByZone(s: Scenario, state: FlightState, points: Point[], fpm: number): number | undefined {
  const { zone, transitMaxFt } = s
  const initialT = initialTime(s, state, points)
  if (!zone || !transitMaxFt || initialT === undefined) return initialT
  const orders = levelAlong(s, state, points)
  let entersT = Infinity
  for (let now = state, was = inside(zone.corners, now); now.t < initialT; now = fly(now, orders, s.world)) {
    const there = inside(zone.corners, now)
    if (there && !was) entersT = now.t
    was = there
  }
  return Math.min(initialT, entersT - EASES_S + (60 * (transitMaxFt - initialFt(s))) / fpm + LEVEL_OFF_S)
}

/** At the altitude of the control zone this long before it: whoever comes in is level, and looks outside. */
const BEFORE_ZONE_S = 30
/** Level for that long at least at the beginning: the pilot says this altitude in the first message. */
const FIRST_CALL_S = 10
/** From above the control zone, when to leave this altitude to come in at `toFt`. */
export function zoneDescentT(s: Scenario, state: FlightState, orders: Orders, toFt: number): number {
  const { corners } = s.zone!
  let now = state
  while (now.t < state.t + LONGEST_S && !inside(corners, now)) now = fly(now, { ...orders, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: 500 } }, s.world)
  return Math.max(state.t + FIRST_CALL_S, now.t - BEFORE_ZONE_S - LEVEL_OFF_S - (60 * Math.max(state.altitudeFt - toFt, 0)) / s.exercise.arrival!.value.descentFpm)
}

/** How long before the initial point the descent begins. */
const toInitialS = (s: Scenario, state: FlightState, orders: Orders): number =>
  (60 * (state.altitudeFt - initialFt(s))) / initialFpm(s, orders) + LEVEL_OFF_S
/** The rate of this descent. */
export const initialFpm = (s: Scenario, { lateral }: Orders): number =>
  (lateral.mode === 'path' ? lateral.descentFpm : undefined) ?? s.exercise.arrival!.value.descentFpm

/** Is it time to come down to the altitude of the initial point? */
export const atInitialDescent = (s: Scenario, state: FlightState, orders: Orders): boolean =>
  orders.lateral.mode === 'path' && state.t >= (orders.lateral.arriveT ?? Infinity) - toInitialS(s, state, orders)

const lengthOf = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y), 0)

const AWAY_SIDE_M = 6000
/** By the reporting points, from above the airfield to the initial point: away from the circuit, on its other side. */
export function wayAway(s: Scenario, { x, y }: FlightState): Point[] {
  // Straight away from it first: turning towards the line, the aircraft would take the end of it for its way.
  // Beside another runway, its circuit is there: on the outside then, further than the downwind leg.
  const aside = s.parallel ? s.spacingM + OUTSIDE_M : -AWAY_SIDE_M
  return [{ x, y }, at(s, 0, aside), at(s, -LINE_UP_M + 3000, aside), at(s, -LINE_UP_M, 0), at(s, -LINE_END_M, 0)]
}

/** The way there from here. It goes around the circuit, never through it. `named`: what the pilot announced. */
export function wayTo(s: Scenario, state: FlightState, place: Place, named?: string): Point[] {
  if (place === 'initialAgain') return wayAround(s, state)
  const usual = usualWay(s, state, place, named)
  if (place !== 'initial' || linesUp(s, state, usual)) return usual
  // Too short to be along the runway at the initial point: the shortest of the longer ways.
  const ways = MEETS_M.flatMap((x) => ASIDE_M.map((aside) => [{ x: state.x, y: state.y }, ...(aside ? [at(s, x, aside)] : []), at(s, x, 0), at(s, 0, 0)]))
  // Each try flies the whole way: too long for one image if they were all compared.
  return ways.toSorted((a, b) => lengthOf(a) - lengthOf(b)).find((points) => linesUp(s, state, points)) ?? usual
}

/** The way back to the initial point turns this far before the threshold, or before the initial point: there is time to line up. */
const BACK_M = 6800
const BACK_BEFORE_M = 1244
/** Around again above the legs of the circuit, then past its base leg, without leaving the control zone. */
function wayAround(s: Scenario, state: FlightState): Point[] {
  const { along } = inCircuit(s, state)
  const crosswind = Math.max(along + 200, inCircuit(s, circuitCorners(s)[0]).along)
  const back = Math.max(BACK_M, Math.round(s.initialM) + BACK_BEFORE_M)
  return [{ x: state.x, y: state.y }, at(s, crosswind, 0), at(s, crosswind, s.spacingM), at(s, -back, s.spacingM), at(s, -back, 0), at(s, -LINE_END_M, 0)]
}

/**
 * From above the airfield to the final, on each side: further out than the circuit on its side, closer on the other one, where
 * nobody flies. From elsewhere, the usual way.
 */
export function waysToFinal(s: Scenario, state: FlightState): Point[][] {
  const { along, out } = inCircuit(s, state)
  const wide = s.spacingM + OUTSIDE_M
  if (Math.abs(out) >= OUTSIDE_M || Math.abs(along) >= OUTSIDE_M) return [wayTo(s, state, 'final')]
  return (s.parallel ? [wide] : [wide, -OUTSIDE_M]).map((aside) => [{ x: state.x, y: state.y }, at(s, 0, aside), at(s, -LINE_UP_M + 3000, aside), at(s, -LINE_UP_M, 0), at(s, -LINE_END_M, 0)])
}

/** Beside the downwind leg, where a way to the base leg begins with mountains around. */
const CLOSER_M = 500

function usualWay(s: Scenario, state: FlightState, place: Exclude<Place, 'initialAgain'>, named?: string): Point[] {
  const { along, out } = inCircuit(s, state)
  const here = { x: state.x, y: state.y }
  const wide = s.spacingM + OUTSIDE_M
  switch (place) {
    case 'entryPoint':
    case 'downwindPoint':
    case 'exitPoint':
      return wayThrough(s, state, place, named)
    case 'field': {
      const back = besideField(s, here)
      // Straight out on the runway line, beside another runway: it turns back by the outside, or it comes back on the side of the others.
      const straightOut = s.parallel && along > wide && Math.abs(out) < OUTSIDE_M / 2 && Math.abs(turnTo(state.headingDeg, s.world.runway.deg)) < 90
      return straightOut ? [here, at(s, along + OUT_BY_M, wide), back] : [here, back]
    }
    case 'base': {
      // Where an aircraft of the circuit flies it.
      const x = -s.spacingM - usualRadius(phaseOf(s, 'base').speedKt, s.world.performance)
      // With mountains there, closer to the circuit.
      const high = mountains(s)
      const aside = high && inCircuit(s, high).along < 0 ? CLOSER_M : 3000
      const start = [at(s, x, s.spacingM + aside), at(s, x, 0)]
      // From above the airfield: a line that the aircraft meets again, whatever the side it turns to.
      if (Math.abs(along) < OUTSIDE_M && Math.abs(out) < OUTSIDE_M) return [at(s, -2000, -OUTSIDE_M), at(s, -2000, wide + 1000), ...start]
      return along > x + 3000 && out < wide ? [here, at(s, 0, wide + 1000), ...start] : [here, ...start]
    }
    case 'final':
    case 'initial': {
      // It stops well before the runway: an aircraft above the airfield would take the end of it for the way.
      const line = [at(s, -LINE_UP_M, 0), at(s, -LINE_END_M, 0)]
      if (along < -LINE_UP_M / 2 && Math.abs(out) < OUTSIDE_M) {
        // Too close to roll out on the line in time: further back first.
        return Math.abs(out) < -LINE_END_M - along ? [at(s, along, 0), at(s, 0, 0)] : [here, ...line]
      }
      const towards = out < 0 && !s.parallel ? -1 : 1
      const corner = at(s, -LINE_UP_M + 3000, towards * wide)
      return along > 0 && Math.abs(out) < wide ? [here, at(s, 0, towards * wide), corner, ...line] : [here, corner, ...line]
    }
  }
}

export const bearings: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 }
export const directions = Object.keys(bearings) as Direction[]

/** The direction that is closest to this one. */
export const directionOf = (deg: number): Direction =>
  directions.reduce((best, x) => (Math.abs(turnTo(bearings[x], deg)) < Math.abs(turnTo(bearings[best], deg)) ? x : best))

/**
 * The altitude of the wide turn above the circuit. Inside the control zone, the aircraft is already above it, after a look at
 * the airfield. From outside, it goes under the ceiling: no higher than the arrivals of the chart. `climbs`: this way passes above
 * the circuit. Another one goes around it, and nobody climbs for it.
 */
export function wideTurnFt(s: Scenario, state: FlightState, climbs = true): number {
  const { zone, transitMaxFt = Infinity } = s
  const least = s.patternAltitudeFt + LEAST_ABOVE_FT
  // Where the arrivals of the chart are too low for that, the turn is above the whole zone.
  const aboveZone = !s.gate && zone && transitMaxFt < least && zone.ceilingFt <= transitMaxFt && (climbs || state.altitudeFt > transitMaxFt + THERE_FT)
  return Math.max(usualTurnFt(s, state), aboveZone ? least : 0)
}
/** Whoever flies above the circuit is that far above it. */
const LEAST_ABOVE_FT = 1000
function usualTurnFt(s: Scenario, state: FlightState): number {
  const high = aboveCircuitFt(s, s.exercise.arrival!.value.overheadFt)
  if (s.zone && !inside(s.zone.corners, state)) return Math.min(high, s.transitMaxFt ?? Infinity)
  // By the reporting points too, who has looked at the airfield from above the zone stays there.
  return state.altitudeFt > high + THERE_FT ? (s.overheadFt ?? high) : high
}

/** An altitude, from a height above the circuit. By the reporting points, nobody flies higher than the chart allows. */
export const aboveCircuitFt = (s: Scenario, ft: number): number =>
  s.points ? Math.min(s.patternAltitudeFt + ft, s.transitMaxFt ?? Infinity) : s.patternAltitudeFt + ft

/** The distances of the exercises are made for this speed. */
const USUAL_KT = 250
/** Further than that, « au nord » would not be true any more. */
const MOST_LEAN_DEG = 40

/** On the way to the airfield, coming from there. */
export function arrivalState(s: Scenario): FlightState {
  const { speedKt, flapsDeg, gearDown, speedBrake } = phaseOf(s, 'arrival')
  if (s.instruments) return { ...(s.tacan ? tacanPlace : ilsPlace)(s, speedKt), t: 0, altitudeFt: s.arrivalFt!, speedKt, verticalFpm: 0, flapsDeg, gearDown, speedBrake, onGround: false }
  const { points, ...arrival } = s.exercise.arrival!.value
  // A faster aircraft begins further: the pilot has as much time to talk.
  const startNm = arrival.nearNm + ((s.points ? points!.startNm : arrival.startNm) - arrival.nearNm) * Math.max(speedKt / USUAL_KT, 1)
  // With a tower: from the side of the reporting point, so that the way there does not follow the limit of the zone.
  const field = fieldOf(s)
  // With mountains on one side of the zone, everybody comes from the other one, on the side of a point that is clear of them.
  const clear = s.zone?.corners.some((x) => x.high) ? s.chart!.points.filter((x) => !x.by) : []
  const leans = (clear.length || !s.gate ? clear : [s.gate]).map((p) => turnTo(bearings[s.from], (Math.atan2(p.x - field.x, p.y - field.y) * 180) / Math.PI))
  const lean = leans.toSorted((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0
  const deg = bearings[s.from] + clamp(lean, -MOST_LEAN_DEG, MOST_LEAN_DEG)
  return {
    ...fromAxis({ ...field, deg }, startNm * NM_TO_M, 0),
    t: 0, altitudeFt: s.arrivalFt!, headingDeg: norm360(deg + 180), speedKt, verticalFpm: 0, flapsDeg, gearDown, speedBrake, onGround: false,
  }
}

/**
 * Is the base leg on the side the aircraft comes from? From the other one, it would cut the final. Beyond the
 * other end of the runway, close to its line, both sides are as good.
 */
export function baseIsOnTheWay(s: Scenario, p: Point): boolean {
  const { along, out } = inCircuit(s, p)
  return out > -Math.max(along, 0) / 3
}
