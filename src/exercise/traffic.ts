/**
 * The other aircraft of the circuit. They fly touch-and-goes with the same model and the same steps as the
 * pilot, and never give way to them. So the place of each one is only a function of the time, and the time bar
 * shows them right in the past too. Only their words may depend on the pilot: who is ahead of them.
 */
import type { EventName, ExerciseStep, OrderData, PilotLine, Zone } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { NM_TO_M, turnTo } from '../sim/geo'
import { entryPlace, entryTime } from './arrival'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { choicesOf, stepAfter } from './route'
import { givesTurn, turnsBehind, withTurn, type Seen } from './turn'
import { callsignOf, sentence, startState, type Other, type Scenario } from './scenario'

/** What another pilot says. */
export interface OtherCall {
  /** Second of the exercise. Before it began, less than zero. */
  t: number
  callsign: string
  text: string
  /** The step it belongs to. */
  step: string
}

/** What these pilots always announce. */
const INTENT = 'touch'

/** The laps of an aircraft that never stops flying the circuit. */
interface Film {
  /** Once per second. */
  states: FlightState[]
  calls: { t: number; step: string; text: string }[]
  /** Flies up to this second. */
  upTo: (t: number) => void
}

const films = new WeakMap<Scenario, Film>()

function filmOf(s: Scenario): Film {
  const known = films.get(s)
  if (known) return known
  const { steps } = s.exercise
  const right = (index: number) => steps[index]!.options.find((o) => o.correct)!
  let index = steps.findIndex((_, i) => right(i).orders.some((x) => x.do === 'takeoff'))
  const parked: Scenario = { ...s, start: 'parking' }
  let flight: FlightState = { ...startState(parked), x: s.world.runway.x, y: s.world.runway.y, headingDeg: s.world.runway.deg }
  let orders: Orders = startOrders(parked)
  let pending: { at: EventName; orders: OrderData[] } | undefined
  let toSay: number | undefined
  const film: Film = { states: [flight], calls: [], upTo }
  const enter = (next: number) => {
    index = toSay = next
    orders = giveOrders(s, flight, orders, right(next).orders)
    pending = right(next).then
  }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) {
        flight = fly(flight, orders, s.world)
        if (pending && reached(s, flight, orders, pending.at)) {
          orders = giveOrders(s, flight, orders, pending.orders)
          pending = undefined
        }
        const next = stepAfter(s, index, INTENT)!
        if (reached(s, flight, orders, steps[next]!.decideAt)) enter(next)
        const opens = toSay === undefined ? undefined : steps[toSay]!.calls?.[0]?.opens
        if (opens && reached(s, flight, orders, opens)) {
          const { id } = steps[toSay!]!
          const line = lineOfStep(s, id)
          if (line) {
            const intent = choicesOf(line).some((x) => x.intent === INTENT) ? INTENT : null
            film.calls.push({ t: film.states.length - 1 + (i + 1) * STEP_S, step: id, text: sentence(line, intent) })
          }
          toSay = undefined
        }
      }
      film.states.push(flight)
    }
  }
  enter(index)
  toSay = undefined
  films.set(s, film)
  return film
}

const starts = new WeakMap<Other, WeakMap<Scenario, number>>()

/** Second of the film when the exercise begins, for this aircraft. */
function startOf(s: Scenario, other: Other): number {
  const known = starts.get(other)?.get(s)
  if (known !== undefined) return known
  const film = filmOf(s)
  const withRunway = () => film.calls.filter((x) => x.text.includes('{runway}'))
  const perLap = 3
  const index = perLap + (other.before.call % perLap)
  for (let t = 0; withRunway().length <= index; t += 60) film.upTo(t)
  const start = withRunway()[index]!.t - other.before.s
  starts.set(other, (starts.get(other) ?? new WeakMap<Scenario, number>()).set(s, start))
  return start
}

export interface OtherNow {
  callsign: string
  flight: FlightState
  /** The step of the last thing they said. */
  lastStep?: string
}

/** Where the others are at this second, and when they talked last. */
export function othersAt(s: Scenario, t: number): OtherNow[] {
  const film = filmOf(s)
  return s.others.map((other) => {
    const at = t + startOf(s, other)
    film.upTo(at)
    const before = film.states[Math.floor(at)]!
    const after = film.states[Math.floor(at) + 1]!
    const part = at - Math.floor(at)
    const between = (key: 'x' | 'y' | 'altitudeFt' | 'speedKt') => before[key] + (after[key] - before[key]) * part
    const flight = {
      ...before, x: between('x'), y: between('y'), altitudeFt: between('altitudeFt'), speedKt: between('speedKt'),
      headingDeg: before.headingDeg + turnTo(before.headingDeg, after.headingDeg) * part,
    }
    return { callsign: other.callsign.short, flight, lastStep: film.calls.findLast((x) => x.t <= at)?.step }
  })
}

const lineOfStep = (s: Scenario, step: string) => s.texts.steps[step]?.radio?.find((x) => x.who === 'pilot')

