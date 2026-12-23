/**
 * The other aircraft of the circuit. They fly touch-and-goes with the same model and the same steps as the
 * pilot, and never see them: the pilot gives way. So each one is only a function of the time, and the time
 * bar shows them right in the past too.
 */
import type { EventName, ExerciseStep, OrderData, Zone } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { NM_TO_M, turnTo } from '../sim/geo'
import { entryPlace, entryTime } from './arrival'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { choicesOf, stepAfter } from './route'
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
          const line = s.texts.steps[id]!.radio!.find((x) => x.who === 'pilot')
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
  /** The last thing they said. */
  call?: OtherCall
}

/** Where the others are at this second, and what they said last. */
export function othersAt(s: Scenario, t: number): OtherNow[] {
  return s.others.map((other) => {
    const film = filmOf(s)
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
    const call = film.calls.findLast((x) => x.t <= at)
    return { callsign: other.callsign.short, flight, call: call && said(s, other, call) }
  })
}

const said = (s: Scenario, other: Other, call: Film['calls'][number]): OtherCall => ({
  t: call.t - startOf(s, other), callsign: other.callsign.short, step: call.step, text: s.fill(call.text, { callsign: other.callsign.short }),
})

/** The last calls before this second, for a pilot who has not listened in real time. Two of them always give the runway. */
export function lastCalls(s: Scenario, t: number, count = 2): OtherCall[] {
  const calls = s.others.flatMap((other) => {
    const film = filmOf(s)
    const at = t + startOf(s, other)
    film.upTo(at)
    return film.calls.filter((x) => x.t <= at).slice(-count).map((x) => said(s, other, x))
  })
  return calls.toSorted((a, b) => a.t - b.t).slice(-count)
}

/** The first call made after this second, and at this one at the latest. */
export function nextCall(s: Scenario, afterT: number, t: number): OtherCall | undefined {
  return s.others
    .flatMap((other) => {
      const film = filmOf(s)
      const start = startOf(s, other)
      film.upTo(t + start)
      const call = film.calls.find((x) => x.t - start > afterT && x.t - start <= t)
      return call ? [said(s, other, call)] : []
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
  return othersAt(s, state.t).some(({ flight, call }) => {
    const last = call && s.exercise.steps.find((x) => x.id === call.step)!.calls![0]!.opens
    return flight.onGround || last === 'baseStarted' || last === 'finalRollOut'
  })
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
