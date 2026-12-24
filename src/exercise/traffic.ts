/**
 * The other aircraft of the circuit. They fly touch-and-goes with the same model and the same steps as the
 * pilot, and never give way to them. So the place of each one is only a function of the time, and of the few
 * `Detour`s that the session keeps: the time bar shows them right in the past too. Their words may depend on
 * the pilot: who is ahead of them.
 */
import type { EventName, ExerciseStep, OrderData, PilotLine, Zone } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, NM_TO_M, turnTo } from '../sim/geo'
import { entryPlace, entryTime, fromField } from './arrival'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { choicesOf, stepAfter } from './route'
import { givesTurn, turnsBehind, withTurn, type Seen } from './turn'
import { callsignOf, phaseOf, sentence, startState, type Other, type Scenario } from './scenario'

/** What another pilot says. */
export interface OtherCall {
  /** Second of the exercise. Before it began, less than zero. */
  t: number
  callsign: string
  text: string
  /** The step it belongs to. */
  step: string
  /** The place it gives, behind another aircraft. */
  turn?: string
  /** Rank of this call among all those of this aircraft. */
  nth: number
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

/**
 * Another aircraft leaves its laps, or somebody new comes, because of what happens in the exercise: see `slips.ts`.
 * `straightIn`: on a long final. `taxi`: from the parking to the holding point. `goAround`: away from the circuit,
 * and out of the zone. `depart`: takes off, then the same.
 */
export interface Detour {
  callsign: string
  /** Second of the exercise when it begins. */
  t: number
  path: 'straightIn' | 'taxi' | 'goAround' | 'depart'
}

/** Where somebody new on the final appears, from the threshold. */
const STRAIGHT_IN_M = 3.5 * NM_TO_M

const rightOf = (s: Scenario, does: (order: OrderData) => boolean) =>
  s.exercise.steps.flatMap((x) => x.options.filter((o) => o.correct)).find((o) => o.orders.some(does))!

/** Out of the way of everybody: the circuit is on the other side. */
const AWAY: OrderData[] = [{ do: 'turn', towards: 'outside', byDeg: 90 }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }]

/** What the aircraft does there: each group of orders waits for its event, one after the other. */
function planOf(s: Scenario, path: Detour['path']): { at: EventName; orders: OrderData[] }[] {
  switch (path) {
    case 'straightIn': {
      const { orders, then } = rightOf(s, (x) => x.do === 'leg' && x.leg === 'final')
      return [{ at: 'now', orders }, ...(then ? [then] : [])]
    }
    case 'taxi':
      return [{ at: 'now', orders: [{ do: 'taxi', to: 'holdingPoint' }] }]
    case 'goAround':
      return [{ at: 'now', orders: AWAY }]
    case 'depart':
      return [
        { at: 'now', orders: [{ do: 'lineUp' }] },
        { at: 'linedUp', orders: [{ do: 'takeoff' }] },
        { at: 'airborne', orders: [{ do: 'configure', phase: 'climb' }] },
        { at: 'crosswindTurn', orders: AWAY },
      ]
  }
}

function detourStart(s: Scenario, detour: Detour, detours: readonly Detour[]): FlightState {
  const parked = startState({ ...s, start: 'parking' })
  if (detour.path === 'taxi') return parked
  if (detour.path === 'straightIn') {
    const { speedKt, flapsDeg, gearDown } = phaseOf(s, 'final')
    const place = fromAxis(s.world.runway, -STRAIGHT_IN_M, 0)
    return { ...parked, ...place, headingDeg: s.world.runway.deg, altitudeFt: s.patternAltitudeFt, speedKt, flapsDeg, gearDown, onGround: false }
  }
  // From where the aircraft was.
  const before = detours.filter((x) => x !== detour)
  return othersAt(s, detour.t, before).find((x) => x.callsign === detour.callsign)!.flight
}

const detourFilms = new WeakMap<Scenario, WeakMap<Detour, { states: FlightState[]; upTo: (t: number) => void }>>()

