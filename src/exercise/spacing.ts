/**
 * Who waits for whom. One aircraft at most on each leg of the circuit, and one on the final: who is ahead keeps
 * their way, who is behind waits with a 360. The same rule for the pilot of the exercise and for the others.
 * Helicopters do not count, nor does an aircraft that waits on the ground.
 */
import type { ExerciseStep, Zone } from '../data/schema'
import { groundVelocity, isTurning, step as fly, STEP_S, TOUCHDOWN_M, usualRadius, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, inside, KT_TO_MS } from '../sim/geo'
import { entryTime } from './arrival'
import { crosswindM } from './crosswind'
import { lastTurnM, lead, reached, TIGHT_ROOM_M } from './events'
import { giveOrders, isComingBack, TURN_ROOM } from './orders'
import { HOLDING_ALONG_M, inCircuit, isBreaking, HOLDING_POINT_M, isDeparting, phaseOf, theirsOf, type Scenario } from './scenario'
import { timingOf } from './timing'
import { courseAt, delayCall, lappingAt, othersAt, type Detour, type OtherNow, type SharedLeg } from './traffic'
import { beforeBase, inPlace, legNow, onCrosswind, toGo } from './turn'
import { stepAfter, type Route } from './route'
import { flyWing, type Wingman } from './wingmen'

/** Where another aircraft is, in the words of the explanations. */
export type Where = 'upwind' | 'crosswind' | 'downwind' | 'base' | 'final' | 'runway'
/** The one who has the place. */
export interface Blocker {
  callsign: string
  where: Where
  goesAround?: true
}

/** Nobody takes off under an aircraft that goes around: it passes first, unless it is still that far behind. */
const BEHIND_M = 4500
const AHEAD_M = 4500
const ON_AXIS_M = 600
/** That far beyond the place where the pilot enters the runway, an aircraft has passed in front of them. */
const PASSED_M = 50

/** The other one is about to leave the place: who comes behind sees it, and does not wait. */
const LEAVING_S = 10
/** An arrival is on the downwind leg this long before the end of its wide turn. Who is there at the same time, or before, passes. */
const ENTRY_S = 5
/** An arrival this close to the downwind leg is on its way down: it does not wait any more. */
const COMMITTED_S = 60
/** The others look at who is on the leg this long before they turn to it. */
const LOOK_S = 1
/** They see an arrival from further: its wide turn ends where they are about to turn. */
const LOOK_ARRIVAL_S = 26
/** On the downwind leg this far past the place where the others leave the runway line, it is still coming towards their turn. */
const BEYOND_M = 1500

const whereIs = (s: Scenario, flight: FlightState): Where =>
  flight.onGround ? 'runway' : (legNow(s, flight) ?? (onCrosswind(s, flight) ? 'crosswind' : 'upwind'))

const speedOf = ({ speedKt }: FlightState) => speedKt * KT_TO_MS

/** Seconds before the end of a 360. */
function turnLeft(s: Scenario, flight: FlightState): number {
  if (!flight.turning || !isTurning(flight)) return 0
  return ((2 * Math.PI * TURN_ROOM * usualRadius(flight.speedKt, s.world.performance)) / speedOf(flight)) * (1 - flight.turning.turnedDeg / 360)
}

/** Seconds before an aircraft turns to this leg, from the one before. */
function beforeTurn(s: Scenario, leg: SharedLeg, flight: FlightState): number {
  const here = inPlace(flight)
  const m = leg === 'base' ? beforeBase(s, here) : Math.max(s.spacingM - lead(here, s.aircraft.circuitBankDeg.value) - inCircuit(s, here).out, 0)
  return turnLeft(s, flight) + m / speedOf(flight)
}

/** Is this aircraft on the downwind leg before an arrival that gets there at `t`? */
const firstOnDownwind = (s: Scenario, callsign: string, t: number, detours?: readonly Detour[]) =>
  lappingAt(s, t - ENTRY_S, detours).some((x) => x.callsign === callsign && whereIs(s, x.flight) === 'downwind')

