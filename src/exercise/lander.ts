/**
 * The aircraft that is in the circuit before the pilot of an exercise with a tower. It is there from the first second, flown by the
 * model, and it talks with the tower at each leg. Three cases, one mechanism:
 * - it lands before a departure, and the pilot lines up behind it;
 * - it makes an arrival wait out of the zone (`waits`);
 * - it makes a flight fly over the circuit without its break (`taken`): it first takes off.
 * All its flight is known at the first second: the usual circuit, then the landing, and the parking. It begins somewhere in that circuit
 * for the meeting to be likely. After that, it does not wait for the pilot, nor hurry: the tower and the pilot adapt to it.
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

/** Before a departure, it is on its final that long after a usual pilot is at the holding point. */
const AT_POINT_S = 10
/** In real time, the first messages take that long before a usual pilot rolls and says that they are ready. Step by step, they take no time. */
const RADIO_S = 45
/** Before a departure, the tower speaks of it to the pilot only that long before it is at the runway: they need the time to answer, and to look for it. */
const ENOUGH_S = 25
/** The tower speaks of its base only that long before its last turn: it may say it twice, and it is still true. After that, it waits for the final. */
const STAYS_IN_BASE_S = 20
/** A flight is told to fly over the circuit without its break when this aircraft has been on its way to the runway for that long. */
const TURNED_BEFORE_S = 30
/** An arrival waits that long out of the zone, if it calls in time. */
const WAITS_S = 60
/** It takes off that long before an arrival is told to wait, at least: a pilot may call sooner than in the simulated flight. */
const TAKES_OFF_BEFORE_S = 110
/** The runway may be taken for this long after a break is allowed, with `SPARE_S` less: the other aircraft is then on a short final, below the flight. */
const AFTER_BREAK_S = 100
/** The runway is free that long before the tower clears the pilot to land, at least. Less than the wait: who would go in at once would find the runway taken. */
const SPARE_S = 50
/** At the holding point, it calls the tower that long before its take-off. */
const CALLS_BEFORE_S = 40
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
  /** What it does, from the beginning to the end. */
  starts: readonly Detour[]
  /** For an arrival that waits: the second when it has left the runway. */
  clearT?: number
}
const plans = new WeakMap<Scenario, Map<number, Plan>>()
/** `radioS`: what the messages of the pilot take before they roll. */
function planOf(s: Scenario, radioS = 0): Plan {
  const known = plans.get(s) ?? new Map<number, Plan>()
  plans.set(s, known)
  const plan = known.get(radioS) ?? (s.start === 'arrival' ? arrivalPlan(s) : departurePlan(s, radioS))
  known.set(radioS, plan)
  return plan
}

/** Seconds from its take-off to the turn to the base leg, and to the end of the landing. */
interface Lap {
  turnS: number
  finalS: number
  clearS: number
}
const lapsKnown = new WeakMap<Scenario, Lap>()
function lapOf(s: Scenario): Lap {
  const known = lapsKnown.get(s)
  if (known) return known
  const callsign = s.first!.short
  const circuit: Detour = { callsign, t: 0, path: 'circuit' }
  const turnS = whenLander(s, 'baseTurn', 0, [circuit])
  const landing: Detour[] = [circuit, { callsign, t: turnS, path: 'base' }]
  const finalS = whenLander(s, 'finalLevel', turnS, landing)
  let clearS = finalS
  while (clearS < LONGEST_S && !firstHas(s, 'firstClear', clearS, landing)) clearS++
  const lap = { turnS, finalS, clearS }
  lapsKnown.set(s, lap)
  return lap
}

/** The whole flight, from a take-off at this second. Before the first one: it is already in the circuit. */
function flightFrom(s: Scenario, takeoffT: number): readonly Detour[] {
  const callsign = s.first!.short
  const flown = (t: number): Detour[] => [{ callsign, t, path: 'circuit' }, { callsign, t: t + lapOf(s).turnS, path: 'base' }]
  if (takeoffT <= CALLS_BEFORE_S) return flown(Math.min(takeoffT, 0))
  const leavesT = takeoffT - CALLS_BEFORE_S - whenLander(s, 'holdingPoint', 0, [{ callsign, t: 0, path: 'taxi' }])
  return [...(leavesT > 0 ? [{ callsign, t: 0, path: 'parked' } as const] : []), { callsign, t: leavesT, path: 'taxi' }, ...flown(takeoffT)]
}

