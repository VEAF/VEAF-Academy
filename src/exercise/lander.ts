/**
 * The aircraft that is in the circuit before the pilot of an exercise with a tower. It is there from the first second, flown by the
 * model, and it talks with the tower at each leg. Three cases, one mechanism:
 * - it lands before a departure, and the pilot lines up behind it;
 * - it makes an arrival wait out of the zone (`sequence`: `waits`);
 * - it makes a flight fly over the circuit without its break (`around`): it first takes off.
 * All its flight is known at the first second: the usual circuit, then the landing, and the parking. It begins somewhere in that circuit
 * for the meeting to be likely. Where nobody takes off from the runway of the landings, it comes from out of the zone instead: see `flown.ts`. After that, it does not wait for the pilot, nor hurry: the pilot adapts to it, and so does the tower: see `tower.ts`.
 */
import { towerSlipKinds, type EventName, type RadioLine } from '../data/schema'
import { step as fly } from '../sim/flight'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { departingCall, departingStarts } from './departing'
import { flownBy, flownCall } from './flown'
import { flyOn } from './reference'
import { allWho, whoDoes } from './participants'
import { isLeftOut } from './route'
import { withSlip, type Exchange } from './corrections'
import { landerCalls, sentence, startState, theirsOf, type LanderCall, type Scenario } from './scenario'
import { startSession } from './session'
import { courseAt, firstHas, isOffRunway, landerAt, othersAt, runwayAheadS, type Detour } from './traffic'
import { flyWing, happened, startWing, type Wingman } from './wingmen'

/** Before a departure, it is on its final that long after a usual pilot is at the holding point. */
const AT_POINT_S = 10
/** In real time, the first messages take that long before a usual pilot rolls and says that they are ready. Step by step, they take no time. */
const RADIO_S = 45
/** A flight is told to fly over the circuit without its break when this aircraft has been on its way to the runway for that long. */
const TURNED_BEFORE_S = 30
/** An arrival waits that long out of the zone, if it calls in time. */
const WAITS_S = 60
/** The same in a line of aircraft, where the runway has to be free just in time: the pilot has had the time to turn above the point. */
const WAITS_IN_LINE_S = 85
const IN_LINE_BEFORE_S = 20
/** It takes off that long before an arrival is told to wait, at least: a pilot may call sooner than in the simulated flight. */
const TAKES_OFF_BEFORE_S = 110
/** The runway may be taken for this long after a break is allowed, with `SPARE_S` less: the other aircraft is then on a short final, below the flight. */
const AFTER_BREAK_S = 100
/** The runway is free that long before the tower clears the pilot to land, at least. Less than the wait: who would go in at once would find the runway taken. */
const SPARE_S = 50
/** With two aircraft ahead, or with one that has to be on the runway while the pilot is on their final: then, it is free a little after the first call of that final. */
const SPARE_THIRD_S = 25
const SPARE_CLOSE_S = -6
export const spareS = (s: Scenario): number => (s.queued === 'close' ? SPARE_CLOSE_S : whoDoes(s, 'leads') ? SPARE_THIRD_S : SPARE_S)
/** Who lands before this aircraft is that far ahead of it. */
const LEADS_BY_S = 100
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

/** Does it come from out of the zone? */
const comesIn = (s: Scenario): boolean => whoDoes(s, 'lands')?.plan.from !== undefined
const nameOf = (s: Scenario): string => whoDoes(s, 'lands')!.callsign.short

