import type { EventName, ExerciseStep } from '../data/schema'
import { arcM, BRAKE_KT_S, groundVelocity, headingForTrack, heightFt, isTurning, linedUp, step as fly, turnRadius, usualBank, usualRadius, type FlightState, type Orders } from '../sim/flight'
import { onAxis, inside, KT_TO_MS, NM_TO_M, turnTo, type Point } from '../sim/geo'
import { AROUND_POINT_M, atInitial, atInitialDescent, atEntry, fromField, INITIAL_ASIDE_M, pointAhead, slopeHeightFt } from './arrival'
import { crosswindM, TURNS_BELOW_FT } from './crosswind'
import { reachedApproach } from './ils'
import { gearKt, inCircuit, outKt, phaseOf, places, turnsAtM, type Scenario } from './scenario'

/** Rolling out of the turn. */
const JOINING_DEG = 30
/** Out of the turn, with the last degrees left: a pilot calls this leg. */
const CALLING_DEG = 10
/** On the final, the aircraft comes down only once it is closer to its heading. */
const LANDING_DEG = 15
/** Out of the downwind leg by that much: the turn to the base leg has begun. */
const TURNING_DEG = 15
/** A break or a last turn is called while reaching it. */
const NEAR_BASE_S = 5

/** The pilot judges the place this long before the descent, or as soon as the wide turn begins: time to look, then to talk. */
const JUDGE_S = 45
/** A message that comes sooner still speaks of this time around. */
const AHEAD_S = 75
/** A message about a place is right that long before the place, but never on the leg before. */
const SOON_S = 15
/** Almost above the airfield: from this height, the pilot already sees the windsock. */
const OVER_FIELD_M = 2500
/**
 * A pilot who leaves calls at the reporting point, or at the limit of the control zone, and not before: they go out anyway, and have no
 * answer to wait for. A decision of the VEAF. The texts for the pilot say the same.
 */
const CALLS_EXIT_S = 5
/**
 * The tower has to answer before the point, which is on the limit of the zone, and the pilot to repeat: one minute is enough, even
 * if the tower says it twice. The texts for the pilot say the same.
 */
const CALLS_TOWER_S = 60
/** Just before that, the pilot slows down. */
const SLOWS_S = 75
/** Metres over the ground in that time. */
function groundM(s: Scenario, state: FlightState, seconds: number): number {
  const v = groundVelocity(state, s.world.wind)
  return Math.hypot(v.x, v.y) * seconds
}
/** Without an answer, a tight circle from there stays out of the zone. */
const TURNS_BACK_M = 0.8 * NM_TO_M
/** With the wind behind, a turn needs more room over the ground: as the square of the speed there. */
function turnsBackM(s: Scenario, state: FlightState): number {
  const v = groundVelocity(state, s.world.wind)
  return TURNS_BACK_M * Math.max(Math.hypot(v.x, v.y) / (state.speedKt * KT_TO_MS), 1) ** 2
}
/** The same at the speed of an arrival, before the pilot slows down. */
const WAITS_M = 3 * NM_TO_M
/** From there, the aircraft is on the downwind leg, or about to be. */
const NEAR_LEG_M = 0.6 * NM_TO_M
const LONG_FINAL_M = 5 * NM_TO_M

/** Is the aircraft flying this leg, give or take a few degrees? Angle seen from the runway heading. */
function onLeg(s: Scenario, state: FlightState, fromRunwayDeg: number, tolerance = 5): boolean {
  const track = s.world.runway.deg + fromRunwayDeg * s.circuitSign
  const heading = headingForTrack(track, state.speedKt, s.world.wind)
  return Math.abs(turnTo(state.headingDeg, heading)) < tolerance
}

/** A fast aircraft rolls out far from the runway line: the room it has depends on its turn. */
const rollOutM = (s: Scenario, speedKt: number) => usualRadius(speedKt, s.world.performance) * 0.75

/** Metres flown in that time. */
const soonM = ({ speedKt }: FlightState) => speedKt * KT_TO_MS * SOON_S

