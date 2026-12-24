import type { EventName } from '../data/schema'
import { flapLimit, groundVelocity, headingForTrack, heightFt, isTurning, linedUp, TOUCHDOWN_M, turnRadius, type FlightState, type Orders } from '../sim/flight'
import { onAxis, FT_TO_M, inside, KT_TO_MS, NM_TO_M, turnTo, type Point } from '../sim/geo'
import { atInitialDescent, atEntry, DESCENT_S, entryTime, fromField, INITIAL_M, pointAhead } from './arrival'
import { inCircuit, phaseOf, places, type Scenario } from './scenario'

/** Rolling out of the turn: a pilot already calls this leg. */
const JOINING_DEG = 30
/** On the final, the aircraft comes down only once it is closer to its heading. */
const LANDING_DEG = 15
/** The usual slope of a final. */
const SLOPE_DEG = 3
/** Height of that slope at this place, `along` the runway from its threshold. */
export const slopeHeightFt = (along: number) => ((TOUCHDOWN_M - along) * Math.tan((SLOPE_DEG * Math.PI) / 180)) / FT_TO_M
/** Out of the downwind leg by that much: the turn to the base leg has begun. */
const TURNING_DEG = 15
/** A pilot calls the base leg while reaching the turn. */
const NEAR_BASE_S = 5

/** The pilot judges the place this long before the descent, or as soon as the wide turn begins: time to look, then to talk. */
const JUDGE_S = 45
/** A message that comes sooner still speaks of this time around. */
const AHEAD_S = 75
/** A pilot calls the downwind leg while rolling out onto it. */
const NEAR_ENTRY_S = 10
/** Almost above the airfield: from this height, the pilot already sees the windsock. */
const OVER_FIELD_M = 2500
/** A pilot who leaves calls while reaching the limit of the control zone. */
const NEAR_ZONE_S = 10
/** A pilot calls a reporting point from that far, and has as much again to say it. */
const AROUND_POINT_M = 1.5 * NM_TO_M
const LONG_FINAL_M = 5 * NM_TO_M

/** Is the aircraft flying this leg, give or take a few degrees? Angle seen from the runway heading. */
function onLeg(s: Scenario, state: FlightState, fromRunwayDeg: number, tolerance = 5): boolean {
  const track = s.world.runway.deg + fromRunwayDeg * s.circuitSign
  const heading = headingForTrack(track, state.speedKt, s.world.wind)
  return Math.abs(turnTo(state.headingDeg, heading)) < tolerance
}

function arrivalOf(s: Scenario) {
  if (!s.exercise.arrival) throw new Error(`${s.exercise.id} has no arrival`)
  return s.exercise.arrival.value
}

/** Out of the control zone in so many seconds, straight on: by its side or by the top, whichever comes first. */
function outOfZone(s: Scenario, state: FlightState, inS = 0): boolean {
  if (!s.zone) throw new Error(`${s.airfield.id} has no control zone`)
  const v = groundVelocity(state, s.world.wind)
  const there = { x: state.x + v.x * inS, y: state.y + v.y * inS }
  return state.altitudeFt + (state.verticalFpm / 60) * inS > s.zone.ceilingFt || !inside(s.zone.corners, there)
}

/** Room needed to turn onto a line, matching how the flight model joins it. */
export const lead = (s: Scenario, state: FlightState) => 1.6 * turnRadius(state.speedKt, s.world.performance.bankDeg)

const stoppedAt = (state: FlightState, place: Point) =>
  state.onGround && state.speedKt < 0.5 && Math.hypot(state.x - place.x, state.y - place.y) < 5

/** In the middle of a 360, the aircraft goes through every heading: it is on none of the legs. */
const legEvents: readonly EventName[] = [
  'crosswindEstablished', 'downwindTurn', 'downwindJoined', 'midDownwind', 'abeamThreshold', 'nearBase', 'baseTurn', 'baseStarted', 'baseJoined',
  'baseEstablished', 'finalTurn', 'finalRollOut',
]

/** From the order itself: the turn has not begun yet at that very instant. */
const inFullTurn = (state: FlightState, { lateral }: Orders) => lateral.mode === 'fullTurn' && (state.turning?.sinceT !== lateral.sinceT || isTurning(state))

/** The last metres of the turn bring the aircraft slowly onto the line: it begins that much further. */
const ROLL_OUT_M = 600
/** Where the turn to the runway begins, before the threshold, for wings level at the right place on the final. */
export const lastTurnM = (s: Scenario) => (s.aircraft.lastTurn?.value.finalNm ?? Infinity) * NM_TO_M - TOUCHDOWN_M + ROLL_OUT_M

/** Before the end of the control zone: room for the tight turn, with some of the time left for the pilot to talk. */
const COME_BACK_ROOM_M = 5750
/** Room for the tight turn only. */
export const TIGHT_ROOM_M = 1800
/** Waiting for their break, the pilot decides there whether they go on along the runway or come back to the initial point. */
const breakLimitM = (s: Scenario) => Math.max(...(s.zone?.corners ?? []).map((p) => inCircuit(s, p).along)) - COME_BACK_ROOM_M

/** From the fast roll of a flight to the speed of the last exit, at the pace of a taxiing aircraft. */
const SLOWS_M = 700

