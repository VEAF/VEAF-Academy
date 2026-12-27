/**
 * The aircraft that lands before a departure with a tower. It is in the circuit from the first second, flown by the model, and it
 * talks with the tower at each leg. It turns to the base leg for its landing to come when the pilot is at the holding point: a
 * pilot who taxies later sees it go a little further on the downwind leg, as anybody would do for a long final. Its last call
 * is in the lines of the step at the holding point: see `comes`.
 */
import type { EventName, RadioLine } from '../data/schema'
import { step as fly } from '../sim/flight'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { sentence, startState, theirsOf, type Scenario } from './scenario'
import { courseAt, firstHas, othersAt, runwayAheadS, type Detour } from './traffic'
import { flyWing, happened, startWing, type Wingman } from './wingmen'

/** Its place on the downwind leg at the beginning, from the threshold: usually, and at the earliest for a long taxi. */
const STARTS_NM = 1.2
const EARLIEST_NM = 3.2
/** It goes at least that long past the usual turn to the base leg, for the last messages to have their time, and at most that long. */
const LEAST_S = 5
const MOST_S = 45
/** From the holding point, the time of the first exchange with the tower there. */
const EXCHANGE_S = 15
/** The last messages before the pilot lines up behind it need that long, even if the tower says each one twice. */
const TIME_FOR_ALL_S = 50
/** Nobody waits longer than that for something in these flights, in seconds. */
const LONGEST_S = 900

/** Seconds from the parking to the holding point, for the pilot and all their wingmen. */
function taxiS(s: Scenario): number {
  let flight = startState(s)
  let orders = startOrders(s)
  let wing: readonly Wingman[] = startWing(s, flight, orders)
  orders = giveOrders(s, flight, orders, [{ do: 'taxi', to: 'holdingPoint' }])
  while (flight.t < LONGEST_S && !happened(s, { flight, orders, wing, detours: [] }, 'holdingPoint')) {
    flight = fly(flight, orders, s.world)
    wing = flyWing(s, wing, { flight, orders, detours: [] }).wing
  }
  return flight.t
}

/** Has the lander got there at this second? */
function landerHas(s: Scenario, event: EventName, t: number, detours: readonly Detour[]): boolean {
  const course = courseAt(s, s.first!.short, t, detours)
  const now = othersAt(s, t, detours).find((x) => x.callsign === s.first!.short)
  return Boolean(course && now && reached(theirsOf(s), now.flight, course.film.orders[Math.floor(t + course.start)]!, event))
}

function whenLander(s: Scenario, event: EventName, fromT: number, detours: readonly Detour[]): number {
  let t = fromT
  while (t < LONGEST_S && !landerHas(s, event, t, detours)) t++
  return t
}

interface Plan {
  /** Where it is on the downwind leg at the beginning. */
  start: Detour
  /** The usual turn to the base leg. */
  turnT: number
  /** From that turn to the final. */
  toFinalS: number
  taxiS: number
}
const plans = new WeakMap<Scenario, Plan>()
function planOf(s: Scenario): Plan {
  const known = plans.get(s)
  if (known) return known
  const callsign = s.first!.short
  const at = (fromNm: number): Detour => ({ callsign, t: 0, path: 'downwind', fromNm })
  const usual = at(STARTS_NM)
  const usualT = whenLander(s, 'baseTurn', 0, [usual])
  const turned: Detour[] = [usual, { callsign, t: usualT + LEAST_S, path: 'base' }]
  const toFinalS = whenLander(s, 'finalLevel', usualT + LEAST_S, turned) - usualT - LEAST_S
  const taxi = taxiS(s)
  // A long taxi, for four aircraft: it begins further away.
  const spareS = taxi + EXCHANGE_S - toFinalS - LEAST_S - usualT
  const perS = (othersAt(s, 0, [usual])[0]!.flight.speedKt) / 3600
  const start = at(Math.min(Math.max(STARTS_NM + spareS * perS, STARTS_NM), EARLIEST_NM))
  const plan = { start, turnT: whenLander(s, 'baseTurn', 0, [start]), toFinalS, taxiS: taxi }
  plans.set(s, plan)
  return plan
}