/** The other one that the pilot has to let pass before they enter this leg. The way of the others is known in advance. */
function onSharedLeg(s: Scenario, leg: SharedLeg, pilot: FlightState, detours?: readonly Detour[]): OtherNow | undefined {
  const at = pilot.t + beforeTurn(s, leg, pilot)
  const later = (x: OtherNow, t: number) => lappingAt(s, t, detours).find((y) => y.callsign === x.callsign)?.flight ?? x.flight
  return lappingAt(s, pilot.t, detours).find((x) => {
    const place = (t: number) => whereIs(s, x.detour === 'delay' ? x.flight : later(x, t))
    if (leg === 'downwind') return whereIs(s, x.flight) !== 'crosswind' && place(at + LEAVING_S) === 'downwind'
    if (whereIs(s, x.flight) !== 'runway' && (toGo(s, x.flight) ?? Infinity) >= (toGo(s, pilot) ?? 0)) return false
    return place(at + LEAVING_S) === 'base' || place(at + timingOf(s).baseS + LEAVING_S) === 'final'
  })
}

/** The turn of another aircraft is known to that many seconds. */
const LOOKED_S = 2

/**
 * The other one that the pilot has to let pass before they break. Their downwind leg must be free when they get
 * there. Their last turn is a base leg and a final at once, and it is short: these must be free too, and the runway.
 */
function onShortCircuit(s: Scenario, pilot: FlightState, detours?: readonly Detour[]): OtherNow | undefined {
  const { along } = inCircuit(s, pilot)
  // On the runway, nobody is about to break.
  if (pilot.onGround) return undefined
  // With the metres flown along the downwind leg in between, this tells where they will be, and when.
  const { breakS, lastTurnS, shortFinalS, soonerS } = timingOf(s)
  /** The pilot may call a little before the threshold: nobody must turn in front of them meanwhile. */
  const toBreak = Math.max(-along, 0) / speedOf(pilot)
  const join = pilot.t + toBreak + breakS
  const turn = join + (Math.max(along, 0) + lastTurnM(s)) / ((phaseOf(s, 'approach').speedKt + s.world.wind.kt) * KT_TO_MS)
  const final = turn + lastTurnS
  /** The first moment when they may be on it. Two types of aircraft do not fly the circuit at the same speeds: a little more room. */
  const soonest = final - Math.max(soonerS, s.theirs ? LOOKED_S : 0)
  return lappingAt(s, pilot.t, detours).find((x) => {
    // Who flies a 360 for the pilot is out of the way, outside the circuit, and looks again before it goes on.
    if (x.detour === 'delay') return false
    /** The break may be a little shorter than that. */
    const joins = join - LOOKED_S
    const place = (t: number) => whereIs(s, lappingAt(s, t, detours).find((y) => y.callsign === x.callsign)?.flight ?? x.flight)
    const now = whereIs(s, x.flight)
    // Not on the downwind leg yet: it looks at the pilot before it turns there. Unless it has just looked. A flight has gone first for longer than that.
    const turns = !s.wingmen && now === 'crosswind' && beforeTurn(theirsOf(s), 'downwind', x.flight) <= LOOK_S + LOOKED_S + toBreak
    if (now === 'upwind' || (now === 'crosswind' && !turns)) return false
    // It lets a flight pass before it turns to its base leg: see `placeOfFlight`.
    if (s.wingmen && now === 'downwind') return place(joins) === 'downwind'
    return ((turns || now === 'downwind') && place(joins) === 'downwind') || place(turn) === 'base' || ['base', 'final'].includes(place(soonest)) || ['base', 'final'].includes(place(final)) || place(final + shortFinalS) === 'runway'
  })
}

/** Along the runway, beyond the holding point: whoever waits there may line up behind it. */
export function hasPassed(s: Scenario, flight: FlightState): boolean {
  const { along, out } = inCircuit(s, flight)
  return along > HOLDING_ALONG_M + PASSED_M && Math.abs(out) < ON_AXIS_M
}