const departurePlan = (s: Scenario, radioS: number): Plan => ({ starts: flightFrom(s, Math.min(Math.round(taxiS(s) + radioS) + AT_POINT_S - lapOf(s).finalS, 0)) })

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
  const waits = Object.values(s.exercise.arrival?.value.points?.tower?.wait?.instead ?? {})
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
  const usualWay = toldAlone(s)
  flownTo.set(s, { usual: usualWay })
  const { why: told, enters, lands } = usualWay
  if (told === undefined) throw new Error(`${s.exercise.id}: the tower never says why`)
  const { turnS, clearS } = lapOf(s)
  if (!s.waits) return { starts: flightFrom(s, Math.round(told - TURNED_BEFORE_S - turnS)) }
  // The runway is free too late for a pilot who would go in at once. The tower speaks of an aircraft that is in the circuit.
  const starts = flightFrom(s, Math.round(Math.min(told + WAITS_S + lands! - enters! - SPARE_S - clearS, told - TAKES_OFF_BEFORE_S)))
  return { starts, clearT: starts.at(-1)!.t - turnS + clearS }
}

/** All that it does. `live`: in real time, the messages of the pilot take time. */
export const landerStarts = (s: Scenario, live = false): readonly Detour[] => (s.first ? planOf(s, live && s.start !== 'arrival' ? RADIO_S : 0).starts : [])

const lastPath = (s: Scenario, t: number, detours: readonly Detour[]) => detours.findLast((x) => x.callsign === s.first!.short && x.t <= t)?.path
/** Is it on its way to the runway, or already down? Otherwise it still has to turn to the base leg. */
const hasTurned = (s: Scenario, t: number, detours: readonly Detour[]) => lastPath(s, t, detours) === 'base'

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
  return [...(s.start === 'arrival' ? [ready] : []), airborne, ...Object.values(landing)].flat()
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
    return runwayAheadS(s, t, detours) >= TOO_LATE_S ? once(final, () => !firstHas(s, 'firstPassed', t, detours)) : undefined
  }
  return once(base, () => has('baseLevel') && !has('finalTurn'))
}

/** May the tower tell the pilot that it is on its base? `wait`: it has not said so. `gone`: it is still on its downwind leg, or about to turn to its final. */
function landerInBase(s: Scenario, t: number, detours: readonly Detour[], log: Log): 'wait' | 'now' | 'gone' {
  const leaves = (at: number) => landerHas(s, 'finalTurn', at, detours) || landerHas(s, 'finalLevel', at, detours)
  // Once it is down, it has no leg any more.
  if (!hasTurned(s, t, detours) || firstHas(s, 'firstPassed', t, detours) || leaves(t) || leaves(t + STAYS_IN_BASE_S)) return 'gone'
  return isSaid(legs(s).base, log) ? 'now' : 'wait'
}

/** Is this the other number in the landing sequence? The tower leaves it out: the aircraft that lands first is ahead of the pilot until it is down. */
export const wrongTurn = (s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): boolean =>
  line.who === 'tower' && line.turn !== undefined && (line.turn === 'behind') !== (s.first !== undefined && !firstHas(s, 'firstPassed', t, detours))

/** What the tower says about this aircraft waits for it, so nobody keeps it from talking. */
export const isAboutLander = (line: RadioLine): boolean => line.who === 'tower' && Boolean(line.comes || line.inBase || line.whileComes)

/** May the tower tell the pilot about it? `wait`: it is not on its final yet, or has not said so. `gone`: too late for the pilot to line up behind it. */
export function landerOnFinal(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[], log: Log): 'wait' | 'now' | 'gone' | undefined {
  if (line.who !== 'tower' || !s.first || !isAboutLander(line)) return undefined
  if (line.inBase) return landerInBase(s, t, detours, log)
  // Said as long as it has not passed.
  if (firstHas(s, 'firstPassed', t, detours)) return line.comes ? 'gone' : undefined
  if (!landerHas(s, 'finalLevel', t, detours)) return 'wait'
  if (line.comes && runwayAheadS(s, t, detours) < ENOUGH_S) return 'gone'
  return isSaid(legs(s).final, log) ? 'now' : 'wait'
}

/**
 * Is the lander in the way of an arrival that goes in now? It is, if it will still be on the final or on the runway when that has to be
 * free for the pilot. The simulated flight of each of them gives the times.
 */
function isInTheWay(s: Scenario, line: TowerLine, t: number, detours: readonly Detour[]): boolean {
  if (hasTurned(s, t, detours) && firstHas(s, 'firstClear', t, detours)) return false
  const { clearT } = planOf(s)
  // An aircraft flies over the circuit without its break as long as the runway is not free.
  return clearT === undefined || clearT + SPARE_S > t + landsS(s, line)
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
