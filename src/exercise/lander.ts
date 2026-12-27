/**
 * The aircraft that is in the circuit before the pilot of an exercise with a tower. It is there from the first second, flown by the
 * model, and it talks with the tower at each leg. Three cases, one mechanism:
 * - it lands before a departure, and the pilot lines up behind it;
 * - it makes an arrival wait out of the zone (`waits`);
 * - it makes a flight fly over the circuit without its break (`taken`): it first takes off.
 * It turns to the base leg for its landing to come at the right time. Before a departure, a pilot who is late sees it go a little
 * further on the downwind leg, as anybody would do for a long final. It then lands, and taxies to the parking.
 */
import type { EventName, RadioLine } from '../data/schema'
import { step as fly } from '../sim/flight'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { flyOn } from './reference'
import { isLeftOut } from './route'
import { sentence, startState, theirsOf, type Scenario } from './scenario'
import { startSession } from './session'
import { courseAt, firstHas, othersAt, runwayAheadS, stillLanding, type Detour } from './traffic'
import { flyWing, happened, startWing, type Wingman } from './wingmen'

/** Its place on the downwind leg at the beginning, from the threshold: usually, and at the earliest for a long taxi, or for an arrival. */
const STARTS_NM = 1.2
const EARLIEST_NM = 3.2
const EARLIEST_ARRIVAL_NM = 6
/** It goes at least that long past the usual turn to the base leg, for the last messages to have their time, and at most that long. */
const LEAST_S = 5
const MOST_S = 45
/** From the holding point, the time of the first exchange with the tower there. */
const EXCHANGE_S = 15
/** The last messages before the pilot lines up behind it need that long, even if the tower says each one twice. */
const TIME_FOR_ALL_S = 50
/** An arrival hears why it waits when this aircraft is on the base leg, or about to turn to it. A flight comes back for its break sooner than from the point. */
const TURNED_BEFORE_S = { waits: 15, taken: 30 }
/** At the holding point, it calls the tower that long before its take-off. */
const CALLS_BEFORE_S = 25
/** Closer than that to the runway, nobody clears it to land any more. */
const TOO_LATE_S = 10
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

/** What the tower says to the pilot because of this aircraft. */
const reasons = (s: Scenario): string[] =>
  Object.values(s.texts.steps).flatMap((x) => (x.radio ?? []).flatMap((line) => (line.who === 'tower' && line.whileThere ? [s.interpolate(line.text)] : [])))
type Log = readonly { who: string; text: string; t: number }[]

interface Plan {
  /** What it does from the beginning. */
  starts: readonly Detour[]
  /** The turn to the base leg: the usual one, or for an arrival, the one that comes at the right time. */
  turnT: number
  /** From that turn to the final. */
  toFinalS: number
  /** Of the pilot. */
  taxiS: number
}
const plans = new WeakMap<Scenario, Plan>()
function planOf(s: Scenario): Plan {
  const known = plans.get(s)
  if (known) return known
  const plan = s.start === 'arrival' ? arrivalPlan(s) : departurePlan(s)
  plans.set(s, plan)
  return plan
}

const onDownwind = (s: Scenario, fromNm: number): Detour => ({ callsign: s.first!.short, t: 0, path: 'downwind', fromNm })
const speedOf = (s: Scenario, start: Detour) => othersAt(s, 0, [start])[0]!.flight.speedKt / 3600

function departurePlan(s: Scenario): Plan {
  const usual = onDownwind(s, STARTS_NM)
  const usualT = whenLander(s, 'baseTurn', 0, [usual])
  const turned: Detour[] = [usual, { callsign: s.first!.short, t: usualT + LEAST_S, path: 'base' }]
  const toFinalS = whenLander(s, 'finalLevel', usualT + LEAST_S, turned) - usualT - LEAST_S
  const taxi = taxiS(s)
  // A long taxi, for four aircraft: it begins further away.
  const spareS = taxi + EXCHANGE_S - toFinalS - LEAST_S - usualT
  const start = onDownwind(s, Math.min(Math.max(STARTS_NM + spareS * speedOf(s, usual), STARTS_NM), EARLIEST_NM))
  return { starts: [start], turnT: whenLander(s, 'baseTurn', 0, [start]), toFinalS, taxiS: taxi }
}

