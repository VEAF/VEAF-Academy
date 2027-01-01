/**
 * Who waits for whom. One aircraft at most on each leg of the circuit, and one on the final: who is ahead keeps
 * their way, who is behind waits with a 360. The same rule for the pilot of the exercise and for the others.
 * Helicopters do not count, nor does an aircraft that waits on the ground.
 */
import type { ExerciseStep, Zone } from '../data/schema'
import { groundVelocity, isTurning, step as fly, STEP_S, TOUCHDOWN_M, usualRadius, type FlightState, type Orders } from '../sim/flight'
import { KT_TO_MS } from '../sim/geo'
import { entryTime } from './arrival'
import { crosswindM } from './crosswind'
import { downwindLeadM, lastTurnM, reached } from './events'
import { giveOrders, isComingBack, TURN_ROOM } from './orders'
import { callsignOf, inCircuit, isBreaking, HOLDING_POINT_M, isDeparting, phaseOf, places, theirsOf, type Scenario } from './scenario'
import { timingOf } from './timing'
import { allWho, whoDoes, whoIs } from './participants'
import { gateOf, type Gate, type MovingFilm } from './moving'
import { comesIn, courseAt, delayCall, hasPassed, isOffRunway, lappingAt, ON_AXIS_M, othersAt, type Detour, type OtherNow, type SharedLeg } from './traffic'
import { beforeBase, inPlace, legNow, onCrosswind, toGo } from './turn'
import { insteadOf, scenarioAt, stepAt, type Route } from './route'
import { flyWing, type Wingman } from './wingmen'

/** Where another aircraft is, in the words of the explanations. */
export { hasPassed }
export type Where = 'breaks' | 'upwind' | 'crosswind' | 'downwind' | 'base' | 'final' | 'runway'
/** The one who has the place. */
export interface Blocker {
  callsign: string
  where: Where
  goesAround?: true
}

/** Nobody takes off under an aircraft that goes around: it passes first, unless it is still that far behind. */
const BEHIND_M = 4500
const AHEAD_M = 4500

/** The other one is about to leave the place: who comes behind sees it, and does not wait. */
const LEAVING_S = 10
/** An arrival is on the downwind leg this long before the end of its wide turn. Who is there at the same time, or before, passes. */
const ENTRY_S = 5
/** Two aircraft never come to the downwind leg that close to each other: who has looked first goes first. */
const SOON_BEHIND_S = 40
/** An arrival this close to the downwind leg is on its way down: it does not wait any more. */
const COMMITTED_S = 60
/** The others look at who is on the leg this long before they turn to it. */
const LOOK_S = 1
/** They see an arrival from further: its wide turn ends where they are about to turn. */
const LOOK_ARRIVAL_S = 32
/** On the downwind leg this far past the place where the others leave the runway line, it is still coming towards their turn. */
const BEYOND_M = 1500

export const whereIs = (s: Scenario, flight: FlightState): Where =>
  flight.onGround ? 'runway' : (legNow(s, flight) ?? (onCrosswind(s, flight) ? 'crosswind' : 'upwind'))

/** The same for somebody else: a flight that is about to break is on the runway line, and does not take off. */
const placeOfOther = (s: Scenario, { flight, stage }: OtherNow): Where => ((stage === 'coming' || stage === 'breaking') && whereIs(s, flight) === 'upwind' ? 'breaks' : whereIs(s, flight))

const speedOf = ({ speedKt }: FlightState) => speedKt * KT_TO_MS

/** Seconds before the end of a 360. */
function turnLeft(s: Scenario, flight: FlightState): number {
  if (!flight.turning || !isTurning(flight)) return 0
  return ((2 * Math.PI * TURN_ROOM * usualRadius(flight.speedKt, s.world.performance)) / speedOf(flight)) * (1 - flight.turning.turnedDeg / 360)
}