/** Has the lander got there at this second? */
export function landerHas(s: Scenario, event: EventName, t: number, detours: readonly Detour[]): boolean {
  const course = courseAt(s, nameOf(s), t, detours)
  const now = landerAt(s, t, detours)
  return Boolean(course && now && reached(theirsOf(s, nameOf(s)), now.flight, course.film.orders[Math.floor(t + course.start)]!, event))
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
export type Log = readonly { who: string; text: string; t: number }[]

export interface Plan {
  /** What it does, from the beginning to the end. */
  starts: readonly Detour[]
  /** For an arrival that waits: the second when it has left the runway. */
  clearT?: number
  /** For an arrival in a line of aircraft: the second when the tower lets it go in. */
  entersT?: number
}
const plans = new WeakMap<Scenario, Map<number, Plan>>()
/** `radioS`: what the messages of the pilot take before they roll. */
export function planOf(s: Scenario, radioS = 0): Plan {
  const known = plans.get(s) ?? new Map<number, Plan>()
  plans.set(s, known)
  const plan = known.get(radioS) ?? (s.start === 'arrival' ? arrivalPlan(s) : departurePlan(s, radioS))
  known.set(radioS, plan)
  return plan
}

/** Seconds from its take-off, or from the beginning of its arrival, to the turn to the base leg, and to the end of the landing. */
interface Lap {
  /** For who comes from out of the zone: to the downwind leg. */
  downwindS?: number
  turnS: number
  finalS: number
  clearS: number
}
const lapsKnown = new WeakMap<Scenario, Lap>()
function lapOf(s: Scenario): Lap {
  const known = lapsKnown.get(s)
  if (known) return known
  const callsign = nameOf(s)
  const comes = comesIn(s)
  const { downwindS } = comes ? flownBy(s, callsign) : {}
  const circuit: Detour = { callsign, t: 0, path: 'circuit' }
  const turnS = comes ? Math.ceil(flownBy(s, callsign).baseS!) : whenLander(s, 'baseTurn', 0, [circuit])
  const landing: Detour[] = comes ? [{ callsign, t: 0, path: 'flown' }] : [circuit, { callsign, t: turnS, path: 'base' }]
  const finalS = whenLander(s, 'finalLevel', turnS, landing)
  let clearS = finalS
  while (clearS < LONGEST_S && !firstHas(s, 'firstClear', clearS, landing)) clearS++
  const lap = { ...(downwindS !== undefined && { downwindS }), turnS, finalS, clearS }
  lapsKnown.set(s, lap)
  return lap
}

/** The whole flight, from a take-off at this second. Before the first one: it is already in the circuit. */
function flightFrom(s: Scenario, takeoffT: number): readonly Detour[] {
  const callsign = nameOf(s)
  // Nobody appears on the way, and its first call is over.
  if (comesIn(s)) return [{ callsign, t: Math.min(takeoffT, -1), path: 'flown' }]
  const flown = (t: number): Detour[] => [{ callsign, t, path: 'circuit' }, { callsign, t: t + lapOf(s).turnS, path: 'base' }]
  // In a line of aircraft, a few seconds count: it may be at the holding point from the first one.
  if (takeoffT <= (s.queued ? 0 : CALLS_BEFORE_S)) return flown(Math.min(takeoffT, 0))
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
  const alone: Scenario = { ...s, others: s.others.filter((x) => x.plan.does !== 'lands' && x.plan.does !== 'leads') }
  const [why, enters, lands, breaks] = [reasons(s), linesOf(s, 'onceRoom'), linesOf(s, 'onceClear'), breakLines(s)]
  const saidT = (x: { log: Log }, words: readonly string[]) => x.log.find((said) => said.who === 'tower' && words.includes(said.text))?.t
  const told = (x: { log: Log }): Omit<Told, 'steps'> => {
    const breakT = saidT(x, breaks)
    return { why: saidT(x, why), enters: saidT(x, enters), lands: breakT === undefined ? saidT(x, lands) : breakT + AFTER_BREAK_S }
  }
  // No further: this is flown at the beginning of each such exercise.
  const flown = flyOn(alone, startSession(alone), undefined, says, (x) => {
    const { why: whyT, lands: landsT } = told(x)
    return whyT !== undefined && (s.sequence !== 'waits' || landsT !== undefined)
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

export type TowerLine = Extract<RadioLine, { who: 'tower' }>
const flownTo = new WeakMap<Scenario, { usual: Told; landing?: Told }>()
/** From the clearance to go in, until the runway has to be free: for the way that has this line. */
export function landsS(s: Scenario, line: TowerLine): number {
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
  const { downwindS, turnS, clearS } = lapOf(s)
  if (s.sequence !== 'waits') return { starts: flightFrom(s, Math.round(told - TURNED_BEFORE_S - turnS)) }
  // The runway is free too late for a pilot who would go in at once. The tower speaks of an aircraft that is in the circuit.
  // In a line, a few seconds count: the time of the pilot is the one of a flight that really waits.
  const entersT = s.queued && Math.round(told + WAITS_IN_LINE_S)
  const freeT = (entersT ? toldAlone({ ...s, entersT }).lands! : told + WAITS_S + lands! - enters!) - spareS(s)
  const starts = flightFrom(s, Math.round(Math.min(freeT - clearS, told - (downwindS ?? (entersT ? IN_LINE_BEFORE_S : TAKES_OFF_BEFORE_S)))))
  const landedFromT = starts.at(-1)!.t - (comesIn(s) ? 0 : turnS)
  return { starts: [...starts, ...leaderStarts(s, landedFromT + lapOf(s).clearS)], clearT: landedFromT + clearS, ...(entersT && { entersT }) }
}

/** Who lands before that one: it leaves the runway that long before it. */
function leaderStarts(s: Scenario, clearT: number): readonly Detour[] {
  const leader = whoDoes(s, 'leads')
  if (!leader) return []
  const callsign = leader.callsign.short
  const { film } = flownBy(s, callsign)
  let clearS = 0
  for (let landed = false; clearS < LONGEST_S; clearS++) {
    film.upTo(clearS)
    const flight = film.states[clearS]!
    landed ||= flight.onGround
    if (landed && isOffRunway(s, flight)) break
  }
  return [{ callsign, t: Math.min(Math.round(clearT - LEADS_BY_S - clearS), -1), path: 'flown' }]
}
const leaderIsDown = (s: Scenario, t: number, detours: readonly Detour[]): boolean => {
  const leader = othersAt(s, t, detours).find((x) => x.callsign === whoDoes(s, 'leads')?.callsign.short)
  return !leader || isOffRunway(s, leader.flight)
}

/** All that it does. `live`: in real time, the messages of the pilot take time. */
export const landerStarts = (s: Scenario, live = false): readonly Detour[] => (whoDoes(s, 'lands') ? planOf(s, live && s.start !== 'arrival' ? RADIO_S : 0).starts : departingStarts(s, live ? RADIO_S : 0))

const lastDetour = (s: Scenario, t: number, detours: readonly Detour[]) => detours.findLast((x) => x.callsign === nameOf(s) && x.t <= t)
/** Is it on its way to the runway, or already down? Otherwise it still has to turn to the base leg. */
export function hasTurned(s: Scenario, t: number, detours: readonly Detour[]): boolean {
  const last = lastDetour(s, t, detours)
  return last?.path === 'base' || (last?.path === 'flown' && t - last.t >= lapOf(s).turnS)
}

/** What the lander says there, the answer of the tower, and its read-back: the sentences of the pilot who flies the circuit. */
function exchangeOn(mine: Scenario, steps: readonly string[]): Exchange {
  const callsign = nameOf(mine)
  const s = theirsOf(mine, callsign)
  // Another aircraft lands before it: the tower gives it the second place too.
  const leads = whoDoes(mine, 'leads')
  if (leads && steps === mine.exercise.landsFirst!.value.calls.downwind) {
    const radio = s.rawTexts.steps['enter-downwind']!.radio!
    const behind = radio.findIndex((x) => x.who === 'tower' && x.turn === 'behind')
    const firstType = theirsOf(mine, leads.callsign.short).aircraft.radioName?.value.short ?? theirsOf(mine, leads.callsign.short).aircraft.name
    return [radio[0]!, radio[behind]!, radio[behind + 1]!].map((line) => ({ who: line.who === 'tower' ? 'tower' : 'other', text: s.fill(line.who === 'pilot' ? sentence(line, null) : line.text, { callsign, firstType }) }))
  }
  return steps.flatMap((step) => s.rawTexts.steps[step]!.radio!).filter((line) => !isLeftOut(line, 'circuit')).map((line) => ({
    who: line.who === 'tower' ? 'tower' : 'other',
    text: s.fill(line.who === 'pilot' ? sentence(line, null) : line.text, { callsign }),
  }))
}

const exchanges = new WeakMap<Scenario, Record<LanderCall, Exchange>>()
/** Each one with the mistake that was drawn for it. */
export function legs(s: Scenario): Record<LanderCall, Exchange> {
  const known = exchanges.get(s)
  if (known) return known
  const { callsign, plan } = whoDoes(s, 'lands')!
  const { calls } = s.exercise.landsFirst!.value
  const all = Object.fromEntries(landerCalls.map((x) => [x, withSlip(theirsOf(s, callsign.short), callsign.short, exchangeOn(s, calls[x]), plan.slips?.[x])])) as Record<LanderCall, Exchange>
  exchanges.set(s, all)
  return all
}
/** All it may say in this flight, for the sounds. */
export const everyLanderCall = (s: Scenario) => {
  if (!whoDoes(s, 'lands')) return []
  const { calls } = s.exercise.landsFirst!.value
  const said = landerCalls.filter((x) => (x === 'ready' ? s.start === 'arrival' && !comesIn(s) : x !== 'airborne' || !comesIn(s))).map((x) => exchangeOn(s, calls[x]))
  return said.flatMap((x) => [x, ...towerSlipKinds.map((kind) => withSlip(theirsOf(s, nameOf(s)), nameOf(s), x, kind))]).flat()
}

export const hasBegun = ([first]: Exchange, log: Log) => log.some((x) => x.text === first!.text)
/** To its last word. */
export const isSaid = (exchange: Exchange, log: Log) => log.some((x) => x.text === exchange.at(-1)!.text)

/**
 * What the lander and the tower say to each other now, if nobody else talks. Each call is said on its leg, or not at all.
 */
function callOfLander(s: Scenario, t: number, detours: readonly Detour[], log: Log): Exchange | undefined {
  if (!whoDoes(s, 'lands')) return undefined
  const { ready, airborne, downwind, base, final } = legs(s)
  const once = (exchange: Exchange, now: () => boolean) => (hasBegun(exchange, log) || !now() ? undefined : exchange)
  const has = (event: EventName) => landerHas(s, event, t, detours)
  const last = lastDetour(s, t, detours)
  if (!last) return undefined
  const { path } = last
  if (path === 'parked') return undefined
  // Before the circuit, all that a pilot says there.
  if (path === 'flown' && t - last.t < lapOf(s).downwindS!) return flownCall(s, nameOf(s), t - last.t, log)
  if (path === 'taxi') return once(ready, () => has('holdingPoint'))
  if (path === 'circuit' && !has('downwindLevel')) return once(airborne, () => has('airborne') && !has('crosswindEstablished'))
  if (!hasTurned(s, t, detours)) return once(downwind, () => has('downwindLevel'))
  if (has('finalLevel')) {
    return runwayAheadS(s, t, detours) >= TOO_LATE_S ? once(final, () => !firstHas(s, 'firstPassed', t, detours) && leaderIsDown(s, t, detours)) : undefined
  }
  return once(base, () => has('baseLevel') && !has('finalTurn'))
}

/** The other aircraft that talks to the tower now, and their exchange. Who lands before the pilot comes first: the pilot needs it. */
export function talksToTower(s: Scenario, t: number, detours: readonly Detour[], log: Log): { callsign: string; exchange: Exchange } | undefined {
  const lander = callOfLander(s, t, detours, log)
  if (lander) return { callsign: nameOf(s), exchange: lander }
  const leader = whoDoes(s, 'leads')?.callsign.short
  const comes = leader && detours.find((x) => x.callsign === leader)
  const its = comes && flownCall(s, leader, t - comes.t, log)
  if (its) return { callsign: leader, exchange: its }
  const departs = departingCall(s, t, detours, log)
  if (departs) return { callsign: whoDoes(s, 'departs')!.callsign.short, exchange: departs }
  for (const { callsign: { short: callsign } } of allWho(s, 'passes')) {
    const comes = detours.find((x) => x.callsign === callsign)
    const exchange = comes && flownCall(s, callsign, t - comes.t, log)
    if (exchange) return { callsign, exchange }
  }
  for (const { callsign: { short: callsign }, plan } of allWho(s, 'beside')) {
    const exchange = flownCall(s, callsign, t - plan.t, log)
    if (exchange) return { callsign, exchange }
  }
  return undefined
}
