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
/** A flight is told to fly over the circuit without its break when this aircraft has been on its way to the runway for that long. */
const TURNED_BEFORE_S = 30
/** An arrival waits that long out of the zone, if it calls in time. */
const WAITS_S = 60
/** It begins its take-off that long before an arrival is told to wait, at least: a pilot may call sooner than in the simulated flight. */
const TAKES_OFF_BEFORE_S = 80
/** The runway may be taken for this long after a break is allowed, with `SPARE_S` less: the other aircraft is then on a short final, below the flight. */
const AFTER_BREAK_S = 100
/** The runway is free that long before the tower clears the pilot to land, at least. Less than the wait: who would go in at once would find the runway taken. */
const SPARE_S = 50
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
const reasons = (s: Scenario): string[] => linesOf(s, 'whileThere')
function linesOf(s: Scenario, about: 'whileThere' | 'onceRoom' | 'onceClear'): string[] {
  return Object.values(s.texts.steps).flatMap((x) => (x.radio ?? []).flatMap((line) => (line.who === 'tower' && line[about] ? [s.interpolate(line.text)] : [])))
}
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
  /** For an arrival that waits: from the turn of the lander to the base leg, until it has left the runway. */
  clearS?: number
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

/** What the tower says to an arrival, in seconds, in the simulated flight of the pilot without the lander. */
interface Told {
  why?: number
  enters?: number
  /** The runway has to be free: the pilot is cleared to land, or is soon on the runway after a break. */
  lands?: number
  /** The steps gone through until then. */
  steps: ReadonlySet<string>
}
/** `says`: what the pilot announces. Nothing: the usual intention of the flight. */
function toldAlone(s: Scenario, says?: string): Told {
  const alone: Scenario = { ...s, first: undefined }
  const [why, enters, lands, breaks] = [reasons(s), linesOf(s, 'onceRoom'), linesOf(s, 'onceClear'), breakLines(s)]
  const saidT = (x: { log: Log }, words: readonly string[]) => x.log.find((said) => said.who === 'tower' && words.includes(said.text))?.t
  const told = (x: { log: Log }): Omit<Told, 'steps'> => {
    const breakT = saidT(x, breaks)
    return { why: saidT(x, why), enters: saidT(x, enters), lands: breakT === undefined ? saidT(x, lands) : breakT + AFTER_BREAK_S }
  }
  // No further: this is flown at the beginning of each such exercise.
  const flown = flyOn(alone, startSession(alone), undefined, says, (x) => {
    const { why: whyT, lands: landsT } = told(x)
    return whyT !== undefined && (!s.waits || landsT !== undefined)
  })
  return { ...told(flown), steps: new Set(flown.route.map((x) => s.exercise.steps[x]!.id)) }
}
/** The tower clears a flight for its break with these: they take the place of the circuit without a break. */
function breakLines(s: Scenario): string[] {
  const waits = Object.values(s.exercise.arrival?.value.points?.tower?.wait.instead ?? {})
  return Object.entries(s.texts.steps).flatMap(([id, { radio = [] }]) => (waits.includes(id) ? [] : radio))
    .flatMap((line) => (line.who === 'tower' && line.whileThere ? (s.texts.steps[line.whileThere]?.radio ?? []) : []))
    .flatMap((line) => (line.who === 'tower' ? [s.interpolate(line.text)] : []))
}

type TowerLine = Extract<RadioLine, { who: 'tower' }>
const flownTo = new WeakMap<Scenario, { usual: Told; landing?: Told }>()
/** From the clearance to go in, until the runway has to be free: for the way that has this line. */
function landsS(s: Scenario, line: TowerLine): number {
  const known = flownTo.get(s) ?? { usual: toldAlone(s) }
  flownTo.set(s, known)
  const has = ({ steps }: Told) => [...steps].some((step) => s.rawTexts.steps[step]?.radio?.some((x) => x.who === 'tower' && x.text === line.text && x.whileThere === line.whileThere))
  // A flight that comes to land does not go the way of a break.
  if (!has(known.usual)) known.landing ??= toldAlone(s, 'land')
  const { enters, lands } = known.landing && !has(known.usual) ? known.landing : known.usual
  if (enters === undefined || lands === undefined) throw new Error(`${s.exercise.id}: the tower never clears the pilot`)
  return lands - enters
}

