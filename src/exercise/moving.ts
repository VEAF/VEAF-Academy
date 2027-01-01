/**
 * The other aircraft that come and go: see `Movement`. Each one flies a whole exercise as a pilot without a mistake, in its own
 * scenario (`Participant.flies`): from the parking or from out of the zone, a few laps, then to the parking or out of the zone. Its way
 * is only a function of the time, and of the `Detour`s that the session keeps: it waits for who has the place, then goes on from there.
 */
import type { OrderData, PilotLine } from '../data/schema'
import { step as fly, STEP_S, type FlightState } from '../sim/flight'
import { lineAt } from './direction'
import { giveOrders } from './orders'
import type { PlanFor } from './participants'
import { announce, choicesOf, intentsOf, isEarly, scenarioAt, stepAt } from './route'
import { inCircuit, sentence, type Scenario } from './scenario'
import { chooseAction, currentLine, leaveRadio, messagePassed, startSession, tick, type Session } from './session'
import type { Film } from './traffic'
import { flyWing } from './wingmen'

/** A 360 on the way to the circuit begins at most that long after it was decided. */
const LOOKS_S = 3

/** A flight that does not break goes that far beyond the runway before it turns: further than who climbs out below it. In metres. */
const OVERFLIES_M = 5000

/** Where it looks before it goes on. */
export type Gate = 'taxi' | 'runway' | 'climbOut' | 'entry' | 'downwind' | 'base' | 'break'

/** The film of an aircraft that comes and goes. */
export interface MovingFilm extends Film {
  /** What it does at each second: from there, it can go on another way. */
  sessions: Session[]
  /** The places that it may have to wait for. `t`: second of the film when it goes on. */
  gates: { t: number; zone: Gate }[]
}

type Plan = PlanFor<'moves'>
/** What a pilot announces to let somebody pass. */
const DELAY = 'delay'
/** Two messages of the same aircraft begin at least that far from each other, in seconds. */
const BETWEEN_CALLS_S = 8
/** A wingman comes sooner after the one before. */
const AFTER_LEADER_S = 4

/** What it announces in this message: the first of its wishes that the message offers. */
function says(s: Scenario, { laps, then }: Plan, session: Session, line: PilotLine): string | null | undefined {
  if (session.intent === DELAY) return DELAY
  const touched = session.route.filter((i) => s.exercise.steps[i]!.id === 'touch-and-go').length
  const wishes = touched < laps ? ['stay', 'touch'] : then === 'leaves' ? ['leave'] : ['stay', 'stop']
  // The last touch before it leaves.
  return intentsOf(line).find((x) => x && [...wishes, 'downwind', 'parking'].includes(x)) ?? (isEarly(line) && null) ?? undefined
}

/** Where this step leads, if somebody may be there. */
export function gateOf(s: Scenario, { route, stepIndex }: Session): Gate | undefined {
  const { waitsFor, options, next } = stepAt(s, route, stepIndex)
  if (typeof next === 'object' && next.whenBusy?.zone === 'entry') return 'entry'
  if (waitsFor === 'runway' || waitsFor === 'climbOut' || waitsFor === 'break') return waitsFor
  const orders = options.find((x) => x.correct)!.orders
  const leg = orders.flatMap((x) => (x.do === 'leg' && (x.leg === 'downwind' || x.leg === 'base') ? [x.leg] : []))[0]
  return leg ?? (s.start === 'parking' && orders.some((x) => x.do === 'taxi' && x.to === 'holdingPoint') ? 'taxi' : undefined)
}

/** Only what it says now and where it is now matter: neither its way nor its words are kept. */
const light = (session: Session): Session => ({ ...session, trail: [], log: [] })

/** `holds`: it stays there, before the place that is taken. `climbs`: along the runway, straight on. `turns`: a 360 in the circuit, before it goes on with `session`. `overflies`: it does not break, and goes straight on for a while. `delays`: it flies a 360 on its way to the circuit, as a pilot does. */
export interface MovingFrom {
  session: Session
  /** Second of the exercise when it was there. */
  sinceT: number
  does?: 'holds' | 'delays' | 'turns' | 'climbs' | 'overflies'
}