/** In one step of the simulation. Slower than that, the aircraft only corrects its heading. */
const TURNS_DEG = 0.1

/** The aircraft cannot be at the initial point in that time, whatever its turn: a cheap answer, before flying in advance. */
function tooFar(s: Scenario, state: FlightState, orders: Orders): boolean {
  if (state.onGround) return false
  // One second more than the time to look at.
  const reachM = (Math.max(state.speedKt, orders.speedKt) + s.world.wind.kt) * KT_TO_MS * (SOON_S + 1)
  const { along, out } = inCircuit(s, state)
  return along > reachM || along < -s.initialM - reachM || Math.abs(out) > INITIAL_ASIDE_M + reachM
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

/** In the turn to the runway line, and about to be at the initial point. At the very beginning of the turn, the aircraft is still on its way there. */
function atInitialSoon(s: Scenario, state: FlightState, orders: Orders): boolean {
  if (!onLeg(s, state, 0, 90 - TURNING_DEG)) return false
  if (tooFar(s, state, orders)) return false
  // An arrival may come at any angle: the turn has begun, or is over.
  if (!onLeg(s, state, 0, LANDING_DEG) && Math.abs(turnTo(state.headingDeg, fly(state, orders, s.world).headingDeg)) < TURNS_DEG) return false
  // How a turn ends depends on the wind: flown in advance, it is known.
  return happensSoon(s, state, orders, 'initial')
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
export const lead = (state: FlightState, bankDeg: number) => 1.6 * turnRadius(state.speedKt, bankDeg)

/** How far from the downwind leg an aircraft on the crosswind leg turns to it: one turn, at the bank of the circuit. It may still be getting faster. */
export const downwindLeadM = (s: Scenario, { speedKt }: FlightState) => arcM(Math.max(speedKt, phaseOf(s, 'downwind').speedKt), s.aircraft.circuitBankDeg.value, s.world.wind)

const stoppedAt = (state: FlightState, place: Point) =>
  state.onGround && state.speedKt < 0.5 && Math.hypot(state.x - place.x, state.y - place.y) < 5

/** In the middle of a 360, the aircraft goes through every heading: it is on none of the legs. */
const legEvents: readonly EventName[] = [
  'crosswindEstablished', 'downwindTurn', 'downwindJoined', 'downwindLevel', 'midDownwind', 'abeamThreshold', 'nearBase', 'baseTurn', 'baseStarted', 'baseLevel',
  'baseEstablished', 'finalTurn', 'finalRollOut', 'finalLevel',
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
  const seconds = lost / s.world.performance.airKtS
  return (Math.hypot(v.x, v.y) - lost * KT_TO_MS) * (seconds + READY_S) + (lost * KT_TO_MS * seconds) / 2
}

/** The turn into the exit, slowed down like any turn of the taxi. */
const EXIT_TURN_M = 150
/** Metres left on the runway before the last exit. */
const toLastExit = (s: Scenario, state: FlightState) => onAxis(s.world.runway, places(s).otherEnd).along - onAxis(s.world.runway, state).along
/** To the speed of a taxi, with usual braking. */
const taxiBrakingM = (s: Scenario, { speedKt }: FlightState) =>
  (Math.max(speedKt ** 2 - (s.exercise.ground?.value.taxiKt ?? 0) ** 2, 0) / (2 * BRAKE_KT_S)) * KT_TO_MS

/** The legs called once out of the turn, seen from the runway heading. */
const CALLED: Partial<Record<EventName, number>> = { downwindLevel: 180, baseLevel: 270, finalLevel: 0 }
/** Is the aircraft in the turn to the leg that this step announces? */
export function isTurningTo(s: Scenario, { calls }: ExerciseStep, state: FlightState): boolean {
  const deg = CALLED[calls?.[0]?.opens ?? 'now']
  return deg !== undefined && !state.onGround && onLeg(s, state, deg, 90 - TURNING_DEG) && !onLeg(s, state, deg, CALLING_DEG)
}

/** Is its last turn over, or nearly? It may still be coming to the runway line. */
export const isOutOfLastTurn = (s: Scenario, state: FlightState): boolean => state.onGround || (onLeg(s, state, 0, JOINING_DEG) && inCircuit(s, state).along < 0)

/** Has the aircraft reached this point of the circuit? */
export function reached(s: Scenario, state: FlightState, orders: Orders, event: EventName): boolean {
  if (inFullTurn(state, orders) && legEvents.includes(event)) return false
  /** Seconds left before the aircraft comes down from its wide turn. */
  const toDescent = ((orders.lateral.mode === 'orbit' ? orders.lateral.descendT : undefined) ?? Infinity) - state.t
  const { along, out } = inCircuit(s, state)
  const height = heightFt(state, s.world)
  switch (event) {
    case 'now':
    // Nobody else to wait for: with wingmen, see `happened`.
    case 'checkedIn':
    case 'onNextZone':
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
      // Stopped there, it was still turning a little.
      return state.onGround && linedUp(state, s.world.runway, state.speedKt < 1 ? undefined : { m: 3, deg: 2 })
    case 'liftOff':
      return !state.onGround
    case 'airborne':
      return !state.onGround && height >= 50
    case 'fullTurnHalf':
      return orders.lateral.mode === 'fullTurn' && state.turning?.sinceT === orders.lateral.sinceT && state.turning.turnedDeg >= 180
    case 'crosswindTurn':
      return along > s.runwayLengthM && state.altitudeFt >= s.patternAltitudeFt - TURNS_BELOW_FT && along >= crosswindM(s)
    case 'crosswindEstablished':
      return onLeg(s, state, 90)
    case 'downwindTurn':
      return onLeg(s, state, 90) && out >= s.spacingM - downwindLeadM(s, state)
    case 'downwindJoined':
      return onLeg(s, state, 180, JOINING_DEG)
    case 'downwindLevel':
      // An arrival first ends its wide turn.
      return orders.lateral.mode !== 'orbit' && onLeg(s, state, 180, CALLING_DEG) && out > s.spacingM / 2
    case 'midDownwind':
      return onLeg(s, state, 180, LANDING_DEG) && along <= s.runwayLengthM / 2
    case 'abeamThreshold':
      return onLeg(s, state, 180, LANDING_DEG) && along <= 0
    case 'flapSpeed':
      return state.speedKt <= outKt(s.aircraft)
    case 'slowDown':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out) - slowsDownM(s, state)
    case 'gearSpeed':
      return state.speedKt <= gearKt(s.aircraft)
    case 'nearBase':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'baseTurn':
      return onLeg(s, state, 180) && -along >= baseTurnM(s, out)
    case 'baseStarted': {
      const turned = turnTo(s.world.runway.deg + 180, state.headingDeg) * s.circuitSign
      return along < 0 && turned >= TURNING_DEG && turned <= 90 + TURNING_DEG
    }
    case 'baseLevel':
      return onLeg(s, state, 270, CALLING_DEG) && along < 0
    case 'baseEstablished':
      return onLeg(s, state, 270)
    case 'finalTurn':
      return onLeg(s, state, 270) && along < 0 && out <= lead(state, usualBank(state.speedKt, s.world.performance))
    case 'finalRollOut':
      return onLeg(s, state, 0, JOINING_DEG) && along < 0 && Math.abs(out) < rollOutM(s, state.speedKt)
    case 'finalLevel':
      return onLeg(s, state, 0, CALLING_DEG) && along < 0 && Math.abs(out) < rollOutM(s, state.speedKt)
    case 'descentPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along < 0 && Math.abs(out) < 100 &&
        height >= slopeHeightFt(along)
    case 'vectorPlace':
    case 'nearIaf':
    case 'arcTurn':
    case 'stepDown':
    case 'leavingLevel':
    case 'nearLocalizer':
    case 'onLocalizer':
    case 'nearGlide':
    case 'gearPoint':
      return reachedApproach(s, state, orders, event)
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
      return outOfZone(s, state, CALLS_EXIT_S)
    case 'farAway':
      return fromField(s, state).m >= arrivalOf(s).farNm * NM_TO_M
    case 'inbound':
      return !state.onGround && fromField(s, state).offDeg < JOINING_DEG
    case 'nearPoint':
      return (pointAhead(s, state, orders)?.pastM ?? -Infinity) >= (s.gate ? -groundM(s, state, CALLS_TOWER_S) : -AROUND_POINT_M)
    case 'nearExitPoint':
      return (pointAhead(s, state, orders)?.pastM ?? -Infinity) >= -groundM(s, state, CALLS_EXIT_S)
    case 'overPoint':
      return (pointAhead(s, state, orders)?.pastM ?? -Infinity) >= 0
    case 'outPastPoint':
      return reached(s, state, orders, 'overPoint') && !(s.zone && inside(s.zone.corners, state))
    case 'pointAhead':
    case 'atPoint':
      // A circle is the way to wait there. Once it is over, the aircraft comes to that place as it did the first time.
      if (orders.lateral.mode === 'fullTurn') return state.turning?.sinceT === orders.lateral.sinceT && !isTurning(state)
      return (pointAhead(s, state, orders)?.pastM ?? -Infinity) >= (event === 'atPoint' ? -turnsBackM(s, state) : s.gate ? -groundM(s, state, SLOWS_S) : -WAITS_M)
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
      return toDescent <= AHEAD_S
    case 'entryJudge':
      return toDescent <= JUDGE_S
    case 'nearEntryDescent':
      return toDescent <= SOON_S
    case 'entryDescent':
      return toDescent <= 0
    case 'downwindEntry':
      if (orders.lateral.mode === 'orbit') return atEntry(s, state, orders.lateral)
      // From a reporting point, the aircraft may fly that way well before it is there.
      return onLeg(s, state, 180, JOINING_DEG) && out > s.spacingM / 2 && (!s.gate || out < s.spacingM + NEAR_LEG_M)
    case 'nearBaseEntry':
    case 'baseEntry':
      return onLeg(s, state, 270, JOINING_DEG) && along < -s.spacingM / 2 && out <= s.spacingM + (event === 'baseEntry' ? 0 : soonM(state))
    case 'nearLongFinal':
    case 'longFinal':
      return onLeg(s, state, 0, JOINING_DEG) && along < -LONG_FINAL_M / 2 && along >= -LONG_FINAL_M - (event === 'longFinal' ? 0 : soonM(state)) && Math.abs(out) < 600
    case 'initialDescent':
      return atInitialDescent(s, state, orders)
    case 'nearInitial':
      return atInitialSoon(s, state, orders)
    case 'initial':
      return atInitial(s, state)
    case 'breakPoint':
      return onLeg(s, state, 0, LANDING_DEG) && along >= 0 && Math.abs(out) < 300
    case 'nearBreak':
      return onLeg(s, state, 0, LANDING_DEG) && along >= -state.speedKt * KT_TO_MS * NEAR_BASE_S && Math.abs(out) < 300
    case 'lastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s, out)
    case 'nearLastTurn':
      return onLeg(s, state, 180) && -along >= lastTurnM(s, out) - state.speedKt * KT_TO_MS * NEAR_BASE_S
    case 'onFrequency':
    case 'onField':
    case 'flightClear':
    case 'flightParked':
    case 'flightReady':
    case 'flightAirborne':
    case 'firstPassed':
    case 'firstClear':
    case 'myCheckIn':
    case 'myBriefing':
    case 'myLineUp':
    case 'myRunUp':
    case 'myAirborne':
    case 'myBreak':
    case 'myLastTurn':
    case 'myClear':
    case 'myTaxi':
    case 'myTurnToLineUp':
    case 'leaderRunUp':
    case 'leaderRolls':
    case 'leaderBreaks':
    case 'myDownwind':
    case 'myTaxiBack':
      throw new Error('One aircraft does not tell for a whole flight: see `happened`')
  }
}
