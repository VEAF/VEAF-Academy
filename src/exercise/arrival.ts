/**
 * The ways into the circuit, for an arrival. Everything is measured in the circuit itself: `along` the
 * runway from its threshold, `out` from the centre line towards the circuit side. So the same ways work for
 * both runways, whatever the direction the aircraft comes from.
 */
import type { Direction, OrderData } from '../data/schema'
import { turnRadius, type FlightState } from '../sim/flight'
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

/** The downwind leg begins here for an arrival, past the end of the runway. */
const ENTRY_PAST_M = 2000
/** Time to lose the height between the wide turn and the circuit, levelling off included. */
const DESCENT_S = 75

/** Nobody flies the wide turn slower. */
const SLOWEST_KT = 100

/** The wide turn of an arrival, above the circuit. It crosses the runway line, then touches the beginning of the downwind leg. */
export function wideTurn(s: Scenario): { centre: Point; radius: number; turn: 'left' | 'right' } {
  const radius = s.spacingM / 2
  return { centre: at(s, s.runwayLengthM + ENTRY_PAST_M, radius), radius, turn: s.circuitSign === 1 ? 'right' : 'left' }
}

/** Where the downwind leg begins. */
export const entryPlace = (s: Scenario): Point => at(s, s.runwayLengthM + ENTRY_PAST_M, s.spacingM)

/** Seconds along the wide turn, from here to the beginning of the downwind leg. */
export function secondsToEntry(s: Scenario, state: FlightState): number {
  const { radius } = wideTurn(s)
  return ((360 - turned(s, state)) * Math.PI * radius) / 180 / (Math.max(state.speedKt, SLOWEST_KT) * KT_TO_MS)
}

/** Degrees flown around the wide turn since the beginning of the downwind leg, from 0 to 360. */
function turned(s: Scenario, state: Point): number {
  const { along, out } = inCircuit(s, state)
  return norm360((Math.atan2(s.runwayLengthM + ENTRY_PAST_M - along, out - s.spacingM / 2) * 180) / Math.PI)
}

/** Seconds left before the descent has to begin. Nothing: the aircraft is not on the wide turn, or it is too late for this time around. */
export function descentIn(s: Scenario, state: FlightState, offM: number): number | undefined {
  const { centre, radius } = wideTurn(s)
  if (Math.abs(Math.hypot(state.x - centre.x, state.y - centre.y) - radius) > offM) return undefined
  const along = s.world.runway.deg + 180 + turned(s, state) * s.circuitSign
  if (Math.abs(turnTo(state.headingDeg, along)) > 60) return undefined
  return secondsToEntry(s, state) - DESCENT_S
}

/** Clear of the circuit on every side. */
const OUTSIDE_M = 4000
/** Beyond any turn onto the final. */
const LINE_UP_M = 12_000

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
      const line = [at(s, -LINE_UP_M, 0), at(s, 0, 0)]
      if (along < -LINE_UP_M / 2 && Math.abs(out) < OUTSIDE_M) return [at(s, along, 0), at(s, 0, 0)]
      const side = out < 0 ? -1 : 1
      const corner = at(s, -LINE_UP_M + 3000, side * wide)
      return along > 0 && Math.abs(out) < wide ? [here, at(s, 0, side * wide), corner, ...line] : [here, corner, ...line]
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

/** Is the base leg on the side this flight comes from? From the other one, the aircraft would cut the final. */
export const baseIsOnTheWay = (s: Scenario): boolean => inCircuit(s, arrivalState(s)).out > 0