/** The states of the aircraft since the beginning of this detour, once per second. */
function detourFilm(s: Scenario, detour: Detour, detours: readonly Detour[]) {
  const ofScenario = detourFilms.get(s) ?? new WeakMap()
  detourFilms.set(s, ofScenario)
  const known = ofScenario.get(detour)
  if (known) return known
  let flight = detourStart(s, detour, detours)
  let orders = startOrders({ ...s, start: 'parking' })
  const plan = planOf(s, detour.path)
  const states = [flight]
  const upTo = (t: number) => {
    while (states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) {
        if (plan[0] && reached(s, flight, orders, plan[0].at)) orders = giveOrders(s, flight, orders, plan.shift()!.orders)
        flight = fly(flight, orders, s.world)
      }
      states.push(flight)
    }
  }
  const film = { states, upTo }
  ofScenario.set(detour, film)
  return film
}

export interface OtherNow {
  callsign: string
  flight: FlightState
  /** The step of the last thing they said. */
  lastStep?: string
  /** Not in its laps: nobody follows it, and it has no place in the circuit. */
  detour?: Detour['path']
}

/** Between two states, one second apart. */
function between(states: FlightState[], at: number): FlightState {
  const before = states[Math.floor(at)]!
  const after = states[Math.floor(at) + 1]!
  const part = at - Math.floor(at)
  const mix = (key: 'x' | 'y' | 'altitudeFt' | 'speedKt') => before[key] + (after[key] - before[key]) * part
  return {
    ...before, x: mix('x'), y: mix('y'), altitudeFt: mix('altitudeFt'), speedKt: mix('speedKt'),
    headingDeg: before.headingDeg + turnTo(before.headingDeg, after.headingDeg) * part,
  }
}

/** Is this aircraft too far to matter any more? */
const gone = (s: Scenario, { path }: Detour, flight: FlightState) =>
  (path === 'goAround' || path === 'depart') && fromField(s, flight).m > (s.exercise.arrival?.value.farNm ?? 13) * NM_TO_M

/** The present detour of this aircraft. */
const detourAt = (callsign: string, t: number, detours: readonly Detour[]) => detours.findLast((x) => x.callsign === callsign && x.t <= t)

/** Where the others are at this second, and when they talked last. */
export function othersAt(s: Scenario, t: number, detours: readonly Detour[] = []): OtherNow[] {
  const lapping = s.others.filter((x) => !detourAt(x.callsign.short, t, detours)).map((other): OtherNow => {
    const film = filmOf(s)
    const at = t + startOf(s, other)
    film.upTo(at)
    return { callsign: other.callsign.short, flight: between(film.states, at), lastStep: film.calls.findLast((x) => x.t <= at)?.step }
  })
  const elsewhere = [...new Set(detours.map((x) => x.callsign))].flatMap((callsign): OtherNow[] => {
    const detour = detourAt(callsign, t, detours)
    if (!detour) return []
    const film = detourFilm(s, detour, detours)
    film.upTo(t - detour.t)
    const flight = between(film.states, t - detour.t)
    return gone(s, detour, flight) ? [] : [{ callsign, flight, detour: detour.path }]
  })
  return [...lapping, ...elsewhere]
}

/** Only those who fly the circuit. */
const lappingAt = (s: Scenario, t: number, detours?: readonly Detour[]) => othersAt(s, t, detours).filter((x) => !x.detour)

const lineOfStep = (s: Scenario, step: string) => s.texts.steps[step]?.radio?.find((x) => x.who === 'pilot')

