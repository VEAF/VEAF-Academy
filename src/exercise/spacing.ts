/**
 * Who waits for whom. One aircraft at most on each leg of the circuit, and one on the final: who is ahead keeps
 * their way, who is behind waits with a 360. The same rule for the pilot of the exercise and for the others.
 * Helicopters do not count, nor does an aircraft that waits on the ground.
 */
import type { ExerciseStep, Zone } from '../data/schema'
import { isTurning, STEP_S, TOUCHDOWN_M, turnRadius, type FlightState, type Orders } from '../sim/flight'
import { KT_TO_MS } from '../sim/geo'
import { entryTime } from './arrival'
import { lead } from './events'
import { TURN_ROOM } from './orders'
import { inCircuit, phaseOf, type Scenario } from './scenario'
import { courseAt, delayCall, lappingAt, othersAt, type Detour, type OtherNow, type SharedLeg } from './traffic'
import { beforeBase, inPlace, legNow, onCrosswind, toGo } from './turn'
import type { Route } from './route'
import type { Wingman } from './wingmen'

/** Where another aircraft is, in the words of the explanations. */
export type Where = 'upwind' | 'crosswind' | 'downwind' | 'base' | 'final' | 'runway'
/** The one who has the place. */
export interface Blocker {
  callsign: string
  where: Where
}

/** Nobody takes off under an aircraft that goes around: it passes first, unless it is still that far behind. */
const BEHIND_M = 4500
const AHEAD_M = 4500
const ON_AXIS_M = 600

/** The other one is about to leave the place: who comes behind sees it, and does not wait. */
const LEAVING_S = 10
/** An arrival is on the downwind leg this long before the end of its wide turn. Who is there at the same time, or before, passes. */
const ENTRY_S = 5
/** An arrival this close to the downwind leg is on its way down: it does not wait any more. */
const COMMITTED_S = 60
/** From the turn to the base leg to the last turn, measured in flight: 43 to 50 seconds. */
const BASE_S = 43
/** The others look at who is on the leg this long before they turn to it. */
const LOOK_S = 1
/** They see an arrival from further: its wide turn ends where they are about to turn. */
const LOOK_ARRIVAL_S = 15

const whereIs = (s: Scenario, flight: FlightState): Where =>
  flight.onGround ? 'runway' : (legNow(s, flight) ?? (onCrosswind(s, flight) ? 'crosswind' : 'upwind'))

const speedOf = ({ speedKt }: FlightState) => speedKt * KT_TO_MS

/** Seconds before the end of a 360. */
function turnLeft(s: Scenario, flight: FlightState): number {
  if (!flight.turning || !isTurning(flight)) return 0
  return ((2 * Math.PI * TURN_ROOM * turnRadius(flight.speedKt, s.world.performance.bankDeg)) / speedOf(flight)) * (1 - flight.turning.turnedDeg / 360)
}

/** Seconds before an aircraft turns to this leg, from the one before. */
function beforeTurn(s: Scenario, leg: SharedLeg, flight: FlightState): number {
  const here = inPlace(flight)
  const m = leg === 'base' ? beforeBase(s, here) : Math.max(s.spacingM - lead(s, here) - inCircuit(s, here).out, 0)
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
    return place(at + LEAVING_S) === 'base' || place(at + BASE_S + LEAVING_S) === 'final'
  })
}

/**
 * Who is about to use this place, if anybody. The runway belongs to an aircraft from its call on the base leg until
 * it is airborne. A leg belongs to who is on it. An arrival looks at who gets to the downwind leg before it.
 */
export function blocker(s: Scenario, zone: Zone, state: FlightState, orders: Orders, detours?: readonly Detour[]): Blocker | undefined {
  const named = (x?: OtherNow): Blocker | undefined => x && { callsign: x.callsign, where: whereIs(s, x.flight) }
  switch (zone) {
    case 'climbOut':
      return named(othersAt(s, state.t, detours).find(({ flight, detour, helicopter }) => {
        const { along, out } = inCircuit(s, flight)
        if (helicopter || flight.onGround || Math.abs(out) > ON_AXIS_M) return false
        return along < 0 ? along > -BEHIND_M : detour === 'goAround' && along < AHEAD_M
      }))
    case 'entry': {
      const t = entryTime(orders)
      if (t === undefined) return undefined
      return named(lappingAt(s, state.t, detours).find((x) => firstOnDownwind(s, x.callsign, t, detours)))
    }
    case 'downwind':
    case 'base':
      return named(onSharedLeg(s, zone, state, detours))
    case 'runway':
      return named(lappingAt(s, state.t, detours).find(({ flight, lastStep }) => {
        const last = lastStep && s.exercise.steps.find((x) => x.id === lastStep)!.calls![0]!.opens
        return flight.onGround || last === 'baseStarted' || last === 'finalRollOut'
      }))
  }
}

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

