/**
 * The aircraft that takes off from the runway of the pilot. The tower makes the pilot wait for it: at the holding point (« numéro 2 au
 * départ »), or on the final (« continuez approche »). It goes out of the zone by its own point, in the words of a pilot who leaves.
 * Before a departure, all that it does is known at the first second. Before a landing, the tower clears it once the pilot is on the
 * base leg: it is off the ground before they need the runway.
 */
import type { OrderData } from '../data/schema'
import { step as fly, STEP_S, type FlightState } from '../sim/flight'
import { KT_TO_MS } from '../sim/geo'
import type { Exchange } from './corrections'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { whoDoes } from './participants'
import { isLeftOut } from './route'
import { phaseOf, sentence, startState, theirsOf, type Scenario } from './scenario'
import { courseAt, othersAt, type Detour } from './traffic'
import { legNow, toGo } from './turn'

/** It gets to the holding point that long before the pilot, who may be there sooner than in a usual flight. */
const BEFORE_PILOT_S = 45
/** It leaves the holding point for the runway that long after it got there. */
const STAYS_S = 8
/** It rolls that long after a usual pilot has got there and said that they are ready. */
const ROLLS_AFTER_S = 15
/** It lines up that long before it rolls, and the tower clears it a little sooner. */
const LINES_UP_S = 30
const CLEARED_S = 12
/** It is off the ground that long before the pilot lands. */
const AIRBORNE_BEFORE_S = 22
/** A call that could not be made is dropped after that long. */
const STALE_S = 30

const nameOf = (s: Scenario): string | undefined => whoDoes(s, 'departs')?.callsign.short

/** Seconds that these orders take from there, up to this event. */
function lasts(s: Scenario, flight: FlightState, order: OrderData, event: 'holdingPoint' | 'airborne'): number {
  const orders = giveOrders(s, flight, startOrders(s), [order])
  let t = 0
  for (; t < 600 && !reached(s, flight, orders, event); t += STEP_S) flight = fly(flight, orders, s.world)
  return Math.round(t)
}

const known = new WeakMap<Scenario, { taxiS: number; rollS: number }>()
/** `s`: its own flight. */
function timesOf(s: Scenario) {
  const start = startState(s)
  const times = known.get(s) ?? {
    taxiS: lasts(s, start, { do: 'taxi', to: 'holdingPoint' }, 'holdingPoint'),
    rollS: lasts(s, { ...start, x: s.world.runway.x, y: s.world.runway.y, headingDeg: s.world.runway.deg }, { do: 'takeoff' }, 'airborne'),
  }
  known.set(s, times)
  return times
}

const onRunwayAndOut = (callsign: string, rollT: number): Detour[] => [{ callsign, t: rollT - LINES_UP_S, path: 'lineUp' }, { callsign, t: rollT, path: 'leave' }]

/** `radioS`: what the first messages of the pilot take before they roll. */
export function departingStarts(s: Scenario, radioS: number): readonly Detour[] {
  const callsign = nameOf(s)
  if (callsign === undefined) return []
  // It taxies from the first second, and waits there for an arrival.
  if (s.start === 'arrival') return [{ callsign, t: 0, path: 'taxi' }]
  const pilotS = timesOf({ ...s, others: [] }).taxiS
  // Its place on the parking is further than the one of the pilot.
  const leavesT = Math.min(0, pilotS - BEFORE_PILOT_S - timesOf(theirsOf(s, callsign)).taxiS)
  const thereT = whenThere(s, callsign, leavesT)
  const [, roll] = onRunwayAndOut(callsign, Math.max(pilotS + radioS + ROLLS_AFTER_S, thereT + STAYS_S + LINES_UP_S))
  return [{ callsign, t: leavesT, path: 'taxi' }, { callsign, t: thereT + STAYS_S, path: 'lineUp' }, roll!]
}

function whenThere(s: Scenario, callsign: string, leavesT: number): number {
  const taxi: Detour[] = [{ callsign, t: leavesT, path: 'taxi' }]
  let t = 0
  while (t < 600 && !isAtHoldingPoint(s, callsign, t, taxi)) t++
  return t
}

function isAtHoldingPoint(s: Scenario, callsign: string, t: number, detours: readonly Detour[]): boolean {
  const it = othersAt(s, t, detours).find((x) => x.callsign === callsign)
  const own = theirsOf(s, callsign)
  return Boolean(it && reached(own, it.flight, startOrders(own), 'holdingPoint'))
}

/** The pilot is on the base leg: the tower clears it. Nothing: not now. */
export function clearsDeparture(s: Scenario, flight: FlightState, detours: readonly Detour[]): readonly Detour[] {
  const callsign = nameOf(s)
  if (callsign === undefined || s.start !== 'arrival' || legNow(s, flight) !== 'base' || detours.some((x) => x.callsign === callsign && x.path === 'lineUp')) return []
  const landsS = toGo(s, flight)! / (phaseOf(s, 'final').speedKt * KT_TO_MS)
  const rollT = Math.round(flight.t + landsS - AIRBORNE_BEFORE_S - timesOf(theirsOf(s, callsign)).rollS)
  return onRunwayAndOut(callsign, Math.max(rollT, Math.ceil(flight.t) + LINES_UP_S))
}

/** Is it still on the ground? Nobody else uses the runway until then. */
export const holdsForDeparture = (s: Scenario, t: number, detours: readonly Detour[]): boolean =>
  Boolean(othersAt(s, t, detours).find((x) => x.callsign === nameOf(s))?.flight.onGround)

/** At the holding point, up to what the tower gives for the way out. Then the clearance, and its answer. */
function exchangesOf(mine: Scenario, callsign: string): { ready: Exchange; cleared: Exchange } {
  const s = theirsOf(mine, callsign)
  const said = ['holding-point', 'take-off'].flatMap((step) => s.rawTexts.steps[step]!.radio!).filter((line) => !isLeftOut(line, 'leave'))
    .map((line) => ({ who: line.who === 'tower' ? 'tower' as const : 'other' as const, text: s.fill(line.who === 'pilot' ? sentence(line, null) : line.text, { callsign }) }))
  const clearance = said.findLastIndex((x) => x.who === 'tower')
  return { ready: said.slice(0, clearance), cleared: said.slice(clearance) }
}

/** What it says to the tower now, if it has not said it. */
export function departingCall(s: Scenario, t: number, detours: readonly Detour[], log: readonly { text: string }[]): Exchange | undefined {
  const callsign = nameOf(s)
  const detour = callsign === undefined ? undefined : courseAt(s, callsign, t, detours)?.detour
  if (callsign === undefined || !detour) return undefined
  const { ready, cleared } = exchangesOf(s, callsign)
  const isSaid = (x: Exchange) => log.some(({ text }) => text === x[0]!.text)
  if (!isSaid(ready)) return detour.path === 'taxi' && isAtHoldingPoint(s, callsign, t, detours) ? ready : undefined
  const linesUp = detours.find((x) => x.callsign === callsign && x.path === 'lineUp')
  return linesUp && !isSaid(cleared) && t >= linesUp.t - CLEARED_S && t < linesUp.t + STALE_S ? cleared : undefined
}

/** All that it may say in this flight, for the sounds. */
export function everyDepartingCall(s: Scenario): Exchange {
  const callsign = nameOf(s)
  return callsign === undefined ? [] : Object.values(exchangesOf(s, callsign)).flat()
}