/** Nobody takes off behind this aircraft: it is still on the runway, or it goes around. Behind one that has just taken off, there is room enough: see `docs/CONCEPTION.md`. */
export function keepsOnGround(s: Scenario, flight: FlightState, goesAround = false): boolean {
  const { along, out } = inCircuit(s, flight)
  if (flight.onGround) return Math.abs(out) < s.airfield.runway.value.widthM / 2
  if (Math.abs(out) > ON_AXIS_M) return false
  return along < 0 ? along > -BEHIND_M : goesAround && along < AHEAD_M
}

/**
 * Who is about to use this place, if anybody. To line up, the runway belongs to an aircraft from its turn to the base leg until
 * it has passed in front of the holding point. A leg belongs to who is on it. An arrival looks at who gets to the downwind leg before it.
 */
export function blocker(s: Scenario, zone: Zone, state: FlightState, orders: Orders, detours?: readonly Detour[], but?: string): Blocker | undefined {
  const named = (x?: OtherNow): Blocker | undefined => x && { callsign: x.callsign, where: whereIs(s, x.flight), ...(x.detour === 'goAround' && { goesAround: true }) }
  switch (zone) {
    case 'climbOut':
      return named(othersAt(s, state.t, detours).find((x) => !x.helicopter && x.callsign !== but && keepsOnGround(s, x.flight, x.detour === 'goAround')))
    case 'entry': {
      const t = entryTime(orders)
      if (t === undefined) return undefined
      return named(lappingAt(s, state.t, detours).find((x) => firstOnDownwind(s, x.callsign, t, detours)))
    }
    case 'downwind':
    case 'base':
      return named(onSharedLeg(s, zone, state, detours))
    case 'break':
      return named(onShortCircuit(s, state, detours))
    case 'runway':
      return waitsOnGroundFor(s, state, detours)[0]
  }
}

/** Everybody who keeps the pilot at the holding point. */
export const waitsOnGroundFor = (s: Scenario, { t }: FlightState, detours?: readonly Detour[]): Blocker[] =>
  lappingAt(s, t, detours).filter(({ flight, detour }) => {
    if (hasPassed(s, flight)) return false
    if (flight.onGround) return true
    if (detour === 'goAround' || detour === 'delay') return false
    const leg = legNow(s, flight)
    return leg === 'base' || leg === 'final' || (leg === 'downwind' && (s.wingmen ? beforeTurn(s, 'base', flight) <= LOOK_S + LOOKED_S : beforeBase(s, flight) === 0))
  }).map((x) => ({ callsign: x.callsign, where: whereIs(s, x.flight) }))

/** Where the others are, for a pilot who names one of these places. */
export const legsTaken = (s: Scenario, { t }: FlightState, detours?: readonly Detour[]): Where[] => lappingAt(s, t, detours).map((x) => whereIs(s, x.flight))

export const busy = (...about: Parameters<typeof blocker>): boolean => blocker(...about) !== undefined

/** Who keeps the pilot from going where this step leads. */
export function blockerAhead(s: Scenario, { waitsFor, next }: ExerciseStep, state: FlightState, orders: Orders, detours?: readonly Detour[]): Blocker | undefined {
  const zone = waitsFor ?? (typeof next === 'object' ? next.whenBusy?.zone : undefined)
  return zone && blocker(s, zone, state, orders, detours)
}

/** What must be announced now at a fork, if another aircraft decides of it. */
export function forcedIntent(s: Scenario, { next }: ExerciseStep, state: FlightState, orders: Orders, detours?: readonly Detour[]): string | undefined {
  const whenBusy = typeof next === 'object' ? next.whenBusy : undefined
  return whenBusy && busy(s, whenBusy.zone, state, orders, detours) ? whenBusy.intent : undefined
}

/** Still flying along the runway, as far as the control zone allows: will the place be free by then? */
function freeInTime(s: Scenario, zone: Zone, state: FlightState, orders: Orders, detours?: readonly Detour[]): boolean {
  for (let inS = 0; ; inS += 2) {
    const v = groundVelocity(state, s.world.wind)
    const there = { ...state, x: state.x + v.x * inS, y: state.y + v.y * inS, t: state.t + inS }
    if (!s.zone || !inside(s.zone.corners, fromAxis({ x: there.x, y: there.y, deg: s.world.runway.deg }, TIGHT_ROOM_M, 0))) return false
    if (!busy(s, zone, there, orders, detours)) return true
  }
}

