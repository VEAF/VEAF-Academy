/**
 * Another aircraft that flies a whole exercise, as a pilot without a mistake: it comes from out of the zone to the parking, or goes from
 * the parking out of the zone. It has its own scenario (`Participant.flies`), so its own runway: the one where the others land, or the
 * one beside. Its place and its words are only a function of the time: it lives its own life, and never waits for the pilot.
 */
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import type { Later, OrderData } from '../data/schema'
import type { Exchange } from './corrections'
import { giveOrders, taxiPath } from './orders'
import { allWho, whoIs } from './participants'
import { flyOn } from './reference'
import { stepAt, type Route } from './route'
import { callsignOf, type Scenario } from './scenario'
import { startSession, type Session } from './session'
import { isOffRunway, type Detour, type Film } from './traffic'
import { flyWing, type Wingman } from './wingmen'

/** Its place on the parking, further than the last wingman of the pilot. */
export const STAND = 6
/** In a line of aircraft, the pilot is soon behind it on the taxiway: it leaves that way sooner. */
const STAND_IN_LINE = 16
export const standOf = (s: Scenario): number => (s.queued && s.start === 'arrival' ? STAND_IN_LINE : STAND)
/** The one of who has landed on the runway beside, or before the one that lands first. */
const STAND_BESIDE = 7

export interface Flown {
  film: Film & { /** Its wingmen, at each second. */ wing: (readonly Wingman[])[] }
  /** What it says and hears, one exchange after the other. `t`: second of its flight. */
  says: readonly { t: number; exchange: Exchange }[]
  /** Seconds of its flight when it gets to these legs. Nothing: it does not land. */
  downwindS?: number
  baseS?: number
}

const known = new WeakMap<Scenario, Flown>()

const gives = (s: Scenario, session: Session, is: (order: OrderData) => boolean) => stepAt(s, session.route, session.stepIndex).options.some((x) => x.correct && x.orders.some(is))
const toParking = (x: OrderData) => x.do === 'taxi' && x.to === 'parking'

/** `s`: the pilot's own flight. */
export function flownBy(mine: Scenario, callsign: string): Flown {
  const { flies, plan } = whoIs(mine, callsign)!
  const s = flies!
  const before = known.get(s)
  if (before) return before
  const start = startSession(s)
  const states: FlightState[] = [start.flight]
  const given: Orders[] = [start.orders]
  const wing = [start.wing]
  const legs: Pick<Flown, 'downwindS' | 'baseS'> = {}
  const see = (now: Session) => {
    const { t } = now.flight
    if (gives(s, now, (x) => x.do === 'leg' && x.leg === 'downwind')) legs.downwindS ??= t
    if (gives(s, now, (x) => x.do === 'leg' && x.leg === 'base')) legs.baseS ??= t
    if (Math.round(t / STEP_S) !== Math.round(states.length / STEP_S)) return
    states.push(now.flight)
    given.push(now.orders)
    wing.push(now.wing)
  }
  // It has its own place on the parking: the one of the pilot stays free.
  const end = flyOn(s, start, see, s.start === 'parking' ? 'point' : undefined, (now) => now.phase === 'decision' && gives(s, now, toParking) && s.start === 'arrival' && plan.does !== 'passes')
  let { flight, orders, wing: crew } = end
  // Out of the zone, a whole flight goes on.
  if (end.phase !== 'finished') orders = { ...giveOrders(s, flight, orders, [{ do: 'taxi', to: 'parking' }]), lateral: taxiPath(s, flight, 'parking', plan.does === 'lands' ? STAND : STAND_BESIDE) }
  const film: Flown['film'] = { states, orders: given, calls: [], turns: [], wing, upTo }
  function upTo(t: number) {
    while (states.length <= t + 1) {
      while (Math.round(flight.t / STEP_S) < Math.round(states.length / STEP_S)) {
        flight = fly(flight, orders, s.world)
        crew = flyWing(s, crew, { flight, orders }).wing
      }
      states.push(flight)
      given.push(orders)
      wing.push(crew)
    }
  }
  const says: { t: number; exchange: Exchange[number][] }[] = []
  // Only the names that a pilot may choose are in the words of its flight. Who has another one would say the first of the list.
  const named = callsignOf({ name: s.callsign.short }).short
  for (const { who, text, t, flight: among } of end.log) {
    // Nobody else hears what a flight says to itself.
    if (among) continue
    const message = { who: who === 'tower' ? 'tower' as const : 'other' as const, text: text.replaceAll(named, callsign) }
    // In a flight without a mistake, the messages of one exchange take no time.
    if (says.at(-1)?.t === t) says.at(-1)!.exchange.push(message)
    else says.push({ t, exchange: [message] })
  }
  const flown: Flown = { film, says, ...legs }
  known.set(s, flown)
  return flown
}