export function movingFilm(s: Scenario, plan: Plan, { session: from, does }: Pick<MovingFrom, 'session' | 'does'> = { session: startSession(s) }): MovingFilm {
  if (does === 'turns') return steadyFilm(s, from, [{ do: 'speed', phase: 'approach' }, { do: 'fullTurn', towards: 'outside' }])
  if (does === 'climbs') return steadyFilm(s, from, [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }])
  let session = light(does === 'delays' ? { ...from, ...announce(from, DELAY, DELAY) } : from)
  const film: MovingFilm = { states: [session.flight], orders: [session.orders], sessions: [session], calls: [], turns: [], gates: [], upTo }
  const t0 = session.flight.t
  /** The messages already read. */
  let heard = 0
  const now = () => session.flight.t - t0
  /** Everything that takes no time. */
  function decide() {
    for (;;) {
      if (session.phase === 'decision') {
        const step = stepAt(s, session.route, session.stepIndex)
        const zone = gateOf(s, session)
        if (zone && does === 'holds') return
        // The one where it has just begun to wait is over.
        const known = zone === 'entry' && does === 'delays' && !film.gates.length && now() <= LOOKS_S
        if (zone && !known) film.gates.push({ t: now(), zone })
        if (zone === 'downwind' || zone === 'base') film.turns.push({ t: now(), leg: zone, from: 0 })
        session = chooseAction(s, session, step.options.find((x) => x.correct)!.id)
      } else if (session.phase === 'radio') {
        const line = currentLine(s, session)!
        const { id } = stepAt(s, session.route, session.stepIndex)
        const intent = says(s, plan, session, line)
        if (!line.flight) {
          const here = lineAt(s, line, session.flight)
          const said = intent ?? choicesOf(here)[0]?.intent
          film.calls.push({ t: Math.max(now(), (film.calls.at(-1)?.t ?? -Infinity) + BETWEEN_CALLS_S), step: id, line, text: s.fill(sentence(here, said), { callsign: s.callsign.short }) })
        }
        session = messagePassed(s, session, intent)
      } else if (session.phase === 'radioDone') session = leaveRadio(s, session)
      else return
    }
  }
  /** What its wingmen say on the frequency of the airfield. */
  function hears() {
    for (const { who, text, flight } of session.log.slice(heard)) if (who === 'other' && !flight) film.calls.push({ t: Math.max(now(), (film.calls.at(-1)?.t ?? -Infinity) + AFTER_LEADER_S), step: '', text })
    heard = session.log.length
  }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) {
        const before = does === 'overflies' && inCircuit(s, session.flight).along < s.runwayLengthM + OVERFLIES_M
        if (!before) decide()
        if (before || session.phase === 'finished') session = flyOn(s, session)
        else session = tick(s, session)
        hears()
      }
      session = light(session)
      heard = 0
      film.states.push(session.flight)
      film.orders.push(session.orders)
      film.sessions.push(session)
    }
  }
  return film
}

/** Its exercise is over: it goes on, and its wingmen with it. */
function flyOn(s: Scenario, session: Session): Session {
  const flight = fly(session.flight, session.orders, s.world)
  return { ...session, flight, wing: flyWing(scenarioAt(s, session.route), session.wing, { flight, orders: session.orders }).wing }
}

/** It had to go around: it climbs, then flies the circuit again. */
export function aroundAgain(s: Scenario, session: Session): Session {
  const crosswind = s.exercise.steps.findIndex((x) => x.options.some((o) => o.correct && o.orders.some((y) => y.do === 'leg' && y.leg === 'crosswind')))
  return { ...session, route: [...session.route, crosswind], stepIndex: session.route.length, phase: 'flying', next: 'decision', lineIndex: 0, pending: undefined, intent: undefined, kept: undefined }
}

/** The same orders to the end. A 360 on the outside of the circuit is slower, so shorter: it must not end too close to who comes behind. */
function steadyFilm(s: Scenario, session: Session, given: OrderData[]): MovingFilm {
  let flight: FlightState = { ...session.flight, turning: undefined }
  const orders = giveOrders(s, flight, session.orders, given)
  // After a 360, it goes on with those of before. After a climb, with these ones.
  const kept = orders.lateral.mode === 'fullTurn' ? session : { ...session, orders }
  const film: MovingFilm = { states: [flight], orders: [kept.orders], sessions: [{ ...kept, flight }], calls: [], turns: [], gates: [], upTo }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) flight = fly(flight, orders, s.world)
      film.states.push(flight)
      film.orders.push(kept.orders)
      film.sessions.push({ ...kept, flight })
    }
  }
  return film
}