/** `pilot`: where the pilot of the exercise is while this one talks. */
function said(s: Scenario, other: Other, call: Film['calls'][number], pilot?: FlightState, detours?: readonly Detour[]): OtherCall {
  const callsign = other.callsign.short
  const line = lineOfStep(s, call.step)
  let turn: string | undefined
  if (pilot && line && givesTurn(s, line)) {
    const all: Seen[] = [...lappingAt(s, pilot.t, detours), { callsign: s.callsign.short, flight: pilot }]
    turn = turnsBehind(s, line, all.find((x) => x.callsign === callsign)!.flight, all.filter((x) => x.callsign !== callsign))[0]
  }
  return { t: call.t - startOf(s, other), callsign, step: call.step, turn, nth: filmOf(s).calls.indexOf(call), text: withTurn(s.fill(call.text, { callsign }), turn) }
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
export function nextCall(s: Scenario, afterT: number, pilot: FlightState, detours: readonly Detour[] = []): OtherCall | undefined {
  const { t } = pilot
  return s.others
    .filter((x) => !detourAt(x.callsign.short, t, detours))
    .flatMap((other) => {
      const film = filmOf(s)
      const start = startOf(s, other)
      film.upTo(t + start)
      const call = film.calls.find((x) => x.t - start > afterT && x.t - start <= t)
      return call ? [said(s, other, call, pilot, detours)] : []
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
export function busy(s: Scenario, zone: Zone, state: FlightState, orders: Orders, detours?: readonly Detour[]): boolean {
  if (zone === 'entry') {
    const t = entryTime(orders)
    if (t === undefined || orders.lateral.mode !== 'orbit') return false
    const place = entryPlace(s, orders.lateral)
    return lappingAt(s, t, detours).some(({ flight }) => Math.hypot(flight.x - place.x, flight.y - place.y) < ENTRY_CLEAR_M)
  }
  return lappingAt(s, state.t, detours).some(({ flight, lastStep }) => {
    const last = lastStep && s.exercise.steps.find((x) => x.id === lastStep)!.calls![0]!.opens
    return flight.onGround || last === 'baseStarted' || last === 'finalRollOut'
  })
}

/** What the pilot adds now to this message about their place. Nothing: nobody is ahead, or the message does not give it. */
export const turnNow = (s: Scenario, line: PilotLine, flight: FlightState, detours?: readonly Detour[]): string | undefined =>
  givesTurn(s, line) ? turnsBehind(s, line, flight, lappingAt(s, flight.t, detours))[0] : undefined

/** An aircraft lands or takes off while the pilot prepares their words: both answers are right around that moment. */
const TURN_BEFORE_S = 20
const TURN_AFTER_S = 10

/** Why the place given in this message is wrong, or the lack of it. Nothing: it is right. */
export function turnProblem(s: Scenario, line: PilotLine, flight: FlightState, claimed?: string, detours?: readonly Detour[]): string | undefined {
  const { turn } = s.texts
  if (!turn || !givesTurn(s, line)) return undefined
  const right = turnNow(s, line, flight, detours)
  const rights = [0, -TURN_BEFORE_S, TURN_AFTER_S].flatMap((inS): (string | undefined)[] => {
    const turns = turnsBehind(s, line, flight, lappingAt(s, flight.t + inS, detours), inS)
    return turns.length ? turns : [undefined]
  })
  if (rights.includes(claimed)) return undefined
  return right ? s.fill(claimed ? turn.wrongName : turn.missing, { turn: right }) : s.interpolate(turn.nobody)
}

/** What must be announced now at a fork, if another aircraft decides of it. */
export function forcedIntent(s: Scenario, { next }: ExerciseStep, state: FlightState, orders: Orders, detours?: readonly Detour[]): string | undefined {
  const whenBusy = typeof next === 'object' ? next.whenBusy : undefined
  return whenBusy && busy(s, 'entry', state, orders, detours) ? whenBusy : undefined
}

/** Does another aircraft keep the pilot from doing what they announce? */
export function mustWait(s: Scenario, step: ExerciseStep, state: FlightState, orders: Orders, intent?: string | null, detours?: readonly Detour[]): boolean {
  if (step.waitsFor) return busy(s, step.waitsFor, state, orders, detours)
  const forced = forcedIntent(s, step, state, orders, detours)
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