/** A call that could not be made is dropped after that long: the aircraft is somewhere else. */
const STALE_S = 30
type Log = readonly { text: string }[]
/** What it says at this second of its flight, if it has not said it. */
export const flownCall = (mine: Scenario, callsign: string, t: number, log: Log): Exchange | undefined =>
  flownBy(mine, callsign).says.find((x) => x.t <= t && t < x.t + STALE_S && !log.some((said) => said.text === x.exchange[0]!.text))?.exchange

/** Who flies on the runway beside is on its way from the first second. */
export const besideStarts = (s: Scenario): readonly Detour[] => allWho(s, 'beside').map(({ callsign, plan: { t } }) => ({ callsign: callsign.short, t, path: 'flown' }))

/** With a tower, who is there before the pilot uses the runway: on its way from the first second, or a little later. */
export const passingStarts = (s: Scenario): readonly Detour[] => allWho(s, 'passes').filter((x) => !x.plan.after).map(({ callsign, plan: { t } }) => ({ callsign: callsign.short, t, path: 'flown' }))

/** Do these orders, or those that follow, lead out of the runway? */
const vacates = ({ orders, then }: Pick<Later, 'orders' | 'then'>): boolean => orders.some((x) => x.do === 'vacate') || (then !== undefined && vacates(then))

/** The pilot does not need the runway any more: on their way out of the zone, or out of the runway after their landing. */
export function leavesRunway(s: Scenario, { flight, wing, route }: { flight: FlightState; wing: readonly Wingman[]; route: Route }): boolean {
  if (!flight.onGround) return s.exercise.steps[route.at(-1)!]!.endsPast !== undefined
  const landed = route.some((i) => s.exercise.steps[i]!.options.some((x) => x.correct && vacates(x)))
  return landed && [flight, ...wing.map((x) => x.flight)].every((x) => x.onGround && isOffRunway(s, x))
}

/** Those who come after the pilot begin to move. Nobody, when it is not time, or when they have. */
export function passingAfter(s: Scenario, now: Parameters<typeof leavesRunway>[1] & { detours: readonly Detour[] }): readonly Detour[] {
  const all = allWho(s, 'passes').filter((x) => x.plan.after)
  if (!all.length || now.detours.some((x) => x.callsign === all[0]!.callsign.short) || !leavesRunway(s, now)) return []
  return all.map(({ callsign, plan: { t } }) => ({ callsign: callsign.short, t: now.flight.t + t, path: 'flown' }))
}

/** All that they may say in this flight, for the sounds. The first exchange is always over, except for those who come and go: the others begin before the pilot. */
export const everyFlownCall = (s: Scenario): Exchange =>
  s.others.filter((x) => x.plan.does === 'beside' || x.plan.does === 'passes' || x.plan.does === 'leads' || (x.plan.does === 'lands' && x.plan.from)).flatMap((x) => flownBy(s, x.callsign.short).says.filter(({ t }) => t > 0 || x.plan.does === 'passes').flatMap(({ exchange }) => exchange))
