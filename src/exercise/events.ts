import type { EventName } from '../data/schema'
import { AIR_KT_S, BRAKE_KT_S, flapLimit, groundVelocity, headingForTrack, heightFt, isTurning, linedUp, step as fly, TOUCHDOWN_M, turnRadius, type FlightState, type Orders } from '../sim/flight'
import { onAxis, FT_TO_M, inside, KT_TO_MS, NM_TO_M, turnTo, type Point } from '../sim/geo'
import { atInitial, atInitialDescent, atEntry, DESCENT_S, entryTime, fromField, INITIAL_ASIDE_M, pointAhead } from './arrival'
import { inCircuit, phaseOf, places, turnsAtM, type Scenario } from './scenario'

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
/** A message about a place is right that long before the place, but never on the leg before. */
const SOON_S = 15
/** A pilot calls the downwind leg while rolling out onto it. */
const NEAR_ENTRY_S = SOON_S
/** Almost above the airfield: from this height, the pilot already sees the windsock. */
const OVER_FIELD_M = 2500
/** A pilot who leaves calls while reaching the limit of the control zone. */
const NEAR_ZONE_S = SOON_S
/** A pilot calls a reporting point from that far, and has as much again to say it. */
const AROUND_POINT_M = 1.5 * NM_TO_M
const LONG_FINAL_M = 5 * NM_TO_M

/** Is the aircraft flying this leg, give or take a few degrees? Angle seen from the runway heading. */
function onLeg(s: Scenario, state: FlightState, fromRunwayDeg: number, tolerance = 5): boolean {
  const track = s.world.runway.deg + fromRunwayDeg * s.circuitSign
  const heading = headingForTrack(track, state.speedKt, s.world.wind)
  return Math.abs(turnTo(state.headingDeg, heading)) < tolerance
}

/** A fast aircraft rolls out far from the runway line: the room it has depends on its turn. */
const rollOutM = (s: Scenario, speedKt: number) => turnRadius(speedKt, s.world.performance.bankDeg) * 0.75

/** Metres flown in that time. */
const soonM = ({ speedKt }: FlightState) => speedKt * KT_TO_MS * SOON_S

/** In one step of the simulation. Slower than that, the aircraft only corrects its heading. */
const TURNS_DEG = 0.1

/** The aircraft cannot be there in that time, whatever its turn: a cheap answer, before flying in advance. */
function tooFar(s: Scenario, state: FlightState, orders: Orders, event: 'downwindJoined' | 'finalRollOut' | 'initial'): boolean {
  if (event === 'downwindJoined' || state.onGround) return false
  const fastestKt = Math.max(state.speedKt, orders.speedKt)
  // One second more than the time to look at.
  const reachM = (fastestKt + s.world.wind.kt) * KT_TO_MS * (SOON_S + 1)
  const { along, out } = inCircuit(s, state)
  const [before, aside] = event === 'initial' ? [s.initialM, INITIAL_ASIDE_M] : [Infinity, rollOutM(s, fastestKt)]
  return along > reachM || along < -before - reachM || Math.abs(out) > aside + reachM
}

/** The last flight in advance with these orders that led nowhere: where the aircraft is one step later, and where it stopped. */
const flownAhead = new WeakMap<Orders, { s: Scenario; event: EventName; next: FlightState; end: FlightState }>()

const sameState = (a: FlightState, b: FlightState) =>
  a.t === b.t && a.x === b.x && a.y === b.y && a.headingDeg === b.headingDeg && a.speedKt === b.speedKt && a.altitudeFt === b.altitudeFt &&
  a.verticalFpm === b.verticalFpm && a.flapsDeg === b.flapsDeg && a.gearDown === b.gearDown && a.speedBrake === b.speedBrake && a.onGround === b.onGround && a.turning === b.turning

/**
 * Does it happen in that time? Asked at each step of a turn: one step later, all but the last step is already
 * known. It only saves time: the answer is the same as flying it all again.
 */
function happensSoon(s: Scenario, state: FlightState, orders: Orders, event: EventName): boolean {
  const known = flownAhead.get(orders)
  let ahead = known && known.s === s && known.event === event && sameState(known.next, state) ? known.end : state
  for (; ahead.t <= state.t + SOON_S; ahead = fly(ahead, orders, s.world)) if (reached(s, ahead, orders, event)) return true
  flownAhead.set(orders, { s, event, next: fly(state, orders, s.world), end: ahead })
  return false
}

/** In the turn to this leg, and about to roll out onto it. At the very beginning of the turn, the aircraft is still on the leg before. */
function joinsSoon(s: Scenario, state: FlightState, orders: Orders, fromRunwayDeg: number, event: 'downwindJoined' | 'finalRollOut' | 'initial'): boolean {
  if (!onLeg(s, state, fromRunwayDeg, 90 - TURNING_DEG)) return false
  if (tooFar(s, state, orders, event)) return false
  // An arrival may come at any angle: the turn has begun, or is over.
  if (!onLeg(s, state, fromRunwayDeg, LANDING_DEG) && Math.abs(turnTo(state.headingDeg, fly(state, orders, s.world).headingDeg)) < TURNS_DEG) return false
  // How a turn ends depends on the wind: flown in advance, it is known.
  return happensSoon(s, state, orders, event)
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
  'crosswindEstablished', 'downwindTurn', 'nearDownwind', 'downwindJoined', 'midDownwind', 'abeamThreshold', 'nearBase', 'baseTurn', 'baseStarted', 'baseJoined',
  'baseEstablished', 'finalTurn', 'nearFinal', 'finalRollOut',
]

/** From the order itself: the turn has not begun yet at that very instant. */
const inFullTurn = (state: FlightState, { lateral }: Orders) => lateral.mode === 'fullTurn' && (state.turning?.sinceT !== lateral.sinceT || isTurning(state))