/** The pilot has waited for this place as far as they can. The step that takes the place of this one. */
export function givesUp(s: Scenario, { waitsFor, givesUp: instead }: ExerciseStep, state: FlightState, orders: Orders, detours?: readonly Detour[]): string | undefined {
  if (!waitsFor || !instead) return undefined
  // Several aircraft do not go on along the runway: the place is free, or they come back.
  if (s.wingmen) return reached(s, state, orders, instead.flightAt) && busy(s, waitsFor, state, orders, detours) ? instead.next : undefined
  return reached(s, state, orders, instead.at) && !freeInTime(s, waitsFor, state, orders, detours) ? instead.next : undefined
}

/** Does another aircraft keep the pilot from doing what they announce? */
export function mustWait(s: Scenario, step: ExerciseStep, state: FlightState, orders: Orders, intent?: string | null, detours?: readonly Detour[]): boolean {
  if (step.waitsFor) return busy(s, step.waitsFor, state, orders, detours)
  const forced = forcedIntent(s, step, state, orders, detours)
  return forced !== undefined && intent !== forced
}

/** Why it is up to the pilot to wait. */
export function busyWhy(s: Scenario, step: ExerciseStep, { callsign, where, goesAround }: Blocker): string {
  const { busy: usual = '', busyOn } = s.texts.steps[step.id]!
  return s.fill((!goesAround && busyOn?.[where]) || usual, { other: callsign, where: s.texts.where?.[where] ?? '' })
}

// --- The others ------------------------------------------------------------------------------------

/** Is the pilot on this leg, or there first, for an aircraft that turns to it in that many seconds? */
function pilotHas(s: Scenario, leg: SharedLeg, pilot: FlightState, orders: Orders, callsign: string, detours: readonly Detour[], inS: number): boolean {
  // On the ground, the pilot is gone before the other one lands, or waits for their turn.
  if (pilot.onGround) return false
  // From the break to the last turn, whatever the heading. Then this turn goes to the final at once.
  if (isBreaking(s, orders)) return leg === 'downwind'
  // Above the circuit, back to the initial point.
  if (isComingBack(orders)) return false
  const seen = whereIs(s, pilot)
  const where = seen === 'downwind' && orders.lateral.mode === 'line' && orders.lateral.axis.deg === s.world.runway.deg ? 'base' : seen
  const arrives = entryTime(orders)
  if (leg === 'downwind' && arrives !== undefined && arrives > pilot.t) return arrives < pilot.t + COMMITTED_S && !firstOnDownwind(s, callsign, arrives, detours)
  if (leg === 'downwind') return where === 'downwind' && beforeTurn(s, 'base', pilot) > inS
  if (where !== 'final') return where === 'base'
  const slow = (phaseOf(s, 'final').speedKt - s.world.wind.kt) * KT_TO_MS
  return (toGo(s, pilot)! + TOUCHDOWN_M) / slow > timingOf(theirsOf(s)).baseS + LEAVING_S + inS - LOOK_S
}

/**
 * The same for a wingman. The flight counts as one: nobody comes between two of its aircraft, so the downwind leg is
 * taken until the last one leaves it, and the base leg from the moment the next one may turn there.
 */
function wingHas(s: Scenario, leg: SharedLeg, { phase, flight }: Wingman): boolean {
  if (phase === 'straight' || phase === 'break') return true
  // Beside the leader: the place of the leader counts.
  if (phase === 'formation') return false
  if (phase === 'crosswind' || phase === 'downwind') return leg === 'downwind' || beforeTurn(s, 'base', flight) <= LOOK_S
  if (leg === 'downwind') return false
  if (phase !== 'final') return phase === 'base'
  return (toGo(s, flight) ?? 0) / speedOf(flight) > timingOf(theirsOf(s)).baseS + LEAVING_S
}

/**
 * The others give way to a flight this long before its initial point: they have heard it arrive. Who turns to the base leg just
 * before that has landed when the leader is on the final.
 */
const HEARD_S = 60

/** What a flight that takes off has just said, before it rolls. */
const SAYS_S = 5