/** The flight of the pilot, alone, says when the tower gives its reason. */
function arrivalPlan(s: Scenario): Plan {
  const callsign = s.first!.short
  const alone: Scenario = { ...s, first: undefined }
  const why = reasons(s)
  const reason = (x: { log: Log }) => x.log.findLast((said) => said.who === 'tower' && why.includes(said.text))
  // No further: this is flown at the beginning of each such exercise.
  const told = reason(flyOn(alone, startSession(alone), undefined, undefined, (x) => reason(x) !== undefined))?.t
  if (told === undefined) throw new Error(`${s.exercise.id}: the tower never says why`)
  const turnT = told - TURNED_BEFORE_S[s.waits ? 'waits' : 'taken']
  const plan = { turnT, toFinalS: 0, taxiS: 0 }
  if (s.waits) {
    const usual = onDownwind(s, STARTS_NM)
    const early = turnT - whenLander(s, 'baseTurn', 0, [usual])
    return { ...plan, starts: [onDownwind(s, Math.min(Math.max(STARTS_NM + early * speedOf(s, usual), STARTS_NM), EARLIEST_ARRIVAL_NM))] }
  }
  // It flies the circuit from its take-off.
  const takeoffT = turnT - whenLander(s, 'baseTurn', 0, [{ callsign, t: 0, path: 'circuit' }])
  if (takeoffT <= CALLS_BEFORE_S) return { ...plan, starts: [{ callsign, t: Math.min(takeoffT, 0), path: 'circuit' }] }
  const leavesT = takeoffT - CALLS_BEFORE_S - whenLander(s, 'holdingPoint', 0, [{ callsign, t: 0, path: 'taxi' }])
  return { ...plan, starts: [...(leavesT > 0 ? [{ callsign, t: 0, path: 'parked' } as const] : []), { callsign, t: leavesT, path: 'taxi' }] }
}

/** Those of the beginning. */
export const landerStarts = (s: Scenario): readonly Detour[] => (s.first ? planOf(s).starts : [])

const lastPath = (s: Scenario, t: number, detours: readonly Detour[]) => detours.findLast((x) => x.callsign === s.first!.short && x.t <= t)?.path
/** Is it on its way to the runway, or already down? Otherwise it still has to turn to the base leg. */
const hasTurned = (s: Scenario, t: number, detours: readonly Detour[]) => lastPath(s, t, detours) === 'base'

/**
 * What the lander does next, when it depends on the pilot or on the tower. Its turn to the base leg before a departure is known
 * once the pilot rolls. Until then, it goes on, but not forever.
 */
export function landerTurns(s: Scenario, { t, speedKt }: { t: number; speedKt: number }, detours: readonly Detour[], log: Log): readonly Detour[] {
  if (!s.first || detours.some((x) => x.callsign === s.first!.short && x.path === 'base')) return detours
  const callsign = s.first.short
  const { turnT, toFinalS, taxiS: taxi } = planOf(s)
  if (s.start === 'arrival') {
    if (lastPath(s, t, detours) === 'taxi') return isSaid(legs(s).ready, log) ? [...detours, { callsign, t, path: 'circuit' }] : detours
    return t >= turnT && landerHas(s, 'baseTurn', t, detours) ? [...detours, { callsign, t, path: 'base' }] : detours
  }
  if (speedKt <= 0 && t < turnT + MOST_S) return detours
  const wantedT = t + taxi + EXCHANGE_S - toFinalS
  return [...detours, { callsign, t: Math.max(t, Math.min(Math.max(wantedT, turnT + LEAST_S), turnT + MOST_S)), path: 'base' }]
}

type Exchange = readonly { who: 'tower' | 'other'; text: string }[]
type Call = 'ready' | 'airborne' | 'downwind' | 'base' | 'final'

/** What the lander says there, the answer of the tower, and its read-back: the sentences of the pilot who flies the circuit. */
function exchangeOn(s: Scenario, steps: readonly string[]): Exchange {
  const callsign = s.first!.short
  return steps.flatMap((step) => s.rawTexts.steps[step]!.radio!).filter((line) => !isLeftOut(line, 'circuit')).map((line) => ({
    who: line.who === 'tower' ? 'tower' : 'other',
    text: s.fill(line.who === 'pilot' ? sentence(line, null) : line.text, { callsign }),
  }))
}

