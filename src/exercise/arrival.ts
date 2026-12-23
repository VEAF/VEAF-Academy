/**
 * The ways into the circuit, for an arrival. Everything is measured in the circuit itself: `along` the
 * runway from its threshold, `out` from the centre line towards the circuit side. So the same ways work for
 * both runways, whatever the direction the aircraft comes from.
 */
import type { Direction, OrderData } from '../data/schema'
import { turnRadius, type FlightState } from '../sim/flight'
import { fromAxis, NM_TO_M, norm360, turnTo, type Point } from '../sim/geo'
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

/** Where an arrival waits for its turn: outside the circuit, level with the beginning of the downwind leg. */
export const entryPlace = (s: Scenario): Point => at(s, s.runwayLengthM + 4000, s.spacingM + 4000)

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
    case 'entry': {
      const beyond = s.runwayLengthM + 9000
      if (out > 0 && along > s.runwayLengthM + 4000) return [here, entryPlace(s)]
      // From the other side: around the end of the runway, far from the aircraft that take off.
      if (out < s.spacingM && along > -2000) return [here, at(s, beyond, Math.min(out, 0)), at(s, beyond, wide), entryPlace(s)]
      if (out < 0) return [here, at(s, 0, Math.min(out, -3000)), at(s, beyond, -3000), at(s, beyond, wide), entryPlace(s)]
      return along < 0 && out < wide ? [here, at(s, -2000, wide + 1000), entryPlace(s)] : [here, entryPlace(s)]
    }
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