/** Seconds before an aircraft turns to this leg, from the one before. */
function beforeTurn(s: Scenario, leg: SharedLeg, flight: FlightState): number {
  const here = inPlace(flight)
  const m = leg === 'base' ? beforeBase(s, here) : Math.max(s.spacingM - downwindLeadM(s, here) - inCircuit(s, here).out, 0)
  return turnLeft(s, flight) + m / speedOf(flight)
}

/** Is this aircraft on the downwind leg before an arrival that gets there at `t`? */
const firstOnDownwind = (s: Scenario, callsign: string, t: number, detours?: readonly Detour[]) =>
  lappingAt(s, t - ENTRY_S, detours).some((x) => x.callsign === callsign && (whereIs(s, x.flight) === 'downwind' || (x.arrives !== undefined && x.arrives < t + SOON_BEHIND_S)))

/** Who is in the circuit at this second of the exercise. */
type There = (t: number) => readonly OtherNow[]

/** The other one that the pilot has to let pass before they enter this leg. The way of the others is known in advance. */
function onSharedLeg(s: Scenario, leg: SharedLeg, pilot: FlightState, detours?: readonly Detour[], there: There = (t) => lappingAt(s, t, detours)): OtherNow | undefined {
  const at = pilot.t + beforeTurn(s, leg, pilot)
  const later = (x: OtherNow, t: number) => there(t).find((y) => y.callsign === x.callsign && y.member === x.member)?.flight ?? x.flight
  return there(pilot.t).find((x) => {
    // The same rule as for the flight of the pilot: nobody is in the way of a break.
    if (leg === 'base' && (x.stage === 'coming' || x.stage === 'breaking')) return staysInTheWay(s, pilot, x, there)
    const place = (t: number) => whereIs(s, x.detour === 'delay' ? x.flight : later(x, t))
    if (leg === 'downwind' && x.arrives !== undefined && x.arrives < at + SOON_BEHIND_S) return true
    if (leg === 'downwind') return whereIs(s, x.flight) !== 'crosswind' && place(at + LEAVING_S) === 'downwind'
    if (whereIs(s, x.flight) !== 'runway' && (toGo(s, x.flight) ?? Infinity) >= (toGo(s, pilot) ?? 0)) return false
    return place(at + LEAVING_S) === 'base' || place(at + timingOf(s).baseS + LEAVING_S) === 'final'
  })
}

/**
 * A flight is about to break, or has just begun. Does the pilot who turns to the base leg get in its way? From its break to the last turn of
 * its last aircraft, that leg is for the flight. Before, who has the time to land goes on. Its downwind leg is closer to the runway.
 */
function staysInTheWay(s: Scenario, pilot: FlightState, { callsign, stage }: OtherNow, there: There): boolean {
  if (stage === 'breaking') return true
  const { breakS, lastTurnS } = timingOf(theirsOf(s, callsign))
  const leader = there(pilot.t).find((x) => x.callsign === callsign && !x.member)
  const toBreak = leader ? Math.max(-inCircuit(s, leader.flight).along, 0) / speedOf(leader.flight) : 0
  const clearS = beforeTurn(s, 'base', pilot) + timingOf(s).baseS + timingOf(s).shortFinalS + FINAL_S
  return clearS > toBreak + breakS + lastTurnS
}
/** From the last turn of a pilot alone to the short final, then to the exit of the runway, give or take. */
const FINAL_S = 70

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
  const soonest = final - Math.max(soonerS, s.theirs || whoDoes(s, 'moves') ? LOOKED_S : 0)
  return lappingAt(s, pilot.t, detours).find((x) => {
    // Who flies a 360 for the pilot is out of the way, outside the circuit, and looks again before it goes on.
    if (x.detour === 'delay') return false
    /** The break may be a little shorter than that. */
    const joins = join - LOOKED_S
    const place = (t: number) => whereIs(s, lappingAt(s, t, detours).find((y) => y.callsign === x.callsign)?.flight ?? x.flight)
    const now = whereIs(s, x.flight)
    // Not on the downwind leg yet: it looks at the flight before it turns there.
    if (now === 'upwind' || now === 'crosswind') return false
    // It lets a flight pass before it turns to its base leg: see `placeOfFlight`.
    if (now === 'downwind') return place(joins) === 'downwind'
    return place(turn) === 'base' || ['base', 'final'].includes(place(soonest)) || ['base', 'final'].includes(place(final)) || place(final + shortFinalS) === 'runway'
  })
}

