/**
 * Another aircraft that flies a whole exercise, as a pilot without a mistake: it comes from out of the zone to the parking, or goes from
 * the parking out of the zone. It has its own scenario (`Participant.flies`), so its own runway: the one where the others land, or the
 * one beside. Its place and its words are only a function of the time: it lives its own life, and never waits for the pilot.
 */
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import type { OrderData } from '../data/schema'
import type { Exchange } from './corrections'
import { giveOrders, taxiPath } from './orders'
import { allWho, whoIs } from './participants'
import { flyOn } from './reference'
import { stepAt } from './route'
import type { Scenario } from './scenario'
import { startSession, type Session } from './session'
import type { Detour, Film } from './traffic'

/** Its place on the parking, further than the last wingman of the pilot. */
export const STAND = 6
/** In a line of aircraft, the pilot is soon behind it on the taxiway: it leaves that way sooner. */
const STAND_IN_LINE = 16
export const standOf = (s: Scenario): number => (s.queued && s.start === 'arrival' ? STAND_IN_LINE : STAND)
/** The one of who has landed on the runway beside, or before the one that lands first. */
const STAND_BESIDE = 7

export interface Flown {
  film: Film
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
  const legs: Pick<Flown, 'downwindS' | 'baseS'> = {}
  const see = (now: Session) => {
    const { t } = now.flight
    if (gives(s, now, (x) => x.do === 'leg' && x.leg === 'downwind')) legs.downwindS ??= t
    if (gives(s, now, (x) => x.do === 'leg' && x.leg === 'base')) legs.baseS ??= t
    if (Math.round(t / STEP_S) !== Math.round(states.length / STEP_S)) return
    states.push(now.flight)
    given.push(now.orders)
  }
  // It has its own place on the parking: the one of the pilot stays free.
  const end = flyOn(s, start, see, s.start === 'parking' ? 'point' : undefined, (now) => now.phase === 'decision' && gives(s, now, toParking) && s.start === 'arrival')
  let { flight, orders } = end
  if (end.phase !== 'finished') orders = { ...giveOrders(s, flight, orders, [{ do: 'taxi', to: 'parking' }]), lateral: taxiPath(s, flight, 'parking', plan.does === 'lands' ? STAND : STAND_BESIDE) }
  const film: Film = { states, orders: given, calls: [], turns: [], upTo }
  function upTo(t: number) {
    while (states.length <= t + 1) {
      while (Math.round(flight.t / STEP_S) < Math.round(states.length / STEP_S)) flight = fly(flight, orders, s.world)
      states.push(flight)
      given.push(orders)
    }
  }
  const says: { t: number; exchange: Exchange[number][] }[] = []
  for (const { who, text, t } of end.log) {
    const message = { who: who === 'tower' ? 'tower' as const : 'other' as const, text: text.replaceAll(s.callsign.short, callsign) }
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

/** All that they may say in this flight, for the sounds. Their first exchange is always over: they begin before the pilot. */
export const everyFlownCall = (s: Scenario): Exchange =>
  s.others.filter((x) => x.plan.does === 'beside' || x.plan.does === 'leads' || (x.plan.does === 'lands' && x.plan.from)).flatMap((x) => flownBy(s, x.callsign.short).says.filter(({ t }) => t > 0).flatMap(({ exchange }) => exchange))
