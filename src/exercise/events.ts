import type { EventName } from '../data/schema'
import { flapLimit, headingForTrack, heightFt, linedUp, TOUCHDOWN_M, turnRadius, type FlightState } from '../sim/flight'
import { FT_TO_M, KT_TO_MS, turnTo, type Point } from '../sim/geo'
import { inCircuit, phaseOf, places, type Scenario } from './scenario'

/** Rolling out of the turn: a pilot already calls this leg. */
const JOINING_DEG = 30
/** On the final, the aircraft comes down only once it is closer to its heading. */
const LANDING_DEG = 15
/** The usual slope of a final. */
const SLOPE_DEG = 3
/** Out of the downwind leg by that much: the turn to the base leg has begun. */
const TURNING_DEG = 15
/** A pilot calls the base leg while reaching the turn. */
const NEAR_BASE_S = 5

/** Is the aircraft flying this leg, give or take a few degrees? Angle seen from the runway heading. */
function onLeg(s: Scenario, state: FlightState, fromRunwayDeg: number, tolerance = 5): boolean {
  const track = s.world.runway.deg + fromRunwayDeg * s.circuitSign
  const heading = headingForTrack(track, state.speedKt, s.world.wind)
  return Math.abs(turnTo(state.headingDeg, heading)) < tolerance
}

/** Room needed to turn onto a line, matching how the flight model joins it. */
const lead = (s: Scenario, state: FlightState) => 1.6 * turnRadius(state.speedKt, s.world.performance.bankDeg)

const stoppedAt = (state: FlightState, place: Point) =>
  state.onGround && state.speedKt < 0.5 && Math.hypot(state.x - place.x, state.y - place.y) < 5

/** Has the aircraft reached this point of the circuit? */
export function reached(s: Scenario, state: FlightState, event: EventName): boolean {
  const { along, out } = inCircuit(s, state)
  const height = heightFt(state, s.world)
  switch (event) {
    case 'now':
      return true
    case 'nearHoldingPoint': {
      const { holdingPoint, holdingTurn } = places(s)
      const away = Math.hypot(state.x - holdingPoint.x, state.y - holdingPoint.y)
      return state.onGround && away <= Math.hypot(holdingTurn.x - holdingPoint.x, holdingTurn.y - holdingPoint.y)
    }
    case 'holdingPoint':
      return stoppedAt(state, places(s).holdingPoint)
    case 'onRunway':
      return state.onGround && Math.abs(out) < s.airfield.runway.value.widthM / 2
    case 'linedUp':
      return state.onGround && linedUp(state, s.world.runway, { m: 3, deg: 2 })
    case 'liftOff':
      return !state.onGround
    case 'airborne':
      return !state.onGround && height >= 50
    case 'crosswindTurn':
      // Past the end of the runway and less than 300 ft below the circuit (FAA AFH, chapter 8).
      return along > s.runwayLengthM && state.altitudeFt >= s.patternAltitudeFt - 300
    case 'crosswindEstablished':
      return onLeg(s, state, 90)
    case 'downwindTurn':
      return onLeg(s, state, 90) && out >= s.spacingM - lead(s, state)
    case 'downwindJoined':
      return onLeg(s, state, 180, JOINING_DEG)
    case 'midDownwind':
      return onLeg(s, state, 180) && along <= s.runwayLengthM / 2
    case 'abeamThreshold':
      return onLeg(s, state, 180) && along <= 0
    case 'flapSpeed':
      return state.speedKt <= flapLimit(s.world.performance, phaseOf(s, 'approach').flapsDeg)
    case 'nearBase':
      return onLeg(s, state, 180) && -along >= out - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'baseTurn':
      // The threshold is 45° behind (FAA AFH, chapter 8).
      return onLeg(s, state, 180) && -along >= out
    case 'baseStarted': {
      const turned = turnTo(s.world.runway.deg + 180, state.headingDeg) * s.circuitSign
      return along < 0 && turned >= TURNING_DEG && turned <= 90 + TURNING_DEG
    }
    case 'baseJoined':
      return onLeg(s, state, 270, JOINING_DEG)
    case 'baseEstablished':
      return onLeg(s, state, 270)
    case 'finalTurn':
      return onLeg(s, state, 270) && out <= lead(s, state)
    case 'finalRollOut':
      // A fast aircraft rolls out far from the runway line: the room it has depends on its turn.
      return onLeg(s, state, 0, JOINING_DEG) && along < 0 && Math.abs(out) < turnRadius(state.speedKt, s.world.performance.bankDeg) * 0.75
    case 'descentPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along < 0 && Math.abs(out) < 100 &&
        height * FT_TO_M >= (TOUCHDOWN_M - along) * Math.tan((SLOPE_DEG * Math.PI) / 180)
    case 'finalEstablished':
      return onLeg(s, state, 0) && along < 0 && Math.abs(out) < 30
    case 'shortFinal':
      return along < 0 && Math.abs(out) < 30 && height <= 200
    case 'touchdown':
      return state.onGround
    case 'landed':
      return state.onGround && state.speedKt <= 12
    case 'offRunway':
      return state.onGround && Math.abs(out) >= s.airfield.runway.value.widthM / 2
    case 'vacated':
      return state.onGround && Math.abs(out) >= 60
    case 'parked':
      return stoppedAt(state, places(s).parking)
  }
}