/** A flight has said that it takes off: is its last aircraft off the ground before another one, about to turn to its base leg, is on the final? */
function goneInTime(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[]): boolean {
  const rolls = leader.t + (orders.power === 'takeoff' ? 0 : SAYS_S)
  for (const until = leader.t + timingOf(theirsOf(s)).baseS + LEAVING_S; leader.t <= until; ) {
    if (!leader.onGround && wing.every((x) => !x.flight.onGround)) return true
    if (orders.power !== 'takeoff' && leader.t >= rolls) orders = giveOrders(s, leader, orders, [{ do: 'takeoff' }])
    leader = fly(leader, orders, s.world)
    wing = flyWing(s, wing, { flight: leader, orders }).wing
  }
  return false
}

/**
 * From its last turn, the runway belongs to a flight until its leader says that it is free. At the departure, until the last one
 * flies, or is about to: once the leader has said that they take off, who comes behind knows when. It is theirs as soon as the
 * leader has said that they line up, before they move.
 */
export function holdsRunway(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[], route: Route, announced?: ExerciseStep): boolean {
  if (isDeparting(s)) {
    if (!(takesRunway(s, leader, orders) || announced?.waitsFor === 'runway') || [leader, ...wing.map((x) => x.flight)].every((x) => !x.onGround)) return false
    const takesOff = announced?.options.some((x) => x.correct && x.orders.some((y) => y.do === 'takeoff'))
    return !(takesOff || orders.power === 'takeoff') || !goneInTime(s, leader, orders, wing)
  }
  if (!wing.length || saidClear(s, route)) return false
  const where = leader.onGround ? 'runway' : whereIs(s, leader)
  return where === 'base' || where === 'final' || where === 'runway' || wing.some((x) => x.lands)
}

/** The flight is on its way from the holding point to the runway, on it, or taking off from it. */
const takesRunway = (s: Scenario, leader: FlightState, { lateral }: Orders): boolean =>
  !leader.onGround || Math.abs(inCircuit(s, leader).out) < s.airfield.runway.value.widthM / 2 || (lateral.mode === 'path' && lateral.standDeg === undefined && Math.abs(inCircuit(s, leader).out) <= HOLDING_POINT_M)

/**
 * Who has the priority on the others. `coming`: about to reach its initial point, or past it, before its break. `breaking`: from
 * there, until its last aircraft has left the downwind leg. After that, the flight is like anybody else: who comes behind only
 * waits for an aircraft that is really in the way. The same for a pilot alone who comes back to the initial point: nobody goes
 * around twice for the same aircraft.
 */
function placeOfFlight(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[], route: Route): 'coming' | 'breaking' | undefined {
  if (leader.onGround && !wing.length) return undefined
  // Step by step, the route already has the next step while the aircraft is still on its way there.
  const times = route.filter((x, i) => s.exercise.steps[x]!.decideAt === 'initial' && (i < route.length - 1 || reached(s, leader, orders, 'initial'))).length
  const near = comesToInitial(s, leader, route)
  if (times <= (wing.length ? 0 : 1)) return near && wing.length ? 'coming' : undefined
  if (isBreaking(s, orders) || route.slice(0, -1).some((x) => s.exercise.steps[x]!.waitsFor === 'break')) {
    return isBreaking(s, orders) || wing.some((x) => beforeLastTurn.includes(x.phase)) ? 'breaking' : undefined
  }
  // On its way around, above the circuit: it is heard again when it comes back.
  return isComingBack(orders) && !near ? undefined : 'coming'
}
const beforeLastTurn: readonly Wingman['phase'][] = ['formation', 'straight', 'break', 'downwind']

/** Seconds before the break at the soonest: straight to the initial point, for who has still to go by it, then along the runway line. */
function toBreakS(s: Scenario, leader: FlightState): number {
  const { along } = inCircuit(s, leader)
  const arrival = phaseOf(s, 'arrival').speedKt * KT_TO_MS
  if (along >= -s.initialM) return Math.max(-along, 0) / arrival
  const { x, y } = fromAxis(s.world.runway, -s.initialM, 0)
  return Math.hypot(leader.x - x, leader.y - y) / Math.max(speedOf(leader), arrival) + s.initialM / arrival
}