/** Nobody takes off behind this aircraft: it is still on the runway, or it goes around. Behind one that has just taken off, there is room enough: see `docs/CONCEPTION.md`. */
export function keepsOnGround(s: Scenario, flight: FlightState, goesAround = false): boolean {
  const { along, out } = inCircuit(s, flight)
  if (flight.onGround) return Math.abs(out) < s.airfield.runway.value.widthM / 2
  if (Math.abs(out) > ON_AXIS_M) return false
  return along < 0 ? along > -BEHIND_M : goesAround && along < AHEAD_M
}

/** Is there still an aircraft on the runway, for a pilot who lines up behind it? */
export const runwayTaken = (s: Scenario, { t }: FlightState, detours?: readonly Detour[]): boolean =>
  othersAt(s, t, detours).some((x) => !x.helicopter && (keepsOnGround(s, x.flight, x.detour === 'goAround') || isTouchingDown(s, x.flight)))
/** Past the threshold, and not on the ground yet: it is about to roll in front of the pilot. */
function isTouchingDown(s: Scenario, flight: FlightState): boolean {
  const { along, out } = inCircuit(s, flight)
  return !flight.onGround && flight.verticalFpm < 0 && Math.abs(out) <= ON_AXIS_M && along >= 0 && along < s.runwayLengthM
}

/**
 * Who is about to use this place, if anybody. To line up, the runway belongs to an aircraft from its turn to the base leg until
 * it has passed in front of the holding point. A leg belongs to who is on it. An arrival looks at who gets to the downwind leg before it.
 */
export function blocker(s: Scenario, zone: Zone, state: FlightState, orders: Orders, detours?: readonly Detour[], but?: string): Blocker | undefined {
  const named = (x?: OtherNow): Blocker | undefined => x && { callsign: x.callsign, where: placeOfOther(s, x), ...(x.detour === 'goAround' && { goesAround: true }) }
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
    case 'landing':
      // The aircraft of a flight land one behind the other: they have their own rules.
      return s.wingmen || state.onGround ? undefined : named(othersAt(s, state.t, detours).find((x) => !x.helicopter && x.flight.onGround && keepsOnGround(s, x.flight)))
  }
}

/** Everybody who keeps the pilot at the holding point. */
export const waitsOnGroundFor = (s: Scenario, { t }: FlightState, detours?: readonly Detour[]): Blocker[] => lappingAt(s, t, detours).filter((x) => hasRunway(s, x)).map((x) => ({ callsign: x.callsign, where: placeOfOther(s, x) }))

/** Is the runway for this aircraft, before anybody who waits at the holding point? */
function hasRunway(s: Scenario, { flight, detour, stage }: Pick<OtherNow, 'flight' | 'detour' | 'stage'>): boolean {
  // A flight counts as one: nobody goes between two of its aircraft, nor takes off under its break.
  if (stage === 'coming' || stage === 'breaking' || stage === 'landing') return true
  if (hasPassed(s, flight)) return false
  if (flight.onGround) return true
  if (detour === 'goAround' || detour === 'delay') return false
  const leg = legNow(s, flight)
  return leg === 'base' || leg === 'final' || (leg === 'downwind' && (s.wingmen ? beforeTurn(s, 'base', flight) <= LOOK_S + LOOKED_S : beforeBase(s, flight) === 0))
}

/** Where the others are, for a pilot who names one of these places. */
export const legsTaken = (s: Scenario, { t }: FlightState, detours?: readonly Detour[]): Where[] => lappingAt(s, t, detours).map((x) => placeOfOther(s, x))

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

