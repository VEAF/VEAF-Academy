/**
 * The ways into the circuit, for an arrival. Everything is measured in the circuit itself: `along` the
 * runway from its threshold, `out` from the centre line towards the circuit side. So the same ways work for
 * both runways, whatever the direction the aircraft comes from.
 */
import type { Direction, OrderData } from '../data/schema'
import { headingForTrack, step as fly, turnRadius, type Circle, type FlightState, type Orbit, type Orders } from '../sim/flight'
import { fromAxis, KT_TO_MS, NM_TO_M, norm360, turnTo, type Point } from '../sim/geo'
import { inCircuit, phaseOf, type Scenario } from './scenario'

type Place = Extract<OrderData, { do: 'goTo' }>['place']

const at = (s: Scenario, along: number, out: number) => fromAxis(s.world.runway, along, out * s.circuitSign)
const fieldOf = (s: Scenario) => at(s, s.runwayLengthM / 2, 0)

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
const ENTRY_PAST_M = 2000
/** The entry may move away by such steps, up to that many, to leave the pilot enough time. */
const FURTHER_M = 250
const FURTHER_MOST = 15
/** The wide turn begins that far from the runway line, on the circuit side: the wind pushes an aircraft that follows the line. */
const BESIDE_M = 600
/** Losing more than that is a whole turn for nothing. */
const EXTRA_TURN_S = 60
/** Time to lose the height between the wide turn and the circuit, levelling off included. */
export const DESCENT_S = 75
/** From the beginning of the wide turn to the downwind leg, at least: time to look, to talk, then to come down. */
const WIDE_TURN_S = DESCENT_S + 25
/** Around the place where the pilot waits: a little wider than the tightest turn, for the wind. */
const WAITING_ROOM = 1.2
/** Rolling out of the wide turn. */
const ENTRY_DEG = 30
/** Nobody takes longer to get there. Beyond that, the way is wrong. */
const LONGEST_S = 900

const side = (s: Scenario) => (s.circuitSign === 1 ? 'right' : 'left')

/** Has the aircraft reached the downwind leg, at the end of its wide turn? */
export function atEntry(s: Scenario, state: FlightState, { centre, radius, first }: Orbit): boolean {
  if (first && state.t < first.untilT) return false
  const end = entryPlace(s, { centre, radius })
  const downwind = headingForTrack(s.world.runway.deg + 180, state.speedKt, s.world.wind)
  return Math.hypot(state.x - end.x, state.y - end.y) < radius * 0.6 && Math.abs(turnTo(state.headingDeg, downwind)) < ENTRY_DEG
}

/** The second when the aircraft gets to the downwind leg this way: the flight itself says it, wind included. */
function arrivalTime(s: Scenario, state: FlightState, orders: Orders, orbit: Orbit): number {
  for (let now = state; now.t < state.t + LONGEST_S; now = fly(now, { ...orders, lateral: orbit }, s.world)) {
    if (atEntry(s, now, orbit)) return now.t
  }
  throw new Error('The wide turn never gets to the downwind leg')
}

/**
 * The way to the beginning of the downwind leg, above the circuit: it always turns towards the circuit
 * side, and ends with a half circle from the runway line. Too short to look, talk and come down, or
 * longer by a whole turn: the downwind leg begins further.
 */
export function wideTurn(s: Scenario, state: FlightState, orders: Orders): Orbit {
  const radius = (s.spacingM - BESIDE_M) / 2
  const ways = Array.from({ length: FURTHER_MOST + 1 }, (_, i) => {
    const orbit: Orbit = { mode: 'orbit', centre: at(s, s.runwayLengthM + ENTRY_PAST_M + i * FURTHER_M, BESIDE_M + radius), radius, turn: side(s) }
    return { ...orbit, arriveT: arrivalTime(s, state, orders, orbit) }
  })
  const longEnough = ways.filter((x) => x.arriveT - state.t >= WIDE_TURN_S)
  const soonest = Math.min(...longEnough.map((x) => x.arriveT))
  return longEnough.find((x) => x.arriveT < soonest + EXTRA_TURN_S) ?? ways.reduce((best, x) => (x.arriveT > best.arriveT ? x : best))
}