/** After a break, how far before the threshold the turn to the runway begins. `out`: from the runway to the aircraft. */
export const lastTurnM = (s: Scenario, out = s.aircraft.breakTurn?.value.spacingM ?? Infinity) => turnsAtM(s, out)
/** How far before the threshold the base leg begins. Closer to the runway, the final still needs the same length to come down. */
export const baseTurnM = (s: Scenario, out: number) => turnsAtM(s, Math.max(out, s.spacingM))

/** Slow, gear and flaps down, this long before the base leg. */
const READY_S = 3
/** Metres flown by an aircraft that slows down to the speed of the approach, up to the turn to the base leg. */
function slowsDownM(s: Scenario, state: FlightState): number {
  const v = groundVelocity(state, s.world.wind)
  const lost = Math.max(state.speedKt - phaseOf(s, 'approach').speedKt, 0)
  const seconds = lost / AIR_KT_S
  return (Math.hypot(v.x, v.y) - lost * KT_TO_MS) * (seconds + READY_S) + (lost * KT_TO_MS * seconds) / 2
}

/** Before the end of the control zone: room for the tight turn, with some of the time left for the pilot to talk. */
const COME_BACK_ROOM_M = 5750
/** Room for the tight turn only. */
export const TIGHT_ROOM_M = 1800
/** Waiting for their break, the pilot decides there whether they go on along the runway or come back to the initial point. */
const breakLimitM = (s: Scenario) => Math.max(...(s.zone?.corners ?? []).map((p) => inCircuit(s, p).along)) - COME_BACK_ROOM_M

/** The turn into the exit, slowed down like any turn of the taxi. */
const EXIT_TURN_M = 150
/** Metres left on the runway before the last exit. */
const toLastExit = (s: Scenario, state: FlightState) => onAxis(s.world.runway, places(s).otherEnd).along - onAxis(s.world.runway, state).along
/** To the speed of a taxi, with usual braking. */
const taxiBrakingM = (s: Scenario, { speedKt }: FlightState) =>
  (Math.max(speedKt ** 2 - (s.exercise.ground?.value.taxiKt ?? 0) ** 2, 0) / (2 * BRAKE_KT_S)) * KT_TO_MS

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
    case 'nearDownwind':
      return joinsSoon(s, state, orders, 180, 'downwindJoined')
    case 'downwindJoined':
      return onLeg(s, state, 180, JOINING_DEG)
    case 'midDownwind':
      return onLeg(s, state, 180, LANDING_DEG) && along <= s.runwayLengthM / 2
    case 'abeamThreshold':
      return onLeg(s, state, 180, LANDING_DEG) && along <= 0
    case 'flapSpeed':
      return state.speedKt <= flapLimit(s.world.performance, phaseOf(s, 'approach').flapsDeg)
    case 'slowDown':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out) - slowsDownM(s, state)
    case 'gearSpeed':
      return state.speedKt <= (s.world.performance.gearMaxKt ?? Infinity)
    case 'nearBase':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'baseTurn':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out)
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
    case 'nearFinal':
      return joinsSoon(s, state, orders, 0, 'finalRollOut')
    case 'finalRollOut':
      return onLeg(s, state, 0, JOINING_DEG) && along < 0 && Math.abs(out) < rollOutM(s, state.speedKt)
    case 'descentPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along < 0 && Math.abs(out) < 100 &&
        height >= slopeHeightFt(along)
    case 'finalEstablished':
      return onLeg(s, state, 0) && along < 0 && Math.abs(out) < 30
    case 'shortFinal':
      // Up to the runway: a fast aircraft gets there while the tower is still giving the clearance.
      return along < s.runwayLengthM && Math.abs(out) < 30 && height <= 200
    case 'touchdown':
      return state.onGround
    case 'landed':
      return state.onGround && state.speedKt <= 12
    case 'nearLastExit':
      return state.onGround && toLastExit(s, state) <= EXIT_TURN_M
    case 'lastBraking':
      return state.onGround && toLastExit(s, state) <= taxiBrakingM(s, state) + EXIT_TURN_M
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
      const { m, offDeg } = fromField(s, state)
      // Who looks at the airfield from above first goes past it.
      return m <= arrivalOf(s).nearNm * NM_TO_M && !(m <= OVER_FIELD_M && offDeg < 90)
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
    case 'nearBaseEntry':
    case 'baseEntry':
      return onLeg(s, state, 270, JOINING_DEG) && along < -s.spacingM / 2 && out <= s.spacingM + (event === 'baseEntry' ? 0 : soonM(state))
    case 'nearLongFinal':
    case 'longFinal':
      return onLeg(s, state, 0, JOINING_DEG) && along < -LONG_FINAL_M / 2 && along >= -LONG_FINAL_M - (event === 'longFinal' ? 0 : soonM(state)) && Math.abs(out) < 600
    case 'initialDescent':
      return atInitialDescent(s, state, orders)
    case 'nearInitial':
      return joinsSoon(s, state, orders, 0, 'initial')
    case 'initial':
      return atInitial(s, state)
    case 'breakPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along >= 0 && Math.abs(out) < 300
    case 'nearBreak':
      return onLeg(s, state, 0, LANDING_DEG) && along >= -state.speedKt * KT_TO_MS * NEAR_BASE_S && Math.abs(out) < 300
    case 'breakLimit':
      return onLeg(s, state, 0, LANDING_DEG) && along >= breakLimitM(s)
    case 'lastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s, out)
    case 'nearLastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s, out) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'flightClear':
      throw new Error('One aircraft does not tell for a whole flight: see `happened`')
  }
}