/** The place is taken: several aircraft do not go on along the runway to wait. The step that takes the place of this one. */
export function givesUp(s: Scenario, { waitsFor, givesUp: instead }: ExerciseStep, state: FlightState, orders: Orders, detours?: readonly Detour[]): string | undefined {
  return waitsFor && instead && reached(s, state, orders, instead.at) && busy(s, waitsFor, state, orders, detours) ? instead.next : undefined
}

/** What the aircraft that keeps the place says then. */
export const keepsPlace = (s: Scenario, { callsign, where }: Blocker): string | undefined =>
  s.texts.keepsPlace && s.fill(s.texts.keepsPlace.value, { other: callsign, where: s.texts.where![where]! })
/** For the sounds. An aircraft that has just taken off never keeps it. */
export const everyKeptPlace = (s: Scenario): string[] =>
  (['downwind', 'base', 'final', 'runway'] as const).flatMap((where) => keepsPlace(s, { callsign: callsignOf().short, where }) ?? [])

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
  return (toGo(s, pilot)! + TOUCHDOWN_M) / slow > timingOf(theirsOf(s, callsign)).baseS + LEAVING_S + inS - LOOK_S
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
 * Who has the priority on the others. `coming`: past its initial point, before its break. Until then it has no place in the circuit, and
 * nobody waits for it: the leader goes around if the break is not free. `breaking`: from there, until
 * its last aircraft has left the downwind leg. After that, the flight is like anybody else: who comes behind only waits for an aircraft
 * that is really in the way. A pilot alone has none.
 */
function placeOfFlight(s: Scenario, leader: FlightState, orders: Orders, wing: readonly Wingman[], route: Route): 'coming' | 'breaking' | undefined {
  if (!wing.length) return undefined
  // Step by step, the route already has the next step while the aircraft is still on its way there.
  // Above the threshold, the break may be a moment away from being the present step: the flight keeps its place.
  const times = route.filter((x, i) => s.exercise.steps[x]!.decideAt === 'initial' && (i < route.length - 1 || reached(s, leader, orders, 'initial') || reached(s, leader, orders, 'breakPoint'))).length
  if (!times) return undefined
  if (isBreaking(s, orders) || route.slice(0, -1).some((x) => s.exercise.steps[x]!.waitsFor === 'break')) {
    return isBreaking(s, orders) || wing.some((x) => beforeLastTurn.includes(x.phase)) ? 'breaking' : undefined
  }
  // On its way around, above the circuit: it has no place until it is back at the initial point.
  return isComingBack(orders) ? undefined : 'coming'
}
const beforeLastTurn: readonly Wingman['phase'][] = ['formation', 'straight', 'break', 'downwind']