/** A whole turn from here, then the same way to the downwind leg. */
export function waitingTurn(s: Scenario, state: FlightState, orders: Orders): Orbit {
  const last = orders.lateral.mode === 'orbit' ? orders.lateral : wideTurn(s, state, orders)
  const radius = WAITING_ROOM * turnRadius(state.speedKt, s.world.performance.bankDeg)
  const centre = fromAxis({ x: state.x, y: state.y, deg: state.headingDeg }, 0, radius * s.circuitSign)
  const orbit: Orbit = { ...last, first: { centre, radius, untilT: state.t + (2 * Math.PI * radius) / (state.speedKt * KT_TO_MS) } }
  return { ...orbit, arriveT: arrivalTime(s, state, orders, orbit) }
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

/** The way there from here. It goes around the circuit, never through it. */
export function wayTo(s: Scenario, state: FlightState, place: Place): Point[] {
  const { along, out } = inCircuit(s, state)
  const here = { x: state.x, y: state.y }
  const wide = s.spacingM + OUTSIDE_M
  switch (place) {
    case 'field':
      return [here, fieldOf(s)]
    case 'base': {
      // Where an aircraft of the circuit flies it.
      const x = -s.spacingM - turnRadius(phaseOf(s, 'base').speedKt, s.world.performance.bankDeg)
      const start = [at(s, x, s.spacingM + 3000), at(s, x, 0)]
      // From above the airfield: a line that the aircraft meets again, whatever the side it turns to.
      if (Math.abs(along) < OUTSIDE_M && Math.abs(out) < OUTSIDE_M) return [at(s, -2000, -OUTSIDE_M), at(s, -2000, wide + 1000), ...start]
      return along > x + 3000 && out < wide ? [here, at(s, 0, wide + 1000), ...start] : [here, ...start]
    }
    case 'final':
    case 'initial': {
      // It stops well before the runway: an aircraft above the airfield would take the end of it for the way.
      const line = [at(s, -LINE_UP_M, 0), at(s, -LINE_END_M, 0)]
      if (along < -LINE_UP_M / 2 && Math.abs(out) < OUTSIDE_M) return [at(s, along, 0), at(s, 0, 0)]
      const towards = out < 0 ? -1 : 1
      const corner = at(s, -LINE_UP_M + 3000, towards * wide)
      return along > 0 && Math.abs(out) < wide ? [here, at(s, 0, towards * wide), corner, ...line] : [here, corner, ...line]
    }
  }
}

const bearings: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 }
export const directions = Object.keys(bearings) as Direction[]

/** The direction that is closest to this one. */
export const directionOf = (deg: number): Direction =>
  directions.reduce((best, x) => (Math.abs(turnTo(bearings[x], deg)) < Math.abs(turnTo(bearings[best], deg)) ? x : best))

/** On the way to the airfield, coming from there. */
export function arrivalState(s: Scenario): FlightState {
  const { startNm, cruiseFt } = s.exercise.arrival!.value
  const { speedKt, flapsDeg, gearDown } = phaseOf(s, 'arrival')
  const deg = bearings[s.from]
  return {
    ...fromAxis({ ...fieldOf(s), deg }, startNm * NM_TO_M, 0),
    t: 0, altitudeFt: s.patternAltitudeFt + cruiseFt, headingDeg: norm360(deg + 180), speedKt, verticalFpm: 0, flapsDeg, gearDown, onGround: false,
  }
}

/**
 * Is the base leg on the side the aircraft comes from? From the other one, it would cut the final. Beyond the
 * other end of the runway, close to its line, both sides are as good.
 */
export function baseIsOnTheWay(s: Scenario, p: Point): boolean {
  const { along, out } = inCircuit(s, p)
  return out > -Math.max(along, 0) / 4
}