const exchanges = new WeakMap<Scenario, Record<Call, Exchange>>()
function legs(s: Scenario): Record<Call, Exchange> {
  const known = exchanges.get(s)
  if (known) return known
  const { ready, airborne, downwind, base, final } = s.exercise.landsFirst!.value.calls
  const all = { ready: exchangeOn(s, ready), airborne: exchangeOn(s, airborne), downwind: exchangeOn(s, downwind), base: exchangeOn(s, base), final: exchangeOn(s, final) }
  exchanges.set(s, all)
  return all
}
/** All it may say in this flight, for the sounds. */
export const everyLanderCall = (s: Scenario) => {
  if (!s.first) return []
  const { ready, airborne, ...landing } = legs(s)
  return [...(s.taken ? [ready, airborne] : []), ...Object.values(landing)].flat()
}

const hasBegun = ([first]: Exchange, log: Log) => log.some((x) => x.text === first!.text)
/** To its last word. */
const isSaid = (exchange: Exchange, log: Log) => log.some((x) => x.text === exchange.at(-1)!.text)

/**
 * What the lander and the tower say to each other now, if nobody else talks. Each call is said on its leg, or not at all.
 */
export function landerCall(s: Scenario, t: number, detours: readonly Detour[], log: Log): Exchange | undefined {
  if (!s.first) return undefined
  const { ready, airborne, downwind, base, final } = legs(s)
  const once = (exchange: Exchange, now: () => boolean) => (hasBegun(exchange, log) || !now() ? undefined : exchange)
  const has = (event: EventName) => landerHas(s, event, t, detours)
  const path = lastPath(s, t, detours)
  if (path === 'parked') return undefined
  if (path === 'taxi') return once(ready, () => has('holdingPoint'))
  if (path === 'circuit' && !has('downwindLevel')) return once(airborne, () => has('airborne') && !has('crosswindEstablished'))
  if (!hasTurned(s, t, detours)) return once(downwind, () => has('downwindLevel'))
  if (has('finalLevel')) {
    const leftS = runwayAheadS(s, t, detours)
    // Before a departure, this call is in the lines of the pilot. They are not at the holding point yet, and it is about to land: it does not wait for them.
    const calls = s.start === 'arrival' ? leftS >= TOO_LATE_S : leftS < TIME_FOR_ALL_S
    return calls ? once(final, () => !firstHas(s, 'firstPassed', t, detours)) : undefined
  }
  return once(base, () => has('baseLevel') && !has('finalTurn'))
}

/** Its call on the final: `wait`: it is not there yet. `gone`: too late for the pilot to line up behind it. */
export function landerOnFinal(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): 'wait' | 'now' | 'gone' | undefined {
  if (line.who !== 'other' || !line.comes || !s.first) return undefined
  if (firstHas(s, 'firstPassed', t, detours) || (landerHas(s, 'finalLevel', t, detours) && runwayAheadS(s, t, detours) < TIME_FOR_ALL_S)) return 'gone'
  return landerHas(s, 'finalLevel', t, detours) ? 'now' : 'wait'
}

/** Does the tower still wait for this aircraft, before it says this to the pilot? */
export function towerWaits(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[], log: Log): boolean {
  if (stillLanding(s, line, t, detours)) return true
  if (line.who !== 'tower' || !line.onceFinal || !s.first || isSaid(legs(s).final, log)) return false
  // Its last exchange has begun, or it still has the time for it.
  return hasBegun(legs(s).final, log) || !hasTurned(s, t, detours) || (!firstHas(s, 'firstPassed', t, detours) && runwayAheadS(s, t, detours) >= TOO_LATE_S)
}

/** The tower would say this because of an aircraft that has left the runway: the name of the step that takes the place of the present one. */
export const reasonGone = (s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): string | undefined =>
  line.who === 'tower' && s.first && hasTurned(s, t, detours) && firstHas(s, 'firstClear', t, detours) ? line.whileThere : undefined