/** Has the aircraft reached this point of the circuit? */
export function reached(s: Scenario, state: FlightState, orders: Orders, event: EventName): boolean {
  if (inFullTurn(state, orders) && legEvents.includes(event)) return false
  /** Seconds left before the aircraft joins the downwind leg from its wide turn. */
  const toEntry = (entryTime(orders) ?? Infinity) - state.t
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
    case 'fullTurnHalf':
      return orders.lateral.mode === 'fullTurn' && state.turning?.sinceT === orders.lateral.sinceT && state.turning.turnedDeg >= 180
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
      return onLeg(s, state, 180) && -along >= Math.max(out, s.spacingM) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'baseTurn':
      // The threshold is 45° behind (FAA AFH, chapter 8). After a break the leg is closer to the runway, but the
      // final needs the same length to come down.
      return onLeg(s, state, 180) && -along >= Math.max(out, s.spacingM)
    case 'baseStarted': {
      const turned = turnTo(s.world.runway.deg + 180, state.headingDeg) * s.circuitSign
      return along < 0 && turned >= TURNING_DEG && turned <= 90 + TURNING_DEG
    }
    case 'baseJoined':
      return onLeg(s, state, 270, JOINING_DEG)
    case 'baseEstablished':
      return onLeg(s, state, 270)
    case 'finalTurn':
      return onLeg(s, state, 270) && along < 0 && out <= lead(s, state)
    case 'finalRollOut':
      // A fast aircraft rolls out far from the runway line: the room it has depends on its turn.
      return onLeg(s, state, 0, JOINING_DEG) && along < 0 && Math.abs(out) < turnRadius(state.speedKt, s.world.performance.bankDeg) * 0.75
    case 'descentPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along < 0 && Math.abs(out) < 100 &&
        height >= slopeHeightFt(along)
    case 'finalEstablished':
      return onLeg(s, state, 0) && along < 0 && Math.abs(out) < 30
    case 'shortFinal':
      return along < 0 && Math.abs(out) < 30 && height <= 200
    case 'touchdown':
      return state.onGround
    case 'landed':
      return state.onGround && state.speedKt <= 12
    case 'nearLastExit':
      return state.onGround && onAxis(s.world.runway, state).along >= onAxis(s.world.runway, places(s).otherEnd).along - SLOWS_M
    case 'offRunway':
      return state.onGround && Math.abs(out) >= s.airfield.runway.value.widthM / 2
    case 'readyToTaxi':
    case 'vacated':
      return state.onGround && Math.abs(out) >= 60
    case 'parked':
      return stoppedAt(state, places(s).parking)
    case 'zoneLimit':
      return outOfZone(s, state)
    case 'nearZoneLimit':
      return outOfZone(s, state, NEAR_ZONE_S)
    case 'farAway':
      return fromField(s, state).m >= arrivalOf(s).farNm * NM_TO_M
    case 'inbound':
      return !state.onGround && fromField(s, state).offDeg < JOINING_DEG
    case 'nearPoint':
      return (pointAhead(s, state, orders)?.pastM ?? -Infinity) >= -AROUND_POINT_M
    case 'nearField': {
      // The reporting points are closer than that: the aircraft first passes the one it goes to.
      const ahead = pointAhead(s, state, orders)
      if (ahead) return ahead.pastM >= AROUND_POINT_M
      return fromField(s, state).m <= arrivalOf(s).nearNm * NM_TO_M
    }
    case 'overField':
      return fromField(s, state).m <= OVER_FIELD_M
    case 'entryAhead':
      return toEntry <= DESCENT_S + AHEAD_S
    case 'entryJudge':
      return toEntry <= DESCENT_S + JUDGE_S
    case 'entryDescent':
      return toEntry <= DESCENT_S
    case 'nearEntry':
      return toEntry <= NEAR_ENTRY_S || reached(s, state, orders, 'downwindEntry')
    case 'downwindEntry':
      if (orders.lateral.mode === 'orbit') return atEntry(s, state, orders.lateral)
      return onLeg(s, state, 180, JOINING_DEG) && out > s.spacingM / 2
    case 'baseEntry':
      return onLeg(s, state, 270, JOINING_DEG) && along < -s.spacingM / 2 && out <= s.spacingM
    case 'longFinal':
      return onLeg(s, state, 0, JOINING_DEG) && along < -LONG_FINAL_M / 2 && along >= -LONG_FINAL_M && Math.abs(out) < 600
    case 'initialDescent':
      return atInitialDescent(s, state, orders)
    case 'initial':
      return onLeg(s, state, 0, LANDING_DEG) && along < 0 && along >= -INITIAL_M && Math.abs(out) < 300
    case 'breakPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along >= 0 && Math.abs(out) < 300
    case 'nearBreak':
      return onLeg(s, state, 0, LANDING_DEG) && along >= -state.speedKt * KT_TO_MS * NEAR_BASE_S && Math.abs(out) < 300
    case 'breakLimit':
      return onLeg(s, state, 0, LANDING_DEG) && along >= breakLimitM(s)
    case 'lastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s)
    case 'nearLastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'flightClear':
      throw new Error('One aircraft does not tell for a whole flight: see `happened`')
  }
}