/** Seconds before the break at the soonest, along the runway line. */
const toBreakS = (s: Scenario, leader: FlightState): number => Math.max(-inCircuit(s, leader).along, 0) / (phaseOf(s, 'arrival').speedKt * KT_TO_MS)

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
  const soonest = final - Math.max(soonerS, s.theirs || whoDoes(s, 'moves') ? LOOKED_S : 0)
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
  const mustWait = waitsForPilot(s, detours, pilot, orders, wing, route, announced)
  const flightIs = placeOfFlight(s, pilot, orders, wing, route)
  for (const { callsign, detour, flight } of lappingAt(s, t, detours)) {
    if (whoIs(s, callsign)?.plan.does === 'moves') continue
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

/** Does this aircraft have to wait for the pilot before it turns to that leg? `delays`: it is at the end of a 360. */
function waitsForPilot(s: Scenario, detours: readonly Detour[], pilot: FlightState, orders: Orders, wing: readonly Wingman[], route: Route, announced?: ExerciseStep) {
  const { t } = pilot
  const flightIs = placeOfFlight(s, pilot, orders, wing, route)
  return (callsign: string, delays: boolean, { leg, from }: { leg: SharedLeg; from: number }, goesOn: readonly Detour[] = delays ? [...detours, { callsign, t, path: 'lap', before: { leg, from } }] : detours): boolean => {
    if (flightIs === 'coming') return wouldBeInTheWay(s, leg, callsign, pilot, goesOn)
    // After a 360, its turn may still be ahead: it looks again there.
    const inS = delays ? Math.max(turnsIn(s, callsign, t, goesOn), LOOK_S) : LOOK_S
    // Its last aircraft may be about to leave the leg.
    if (flightIs === 'breaking') return leg === 'base' || isBreaking(s, orders) || wingIn(s, pilot, orders, wing, Math.max(LEAVING_S, inS)).some((x) => beforeLastTurn.includes(x.phase) || x.phase === 'crosswind')
    if (pilotHas(s, leg, pilot, orders, callsign, detours, inS) || wing.some((x) => wingHas(s, leg, x))) return true
    return leg === 'base' && (isDeparting(s) ? holdsRunway(s, pilot, orders, wing, route, announced) : landsMeanwhile(s, pilot, orders, wing, callsign, goesOn))
  }
}

// --- Who comes and goes ----------------------------------------------------------------------------

/** What the others know about the flight of the pilot. */
export interface PilotFlight {
  flight: FlightState
  orders: Orders
  wing: readonly Wingman[]
  route: Route
  /** See `giveWay`. */
  announced?: ExerciseStep
}

/**
 * Who comes and goes follows the rules of the pilot: they look at who is there just before they go on, and wait. In the circuit, with a 360;
 * on the ground, where they are. They see the pilot, and they see each other.
 */
export function movingWay(s: Scenario, detours: readonly Detour[], pilot: PilotFlight): { detour: Detour; says?: string } | undefined {
  const { t } = pilot.flight
  for (const { callsign: { short: callsign }, flies, plan } of allWho(s, 'moves')) {
    const { film: itsFilm, start, detour: now } = courseAt(s, callsign, t, detours)!
    const film = itsFilm as MovingFilm
    const at = t + start
    if (at < -LOOK_S || now?.path === 'goAround') continue
    const second = Math.max(Math.floor(at), 0)
    film.upTo(second + LOOK_ARRIVAL_S + 1)
    const session = film.sessions[second]!
    const own = scenarioAt(flies!, session.route)
    const sinceT = second - start
    const does = now?.moving?.does
    /** The pilot is on the same runway. */
    const meets = own.runway === s.runway
    const goes = (moving: Detour['moving']): Detour => ({ callsign, t, path: 'moves', moving })
    const on = { ...session.flight, t: sinceT }
    const waits = (zone: Gate, goesOn = detours, delays = false, arrivesT?: number): boolean => movesBusy(s, own, zone, { callsign, flight: on, arrivesT }, pilot, meets, detours, goesOn, delays)
    if (does === 'holds') {
      const zone = session.phase === 'decision' ? gateOf(flies!, session) : undefined
      if (zone && !waits(zone)) return { detour: goes({ session, sinceT }) }
      continue
    }
    if (does === 'turns') {
      if (!session.flight.turning || isTurning(session.flight)) continue
      const resumed = goes({ session: { ...session, flight: { ...session.flight, turning: undefined } }, sinceT })
      const leg = now!.before?.leg
      if (leg && waits(leg, [...detours, resumed], true)) return { detour: { ...resumed, path: 'delay', before: now!.before, moving: { ...resumed.moving!, does: 'turns' } }, says: delayCall(flies!, callsign) }
      return { detour: resumed }
    }
    if ((!does || does === 'delays') && plan.from && !plan.wingmen && at > 0 && comesIn(flies!, session) && session.phase !== 'finished' && meetsSoon(s, callsign, session.flight, pilot, detours)) return { detour: goes({ session, sinceT, does: 'turns' }) }
    const turnsAt = (leg: SharedLeg) => ({ detour: { ...goes({ session, sinceT, does: 'turns' }), path: 'delay' as const, before: { leg, from: 0 } }, says: delayCall(flies!, callsign) })
    const look = meets && isComing(s, pilot.flight, pilot.orders) ? LOOK_ARRIVAL_S : LOOK_S
    const gate = film.gates.find((x) => x.t > at && x.t <= at + (x.zone === 'downwind' || x.zone === 'base' ? look : LOOK_S))
    /** It may be told where to go at the same moment. */
    const after = gate?.zone === 'entry' ? Math.ceil(gate.t) + 1 : undefined
    const entry = after === undefined ? undefined : film.sessions[after]!
    const there = entry && entryTime(entry.orders)
    if (gate?.zone === 'break' && waits('break')) {
      // Seen just before: its step may still be the one of the initial point.
      const { steps } = own.exercise
      const breaks = steps.findIndex((x) => x.waitsFor === 'break')
      const begun = stepAt(own, session.route, session.stepIndex) === steps[breaks] ? session.stepIndex : session.stepIndex + 1
      const route = insteadOf(own, [...session.route.slice(0, begun), breaks], steps[breaks]!.givesUp!.next)
      return { detour: goes({ session: { ...session, route, stepIndex: begun, phase: 'flying', next: 'decision', lineIndex: 0, pending: undefined, intent: undefined, kept: undefined }, sinceT, does: 'overflies' }) }
    }
    if (gate && waits(gate.zone, detours, false, there === undefined ? undefined : there - entry!.flight.t + after! - start)) {
      if (gate.zone === 'downwind' || gate.zone === 'base') return turnsAt(gate.zone)
      return { detour: goes({ session, sinceT, does: gate.zone === 'entry' ? 'delays' : 'holds' }) }
    }
    // The flight of the pilot is about to break: it does not wait for its next turn to give way.
    if (meets && !gate && pilot.wing.length && !session.flight.onGround && placeOfFlight(s, pilot.flight, pilot.orders, pilot.wing, pilot.route) === 'coming'
      && whereIs(own, session.flight) === 'downwind' && reached(own, session.flight, session.orders, 'downwindLevel') && onShortCircuit(s, pilot.flight, detours)?.callsign === callsign) return turnsAt('base')
  }
  return undefined
}

/** Out of the circuit, each one looks after themselves: an arrival that is about to cross somebody at the same height turns round once. */
function meetsSoon(s: Scenario, callsign: string, mine: FlightState, { flight, wing }: PilotFlight, detours: readonly Detour[]): boolean {
  const ahead = (x: FlightState, inS: number) => {
    const v = groundVelocity(x, s.world.wind)
    return { x: x.x + v.x * inS, y: x.y + v.y * inS, altitudeFt: x.altitudeFt + (x.verticalFpm / 60) * inS, onGround: x.onGround }
  }
  const crew = [flight, ...wing.map((x) => x.flight)]
  return SEES_S.some((inS) => {
    const it = ahead(mine, inS)
    const all = [...crew.map((x) => ahead(x, inS)), ...othersAt(s.apart ?? s, flight.t, detours).filter((x) => x.callsign !== callsign && !x.helicopter).map((x) => ahead(x.flight, inS))]
    return all.some((x) => !x.onGround && Math.hypot(x.x - it.x, x.y - it.y) < SEES_M && Math.abs(x.altitudeFt - it.altitudeFt) < SEES_FT)
  })
}
const SEES_S = [10, 15, 20, 25, 30]
const SEES_M = 1800
const SEES_FT = 400

/** Just off the runway, or on the crosswind leg: soon on the downwind leg. */
function climbsOut(s: Scenario, flight: FlightState): boolean {
  const { along, out } = inCircuit(s, flight)
  return onCrosswind(s, flight) || (!flight.onGround && along > 0 && Math.abs(out) < ON_AXIS_M && flight.altitudeFt <= s.patternAltitudeFt && flight.verticalFpm > 0)
}

/** The pilot has just begun the turn from the downwind leg to the base leg. */
const turnsToBase = (s: Scenario, { flight, orders: { lateral } }: PilotFlight): boolean =>
  lateral.mode === 'track' && whereIs(s, flight) === 'downwind' && legNow(s, { ...flight, headingDeg: lateral.deg }) === 'base'

/** The pilot is about to end a 360 on the downwind leg, and lands first. */
const comesOut = (s: Scenario, pilot: FlightState, mine = 0): boolean =>
  turnLeft(s, pilot) > 0 && turnLeft(s, pilot) < ENDS_S && whereIs(s, pilot) === 'downwind' && (toGo(s, pilot) ?? Infinity) < mine + LEVEL_M
const ENDS_S = 25
/** Side by side, or almost. */
const LEVEL_M = 500

/** The pilot rolls, or will soon: soon on the downwind leg too. */
const takesOff = (s: Scenario, { flight, orders }: PilotFlight): boolean =>
  touchesSoon(s, flight) || (flight.onGround && (orders.power === 'takeoff' || (flight.speedKt > 1 && inCircuit(s, flight).along < LINES_UP_M && takesRunway(s, flight, orders))))
/** About to touch the runway, or just on it: nobody knows yet if this one stops there. */
const touchesSoon = (s: Scenario, flight: FlightState): boolean => (flight.onGround ? !isOffRunway(s, flight) && flight.speedKt > FAST_KT : ['base', 'final'].includes(whereIs(s, flight)) && (toGo(s, flight) ?? Infinity) < SHORT_M)
const FAST_KT = 60
const SHORT_M = 7000
/** Who lines up is not further than that past the threshold. */
const LINES_UP_M = 200

/** The pilot would be in the way of a flight that breaks now: it flies over the circuit, and comes back. Out of the way in a 360. */
function keepsFromBreak(s: Scenario, { flight, orders, wing, route, announced }: PilotFlight): boolean {
  if (flight.onGround) return !isOffRunway(s, flight)
  if (hasWaited(s, { flight, route })) return true
  if (isTurning(flight)) return false
  const entersT = entryTime(orders)
  if (entersT !== undefined && entersT > flight.t && entersT < flight.t + COMMITTED_S) return true
  // On the downwind leg, outside of the break: the pilot gives way at the end of it, unless they have just announced their base leg.
  const turns = announced?.options.some((x) => x.correct && x.orders.some((o) => o.do === 'leg' && o.leg === 'base')) ?? false
  return wing.length > 0 || turns || turnsToBase(s, { flight, orders, wing, route }) || climbsOut(s, flight) || ['base', 'final'].includes(whereIs(s, flight))
}

/** A second 360 in a row: now it is the turn of the pilot, and the others go behind. Nobody waits forever. */
function hasWaited(s: Scenario, { flight, route }: Pick<PilotFlight, 'flight' | 'route'>): boolean {
  if (flight.onGround) return false
  const goesRound = (i: number) => s.exercise.steps[i]!.options.some((x) => x.correct && x.orders.some((o) => o.do === 'fullTurn'))
  return route.slice(-PATIENT_TURNS).filter(goesRound).length === PATIENT_TURNS
}
const PATIENT_TURNS = 2

/** From its place at the beginning of the downwind leg to where the others turn to it, and a little more: seconds. */
const MEETS_S = [0, 25, 50]

interface Mover {
  callsign: string
  flight: FlightState
  /** On the downwind leg, if it goes on. */
  arrivesT?: number
}

/** Is somebody there, for this one? `own`: its own flight, on the runway that it uses. `goesOn`: what it does if it does not wait. */
function movesBusy(s: Scenario, own: Scenario, zone: Gate, { callsign, flight, arrivesT: at }: Mover, pilot: PilotFlight, meets: boolean, detours: readonly Detour[], goesOn: readonly Detour[], delays: boolean): boolean {
  const whole = s.apart ?? s
  const there: There = (t) => othersAt(whole, t, detours).filter((x) => x.callsign !== callsign && !x.helicopter && (x.on ?? ((x.laps || x.detour === 'lineUp' || x.detour === 'depart') && whole.runway)) === own.runway)
  const crew = meets ? [pilot.flight, ...pilot.wing.map((x) => x.flight)] : []
  const { t } = pilot.flight
  switch (zone) {
    case 'downwind':
    case 'base':
      if (meets && hasWaited(s, pilot)) return true
      if (meets && zone === 'base' && (turnsToBase(s, pilot) || comesOut(s, pilot.flight, toGo(s, flight)))) return true
      return (meets && waitsForPilot(s, detours, pilot.flight, pilot.orders, pilot.wing, pilot.route, pilot.announced)(callsign, delays, { leg: zone, from: 0 }, goesOn)) || onSharedLeg(own, zone, flight, detours, there) !== undefined
    case 'entry': {
      if (at === undefined) return false
      if (meets && hasWaited(s, pilot)) return true
      if (meets && (pilotHas(s, 'downwind', pilot.flight, pilot.orders, callsign, detours, at - t) || (!isComingBack(pilot.orders) && !isBreaking(s, pilot.orders) && (climbsOut(s, pilot.flight) || takesOff(s, pilot) || pilot.announced?.waitsFor === 'runway')) || pilot.wing.some((x) => wingHas(s, 'downwind', x)))) return true
      // Who turns to the downwind leg at the same time would have to fly a 360 in front of this one.
      if (MEETS_S.some((inS) => there(at + inS).some((x) => x.detour !== 'delay' && whereIs(own, x.flight) === 'crosswind'))) return true
      return there(at - ENTRY_S).some((x) => whereIs(own, x.flight) === 'downwind' || (x.arrives !== undefined && x.arrives < at + SOON_BEHIND_S))
    }
    case 'runway': {
      const lands = meets && holdsRunway(s, pilot.flight, pilot.orders, pilot.wing, pilot.route, pilot.announced)
      // At the holding point, the runway is for who has said that they line up.
      const asks = pilot.flight.onGround && pilot.announced?.waitsFor === 'runway'
      return lands || (meets && asks) || crew.some((x) => !isOffRunway(s, x) && hasRunway(s, { flight: x })) || there(t).some((x) => hasRunway(own, x) || (x.detour === 'delay' && isAhead(own, x.flight)))
    }
    case 'climbOut':
      return [...crew.map((x) => ({ flight: x, detour: undefined })), ...there(t)].some((x) => keepsOnGround(own, x.flight, x.detour === 'goAround'))
    case 'break':
      return (meets && keepsFromBreak(s, pilot)) || there(t).some((x) => x.detour !== 'delay' && (climbsOut(own, x.flight) || ['base', 'final', 'runway'].includes(whereIs(own, x.flight))))
    case 'taxi':
      return pilot.flight.onGround || othersAt(whole, t, detours).some((x) => x.callsign !== callsign && x.flight.onGround && (x.detour === 'taxi' || x.detour === 'lineUp' || isOnTheWay(s, x.callsign, t, detours)))
  }
}

/** Nobody is far from their place on the parking so soon. */
const STARTS_S = 5
/** It flies its 360 where somebody who takes off would climb. */
function isAhead(s: Scenario, flight: FlightState): boolean {
  const { along, out } = inCircuit(s, flight)
  return along > 0 && out < s.spacingM / 2
}

/** On the ground, this one has left its place on the parking, and is not back there yet. */
export function isOnTheWay(s: Scenario, callsign: string, t: number, detours: readonly Detour[]): boolean {
  const flies = whoIs(s, callsign)?.flies
  if (whoIs(s, callsign)?.plan.does !== 'moves' || !flies) return false
  const { film, start } = courseAt(s, callsign, t, detours)!
  const at = t + start
  if (at < 0) return false
  // It waited, and has just been on its way again.
  const last = detours.findLast((x) => x.callsign === callsign)
  if (last?.moving && !last.moving.does && t - last.t < STARTS_S) return true
  film.upTo(at)
  const { flight } = (film as MovingFilm).sessions[Math.floor(at)]!
  const { parking } = places(flies)
  return Math.hypot(flight.x - parking.x, flight.y - parking.y) > 5
}