/** Does another aircraft keep the pilot from doing what they announce? */
export function mustWait(s: Scenario, step: ExerciseStep, state: FlightState, orders: Orders, intent?: string | null, detours?: readonly Detour[]): boolean {
  if (step.waitsFor) return busy(s, step.waitsFor, state, orders, detours)
  const forced = forcedIntent(s, step, state, orders, detours)
  return forced !== undefined && intent !== forced
}

/** Why it is up to the pilot to wait. */
export function busyWhy(s: Scenario, step: ExerciseStep, { callsign, where }: Blocker): string {
  return s.fill(s.texts.steps[step.id]!.busy ?? '', { other: callsign, where: s.texts.where?.[where] ?? '' })
}

// --- The others ------------------------------------------------------------------------------------

/** Is the pilot on this leg, or there first, for an aircraft that is about to turn to it? */
function pilotHas(s: Scenario, leg: SharedLeg, pilot: FlightState, orders: Orders, callsign: string, detours: readonly Detour[]): boolean {
  // On the ground, the pilot is gone before the other one lands, or waits for their turn.
  if (pilot.onGround) return false
  const where = whereIs(s, pilot)
  const arrives = entryTime(orders)
  if (leg === 'downwind' && arrives !== undefined && arrives > pilot.t) return arrives < pilot.t + COMMITTED_S && !firstOnDownwind(s, callsign, arrives, detours)
  if (leg === 'downwind') return where === 'downwind' && beforeTurn(s, 'base', pilot) > LOOK_S
  if (where !== 'final') return where === 'base'
  const slow = (phaseOf(s, 'final').speedKt - s.world.wind.kt) * KT_TO_MS
  return (toGo(s, pilot)! + TOUCHDOWN_M) / slow > BASE_S + LEAVING_S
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
  return (toGo(s, flight) ?? 0) / speedOf(flight) > BASE_S + LEAVING_S
}

/** From its last turn, the runway belongs to a flight until its leader says that it is free. */
function holdsRunway(s: Scenario, leader: FlightState, wing: readonly Wingman[], route: Route): boolean {
  if (!wing.length || route.slice(0, -1).some((x) => s.exercise.steps[x]!.radioAt === 'flightClear')) return false
  const where = leader.onGround ? 'runway' : whereIs(s, leader)
  return where === 'base' || where === 'final' || where === 'runway' || wing.some((x) => x.lands)
}

/**
 * Another aircraft gives way to the pilot: it looks a second before its turn, then flies a 360 on the outside of the
 * circuit, and looks again. Who is on a leg never waits for who is behind, so nobody waits for ever.
 */
export function giveWay(s: Scenario, detours: readonly Detour[], pilot: FlightState, orders: Orders, wing: readonly Wingman[] = [], route: Route = []): { detour: Detour; says?: string } | undefined {
  const { t } = pilot
  for (const { callsign, detour, flight } of lappingAt(s, t, detours)) {
    const delays = detour === 'delay'
    let before: Detour['before']
    if (delays) {
      if (flight.turning && !isTurning(flight)) ({ before } = detours.findLast((x) => x.callsign === callsign && x.t <= t)!)
    } else {
      const { film, start } = courseAt(s, callsign, t, detours)!
      const at = t + start + (entryTime(orders) === undefined ? LOOK_S : LOOK_ARRIVAL_S)
      film.upTo(at)
      // Once: the exercise goes on by one step at a time.
      before = film.turns.find((x) => x.t <= at && x.t > at - 1.5 * STEP_S)
    }
    if (!before) continue
    const { leg, from } = before
    if (pilotHas(s, leg, pilot, orders, callsign, detours) || wing.some((x) => wingHas(s, leg, x)) || (leg === 'base' && holdsRunway(s, pilot, wing, route))) return { detour: { callsign, t, path: 'delay', before: { leg, from } }, says: delayCall(s, callsign) }
    if (delays) return { detour: { callsign, t, path: 'lap', before: { leg, from } } }
  }
  return undefined
}