/** The flight of the pilot, alone, says when the tower gives its reason. */
function arrivalPlan(s: Scenario): Plan {
  const callsign = s.first!.short
  const usualWay = toldAlone(s)
  flownTo.set(s, { usual: usualWay })
  const { why: told, enters, lands } = usualWay
  if (told === undefined) throw new Error(`${s.exercise.id}: the tower never says why`)
  const fromTakeoffS = () => whenLander(s, 'baseTurn', 0, [{ callsign, t: 0, path: 'circuit' }])
  const plan = { toFinalS: 0, taxiS: 0 }
  /** It flies the circuit from its take-off. */
  const takesOff = (takeoffT: number): readonly Detour[] => {
    if (takeoffT <= CALLS_BEFORE_S) return [{ callsign, t: Math.min(takeoffT, 0), path: 'circuit' }]
    const leavesT = takeoffT - CALLS_BEFORE_S - whenLander(s, 'holdingPoint', 0, [{ callsign, t: 0, path: 'taxi' }])
    return [...(leavesT > 0 ? [{ callsign, t: 0, path: 'parked' } as const] : []), { callsign, t: leavesT, path: 'taxi' }]
  }
  if (!s.waits) {
    const turnT = told - TURNED_BEFORE_S
    return { ...plan, turnT, starts: takesOff(turnT - fromTakeoffS()) }
  }
  const usual = onDownwind(s, STARTS_NM)
  const usualT = whenLander(s, 'baseTurn', 0, [usual])
  /** From its turn at this second, until it has left the runway. */
  const clearAfterS = (start: Detour, turnT: number) => {
    const turned: Detour[] = [start, { callsign, t: turnT, path: 'base' }]
    let t = turnT
    while (t < LONGEST_S && !firstHas(s, 'firstClear', t, turned)) t++
    return t - turnT
  }
  const clearS = clearAfterS(usual, usualT)
  // The runway is free too late for a pilot who would go in at once.
  const turnT = told + WAITS_S + (lands! - enters!) - SPARE_S - clearS
  const fromNm = STARTS_NM + (turnT - usualT) * speedOf(s, usual)
  if (fromNm <= EARLIEST_ARRIVAL_NM) return { ...plan, turnT, clearS, starts: [onDownwind(s, Math.max(fromNm, STARTS_NM))] }
  const lapS = fromTakeoffS()
  const takeoffT = turnT - lapS
  // The tower speaks of an aircraft that is in the circuit. It then goes a little further on its downwind leg, and comes back as much on the final.
  const soonerS = Math.max(Math.round(takeoffT - (told - TAKES_OFF_BEFORE_S)), 0)
  if (!soonerS) return { ...plan, turnT, clearS, starts: takesOff(takeoffT) }
  const circuit: Detour = { callsign, t: 0, path: 'circuit' }
  let turnS = Math.round(lapS + soonerS)
  let backS = clearAfterS(circuit, turnS)
  while (backS + turnS > lapS + clearS + soonerS && turnS > lapS) backS = clearAfterS(circuit, --turnS)
  return { ...plan, turnT: takeoffT - soonerS + turnS, clearS: backS, starts: takesOff(takeoffT - soonerS) }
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
  return [...(s.start === 'arrival' ? [ready, airborne] : []), ...Object.values(landing)].flat()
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

/**
 * Is the lander in the way of an arrival that goes in now? It is, if it will still be on the final or on the runway when that has to be
 * free for the pilot. The simulated flight of each of them gives the times.
 */
function isInTheWay(s: Scenario, line: TowerLine, t: number, detours: readonly Detour[]): boolean {
  if (hasTurned(s, t, detours) && firstHas(s, 'firstClear', t, detours)) return false
  const { turnT, clearS } = planOf(s)
  // An aircraft flies over the circuit without its break as long as the runway is not free.
  if (clearS === undefined) return true
  const turnedT = detours.find((x) => x.callsign === s.first!.short && x.path === 'base')?.t ?? Math.max(t, turnT)
  return turnedT + clearS + SPARE_S > t + landsS(s, line)
}

/** Does the tower still wait for this aircraft, before it says this to the pilot? */
export function towerWaits(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[], log: Log): boolean {
  if (stillLanding(s, line, t, detours)) return true
  if (line.who !== 'tower' || !line.onceRoom || !s.first) return false
  // Nor in the middle of an exchange with it.
  return isInTheWay(s, line, t, detours) || Object.values(legs(s)).some((x) => hasBegun(x, log) && !isSaid(x, log))
}

/** The tower would say this because of an aircraft that is not in the way any more: the name of the step that takes the place of the present one. */
export const reasonGone = (s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): string | undefined =>
  line.who === 'tower' && line.whileThere && s.first && !isInTheWay(s, line, t, detours) ? line.whileThere : undefined