/**
 * A flight is about to break, and this aircraft is about to turn to that leg. If it goes on, will it still be in the way? On the
 * downwind leg when the leader gets there, or on its base leg, its final or the runway at the last turn of the leader. The same
 * times as in `onShortCircuit`: a break is never refused by surprise.
 */
function wouldBeInTheWay(s: Scenario, leg: SharedLeg, callsign: string, leader: FlightState, goesOn: readonly Detour[]): boolean {
  const { breakS, lastTurnS, shortFinalS, soonerS } = timingOf(s)
  const join = leader.t + toBreakS(s, leader) + breakS
  const place = (t: number) => {
    const it = lappingAt(s, t, goesOn).find((x) => x.callsign === callsign)
    return it && whereIs(s, it.flight)
  }
  if (leg === 'downwind') return place(join - LOOKED_S) === 'downwind'
  const turn = join + lastTurnM(s) / ((phaseOf(s, 'approach').speedKt + s.world.wind.kt) * KT_TO_MS)
  const final = turn + lastTurnS
  const soonest = final - Math.max(soonerS, s.theirs ? LOOKED_S : 0)
  return [turn - LOOKED_S, turn].some((x) => place(x) === 'base') || [soonest - LOOKED_S, final].some((x) => ['base', 'final'].includes(place(x) ?? '')) || place(final + shortFinalS) === 'runway'
}

/** Seconds before the next turn of this aircraft, if it goes on. */
function turnsIn(s: Scenario, callsign: string, t: number, detours: readonly Detour[]): number {
  const { film, start } = courseAt(s, callsign, t, detours)!
  const now = t + start
  film.upTo(now + SOON_S)
  return (film.turns.find((x) => x.t >= now)?.t ?? now) - now
}
/** After a 360, an aircraft is back where it began it: never further than that from its turn. */
const SOON_S = 90

/** The wingmen that many seconds later, if nothing changes. */
function wingIn(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[], inS: number): readonly Wingman[] {
  for (const until = leader.t + inS; leader.t < until; ) {
    leader = fly(leader, orders, s.world)
    wing = flyWing(s, wing, { flight: leader, orders }).wing
  }
  return wing
}

/** Will one of them still be on the runway, or before it, when an aircraft that turns to its base leg next gets to its final? */
function landsMeanwhile(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[], callsign: string, goesOn: readonly Detour[]): boolean {
  // Beside a leader who lands, a wingman lands too.
  const beside = leader.onGround || ['base', 'final'].includes(whereIs(s, leader))
  const lands = ({ phase }: Wingman) => phase === 'base' || phase === 'final' || phase === 'runway' || (phase === 'formation' && beside)
  if (!wing.some(lands)) return false
  const onFinal = (inS: number) => lappingAt(s, leader.t + inS, goesOn).some((x) => x.callsign === callsign && whereIs(s, x.flight) === 'final')
  let inS = 0
  while (inS < TO_FINAL_S && !onFinal(inS)) inS++
  return wingIn(s, leader, orders, wing, inS - LOOKED_S).some((x) => lands(x) && !(x.flight.onGround && Math.abs(inCircuit(s, x.flight).out) > s.airfield.runway.value.widthM / 2))
}
/** Nobody takes longer from the end of a 360 on the downwind leg to its final. */
const TO_FINAL_S = 180

function comesToInitial(s: Scenario, leader: FlightState, route: Route): boolean {
  const last = route.at(-1)
  if (last === undefined) return false
  const after = stepAfter(s, last)
  if (![last, after].some((x) => x !== undefined && s.exercise.steps[x]!.decideAt === 'initial')) return false
  const { x, y } = fromAxis(s.world.runway, -s.initialM, 0)
  return Math.hypot(leader.x - x, leader.y - y) <= speedOf(leader) * HEARD_S
}
const saidClear = (s: Scenario, route: Route) => route.slice(0, -1).some((x) => s.exercise.steps[x]!.radioAt === 'flightClear')