/** Those of the beginning. */
export const landerStarts = (s: Scenario): readonly Detour[] => (s.first ? [planOf(s).start] : [])

/** When the lander turns to the base leg: known once the pilot rolls. Until then, it goes on, but not forever. */
export function landerTurns(s: Scenario, { t, speedKt }: { t: number; speedKt: number }, detours: readonly Detour[]): readonly Detour[] {
  if (!s.first || detours.some((x) => x.callsign === s.first!.short && x.path === 'base')) return detours
  const { turnT, toFinalS, taxiS: taxi } = planOf(s)
  if (speedKt <= 0 && t < turnT + MOST_S) return detours
  const wantedT = t + taxi + EXCHANGE_S - toFinalS
  return [...detours, { callsign: s.first.short, t: Math.max(t, Math.min(Math.max(wantedT, turnT + LEAST_S), turnT + MOST_S)), path: 'base' }]
}

/** What the lander says on a leg, the answer of the tower, and its read-back: the sentences of the pilot who flies the circuit. */
function exchangeOn(s: Scenario, step: string): { who: 'tower' | 'other'; text: string }[] {
  const callsign = s.first!.short
  return s.rawTexts.steps[step]!.radio!.map((line) => ({
    who: line.who === 'tower' ? 'tower' : 'other',
    text: s.fill(line.who === 'pilot' ? sentence(line, null) : line.text, { callsign }),
  }))
}

type Exchange = ReturnType<typeof exchangeOn>
const exchanges = new WeakMap<Scenario, readonly [Exchange, Exchange, Exchange]>()
function legs(s: Scenario) {
  const { downwind, base, final } = s.exercise.landsFirst!.value.calls
  const known = exchanges.get(s) ?? ([exchangeOn(s, downwind), exchangeOn(s, base), exchangeOn(s, final)] as const)
  exchanges.set(s, known)
  return known
}
export const everyLanderCall = (s: Scenario) => (s.first ? legs(s).flat() : [])

/**
 * What the lander and the tower say to each other now, if nobody else talks. Each call is said on its leg, or not at all.
 */
export function landerCall(s: Scenario, t: number, detours: readonly Detour[], log: readonly { text: string }[]): { who: 'tower' | 'other'; text: string }[] | undefined {
  if (!s.first) return undefined
  const [onDownwind, onBase, onFinal] = legs(s)
  const said = (x: { text: string }[]) => log.some((y) => y.text === x[0]!.text)
  const turned = detours.some((x) => x.callsign === s.first!.short && x.path === 'base' && x.t <= t)
  if (!turned) return said(onDownwind) || !landerHas(s, 'downwindLevel', t, detours) ? undefined : onDownwind
  // The pilot is not at the holding point yet, and it is about to land: it does not wait for them to call.
  if (landerHas(s, 'finalLevel', t, detours)) return said(onFinal) || runwayAheadS(s, t, detours) >= TIME_FOR_ALL_S || firstHas(s, 'firstPassed', t, detours) ? undefined : onFinal
  return said(onBase) || !landerHas(s, 'baseLevel', t, detours) || landerHas(s, 'finalTurn', t, detours) ? undefined : onBase
}

/** Its call on the final: `wait`: it is not there yet. `gone`: too late for the pilot to line up behind it. */
export function landerOnFinal(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): 'wait' | 'now' | 'gone' | undefined {
  if (line.who !== 'other' || !line.comes || !s.first) return undefined
  if (firstHas(s, 'firstPassed', t, detours) || (landerHas(s, 'finalLevel', t, detours) && runwayAheadS(s, t, detours) < TIME_FOR_ALL_S)) return 'gone'
  return landerHas(s, 'finalLevel', t, detours) ? 'now' : 'wait'
}