/** `pilot`: where the pilot of the exercise is while this one talks. */
function said(s: Scenario, other: Other, call: Film['calls'][number], pilot?: FlightState): OtherCall {
  const callsign = other.callsign.short
  const line = lineOfStep(s, call.step)
  let turn: string | undefined
  if (pilot && line && givesTurn(s, line)) {
    const all: Seen[] = [...othersAt(s, pilot.t), { callsign: s.callsign.short, flight: pilot }]
    turn = turnsBehind(s, line, all.find((x) => x.callsign === callsign)!.flight, all.filter((x) => x.callsign !== callsign))[0]
  }
  return { t: call.t - startOf(s, other), callsign, step: call.step, text: withTurn(s.fill(call.text, { callsign }), turn) }
}

/** The last calls before the exercise begins, for a pilot who does not listen in real time. Two of them always give the runway. */
export const HEARD = 2
export function callsBefore(s: Scenario): OtherCall[] {
  const calls = s.others.flatMap((other) => {
    const film = filmOf(s)
    const at = startOf(s, other)
    film.upTo(at)
    return film.calls.filter((x) => x.t <= at).slice(-HEARD).map((x) => said(s, other, x))
  })
  return calls.toSorted((a, b) => a.t - b.t).slice(-HEARD)
}

/** The first call made after this second, and by now at the latest. `pilot`: where the pilot of the exercise is now. */
export function nextCall(s: Scenario, afterT: number, pilot: FlightState): OtherCall | undefined {
  const { t } = pilot
  return s.others
    .flatMap((other) => {
      const film = filmOf(s)
      const start = startOf(s, other)
      film.upTo(t + start)
      const call = film.calls.find((x) => x.t - start > afterT && x.t - start <= t)
      return call ? [said(s, other, call, pilot)] : []
    })
    .toSorted((a, b) => a.t - b.t)[0]
}

/** Closer than that to the beginning of the downwind leg when the pilot gets there, another aircraft has the place. */
const ENTRY_CLEAR_M = 3.5 * NM_TO_M

/**
 * Is another aircraft about to use this place? The runway belongs to an aircraft from its call on the base
 * leg until it is airborne. The entry of the circuit is a matter of distance: where the other one is when
 * the pilot gets there, at the end of the wide turn. Out of that turn, nobody is in the way.
 */
export function busy(s: Scenario, zone: Zone, state: FlightState, orders: Orders): boolean {
  if (zone === 'entry') {
    const t = entryTime(orders)
    if (t === undefined || orders.lateral.mode !== 'orbit') return false
    const place = entryPlace(s, orders.lateral)
    return othersAt(s, t).some(({ flight }) => Math.hypot(flight.x - place.x, flight.y - place.y) < ENTRY_CLEAR_M)
  }
  return othersAt(s, state.t).some(({ flight, lastStep }) => {
    const last = lastStep && s.exercise.steps.find((x) => x.id === lastStep)!.calls![0]!.opens
    return flight.onGround || last === 'baseStarted' || last === 'finalRollOut'
  })
}

/** What the pilot adds now to this message about their place. Nothing: nobody is ahead, or the message does not give it. */
export const turnNow = (s: Scenario, line: PilotLine, flight: FlightState): string | undefined =>
  givesTurn(s, line) ? turnsBehind(s, line, flight, othersAt(s, flight.t))[0] : undefined

/** An aircraft lands or takes off while the pilot prepares their words: both answers are right around that moment. */
const TURN_BEFORE_S = 20
const TURN_AFTER_S = 10

/** Why the place given in this message is wrong, or the lack of it. Nothing: it is right. */
export function turnProblem(s: Scenario, line: PilotLine, flight: FlightState, claimed?: string): string | undefined {
  const { turn } = s.texts
  if (!turn || !givesTurn(s, line)) return undefined
  const right = turnNow(s, line, flight)
  const rights = [0, -TURN_BEFORE_S, TURN_AFTER_S].flatMap((inS): (string | undefined)[] => {
    const turns = turnsBehind(s, line, flight, othersAt(s, flight.t + inS), inS)
    return turns.length ? turns : [undefined]
  })
  if (rights.includes(claimed)) return undefined
  return right ? s.fill(claimed ? turn.wrongName : turn.missing, { turn: right }) : s.interpolate(turn.nobody)
}

/** What must be announced now at a fork, if another aircraft decides of it. */
export function forcedIntent(s: Scenario, { next }: ExerciseStep, state: FlightState, orders: Orders): string | undefined {
  const whenBusy = typeof next === 'object' ? next.whenBusy : undefined
  return whenBusy && busy(s, 'entry', state, orders) ? whenBusy : undefined
}

/** Does another aircraft keep the pilot from doing what they announce? */
export function mustWait(s: Scenario, step: ExerciseStep, state: FlightState, orders: Orders, intent?: string | null): boolean {
  if (step.waitsFor) return busy(s, step.waitsFor, state, orders)
  const forced = forcedIntent(s, step, state, orders)
  return forced !== undefined && intent !== forced
}

/** Everything the others may say, with one callsign, for the sounds: the callsign has its own sound. */
export function everyCall(s: Scenario): string[] {
  const { traffic, steps } = s.exercise
  if (!traffic) return []
  const film = filmOf(s)
  const laps = () => film.calls.filter((x) => x.step === film.calls.at(-1)?.step).length
  for (let t = 60; laps() < 2; t += 60) film.upTo(t)
  // All the calls of the first lap, and the ones after a touch.
  for (let t = film.states.length + 60; film.calls.length < steps.length; t += 60) film.upTo(t)
  const texts = [...new Set(film.calls.map((x) => x.text))]
  return texts.map((x) => s.fill(x, { callsign: callsignOf().short }))
}