/** An arrival that has not passed yet the place where the others turn to the downwind leg. */
const isComing = (s: Scenario, pilot: FlightState, orders: Orders): boolean =>
  entryTime(orders) !== undefined || (legNow(s, pilot) === 'downwind' && inCircuit(s, pilot).along > crosswindM(theirsOf(s)) + BEYOND_M)

/**
 * The leader is about to break, and this aircraft would still be on the downwind leg: it does not wait for its next turn to give
 * way. The step it is in, once it is level there. Nothing: it is not in the way.
 */
function inTheWay(mine: Scenario, callsign: string, pilot: FlightState, detours: readonly Detour[]): number | undefined {
  const { film, start } = courseAt(mine, callsign, pilot.t, detours)!
  const at = Math.floor(pilot.t + start)
  const flight = film.states[at]!
  const s = theirsOf(mine)
  if (!film.steps || whereIs(s, flight) !== 'downwind' || !reached(s, flight, film.orders[at]!, 'downwindLevel')) return undefined
  return onShortCircuit(mine, pilot, detours)?.callsign === callsign ? film.steps[at] : undefined
}

/**
 * Another aircraft gives way to the pilot: it looks a second before its turn, then flies a 360 on the outside of the
 * circuit, and looks again. Who is on a leg never waits for who is behind, so nobody waits for ever.
 * `announced`: the step of the last right message of the pilot, in real time.
 */
export function giveWay(s: Scenario, detours: readonly Detour[], pilot: FlightState, orders: Orders, wing: readonly Wingman[] = [], route: Route = [], announced?: ExerciseStep): { detour: Detour; says?: string } | undefined {
  const { t } = pilot
  const flightIs = placeOfFlight(s, pilot, orders, wing, route)
  const mustWait = (callsign: string, delays: boolean, { leg, from }: { leg: SharedLeg; from: number }): boolean => {
    const goesOn: readonly Detour[] = delays ? [...detours, { callsign, t, path: 'lap', before: { leg, from } }] : detours
    if (flightIs === 'coming') return wouldBeInTheWay(s, leg, callsign, pilot, goesOn)
    // After a 360, its turn may still be ahead: it looks again there.
    const inS = delays ? Math.max(turnsIn(s, callsign, t, goesOn), LOOK_S) : LOOK_S
    // Its last aircraft may be about to leave the leg.
    if (flightIs === 'breaking') return leg === 'base' || isBreaking(s, orders) || wingIn(s, pilot, orders, wing, Math.max(LEAVING_S, inS)).some((x) => beforeLastTurn.includes(x.phase) || x.phase === 'crosswind')
    if (pilotHas(s, leg, pilot, orders, callsign, detours, inS) || wing.some((x) => wingHas(s, leg, x))) return true
    return leg === 'base' && (isDeparting(s) ? holdsRunway(s, pilot, orders, wing, route, announced) : landsMeanwhile(s, pilot, orders, wing, callsign, goesOn))
  }
  for (const { callsign, detour, flight } of lappingAt(s, t, detours)) {
    const delays = detour === 'delay'
    let before: Detour['before']
    if (delays) {
      if (flight.turning && !isTurning(flight)) ({ before } = detours.findLast((x) => x.callsign === callsign && x.t <= t)!)
    } else {
      const { film, start } = courseAt(s, callsign, t, detours)!
      const at = t + start + (isComing(s, pilot, orders) ? LOOK_ARRIVAL_S : LOOK_S)
      film.upTo(at)
      // Once: the exercise goes on by one step at a time.
      before = film.turns.find((x) => x.t <= at && x.t > at - 1.5 * STEP_S)
    }
    if (!before) {
      const from = !delays && flightIs === 'coming' && wing.length ? inTheWay(s, callsign, pilot, detours) : undefined
      if (from !== undefined) return { detour: { callsign, t, path: 'delay', before: { leg: 'base', from } }, says: delayCall(s, callsign) }
      continue
    }
    const { leg, from } = before
    if (mustWait(callsign, delays, before)) return { detour: { callsign, t, path: 'delay', before: { leg, from } }, says: delayCall(s, callsign) }
    if (delays) return { detour: { callsign, t, path: 'lap', before: { leg, from } } }
  }
  return undefined
}
