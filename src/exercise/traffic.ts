/**
 * The other aircraft of the circuit. They fly touch-and-goes with the same model and the same steps as the
 * pilot. The place of each one is only a function of the time, and of the few `Detour`s that the session keeps,
 * for instance a 360 behind the pilot: the time bar shows them right in the past too. Their words may depend
 * on the pilot: who is ahead of them. When they give way is in `spacing.ts`.
 */
import type { EventName, ExerciseStep, Later, OrderData, PilotLine } from '../data/schema'
import { isTurning, step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, KT_TO_MS, NM_TO_M, turnTo } from '../sim/geo'
import { entryTime, fromField, usualExit } from './arrival'
import { reached } from './events'
import { flownBy, standOf } from './flown'
import { helicopterAt, helicopterCalls } from './helicopter'
import type { Session } from './session'
import { aroundAgain, gateOf, movingFilm, type MovingFilm, type MovingFrom } from './moving'
import { giveOrders, isComingBack, startOrders, taxiPath } from './orders'
import { allWho, whoDoes, whoIs, type Participant, type PlanFor } from './participants'
import { choicesOf, scenarioAt, stepAfter } from './route'
import { givesTurn, toGo, turnsBehind, withTurn, type Seen } from './turn'
import type { Wingman } from './wingmen'
import { callsignOf, HOLDING_ALONG_M, HOLDING_POINT_M, inCircuit, isBreaking, phaseOf, sentence, STAND_M, startState, theirsOf, type Scenario } from './scenario'

/** What another pilot says. */
export interface OtherCall {
  /** Second of the exercise. Before it began, less than zero. */
  t: number
  callsign: string
  text: string
  /** The step it belongs to. Empty for a helicopter, which flies none. */
  step: string
  /** The place it gives, behind another aircraft. */
  turn?: string
  /** Rank of this call among all those of this aircraft. */
  nth: number
}

/** What these pilots always announce. */
const INTENT = 'touch'

/** An aircraft looks at who is on these legs before it turns to them. */
export type SharedLeg = 'downwind' | 'base'

/** The laps of an aircraft that never stops flying the circuit. */
export interface Film {
  /** Once per second. */
  states: FlightState[]
  /** The orders it had then. */
  orders: Orders[]
  calls: { t: number; step: string; text: string; line?: PilotLine }[]
  /** The step it was in then, for who flies them. */
  steps?: number[]
  /** The turns to a leg where only one aircraft may be. `from`: the step before. */
  turns: { t: number; leg: SharedLeg; from: number }[]
  /** Flies up to this second. */
  upTo: (t: number) => void
}

const films = new WeakMap<Scenario, Film>()

const isTakeoff = (x: OrderData) => x.do === 'takeoff'
const takeoffStep = (s: Scenario) => s.exercise.steps.findIndex((x) => x.options.some((o) => o.correct && o.orders.some(isTakeoff)))

/** What an aircraft announces in this step. */
type Intents = (step: ExerciseStep) => string
const always: Intents = () => INTENT
/** One touch, then out of the zone. */
const thenLeaves: Intents = (step) => (step.options.some((o) => o.orders.some((x) => x.do === 'touchAndGo')) ? 'leave' : INTENT)

/** Flies the steps of the exercise from this one on. */
function flySteps(s: Scenario, from: { index: number; flight: FlightState; orders: Orders; pending?: Later }, intents: Intents): Film {
  const { steps } = s.exercise
  const right = (index: number) => steps[index]!.options.find((o) => o.correct)!
  let { index, flight, orders, pending } = from
  let toSay: number | undefined
  const film: Film = { states: [flight], orders: [orders], calls: [], steps: [index], turns: [], upTo }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) {
        flight = fly(flight, orders, s.world)
        if (pending && reached(s, flight, orders, pending.at)) {
          orders = giveOrders(s, flight, orders, pending.orders)
          pending = pending.then
        }
        const next = stepAfter(s, index, intents(steps[index]!))
        if (next !== undefined && reached(s, flight, orders, steps[next]!.decideAt)) {
          const leg = right(next).orders.flatMap((x) => (x.do === 'leg' && (x.leg === 'downwind' || x.leg === 'base') ? [x.leg] : []))[0]
          if (leg) film.turns.push({ t: film.states.length - 1 + (i + 1) * STEP_S, leg, from: index })
          index = toSay = next
          orders = giveOrders(s, flight, orders, right(next).orders)
          pending = right(next).then
        }
        const opens = toSay === undefined ? undefined : steps[toSay]!.calls?.[0]?.opens
        if (opens && reached(s, flight, orders, opens)) {
          const step = steps[toSay!]!
          const { id } = step
          const intent = intents(step)
          const line = lineOfStep(s, id)
          // Out of the circuit, nobody waits for its calls. A 360 has its own: see `giveWay`.
          if (line && !line.direction && !line.optional) {
            const text = sentence(line, choicesOf(line).some((x) => x.intent === intent) ? intent : null)
            // By the reporting points: the one it flies to.
            film.calls.push({ t: film.states.length - 1 + (i + 1) * STEP_S, step: id, text: text.replaceAll('{point}', () => usualExit(s)?.said ?? '{point}') })
          }
          toSay = undefined
        }
      }
      film.states.push(flight)
      film.orders.push(orders)
      film.steps!.push(index)
    }
  }
  return film
}

/** From the beginning of the runway. */
function takeoffFilm(s: Scenario, intents: Intents): Film {
  const parked: Scenario = { ...s, start: 'parking' }
  const { runway } = s.world
  const flight: FlightState = { ...startState(parked), x: runway.x, y: runway.y, headingDeg: runway.deg }
  const index = takeoffStep(s)
  const { orders } = s.exercise.steps[index]!.options.find((o) => o.correct)!
  return flySteps(s, { index, flight, orders: giveOrders(s, flight, startOrders(parked), orders) }, intents)
}

function filmOf(mine: Scenario): Film {
  const s = theirsOf(mine)
  const film = films.get(s) ?? takeoffFilm(s, always)
  films.set(s, film)
  return film
}

type Lapping = Participant<PlanFor<'laps'>>
const starts = new WeakMap<Lapping['plan'], WeakMap<Scenario, number>>()

/** Second of the film when the exercise begins, for this aircraft. */
function startOf(mine: Scenario, { plan }: Lapping): number {
  const s = theirsOf(mine)
  const known = starts.get(plan)?.get(s)
  if (known !== undefined) return known
  const film = filmOf(s)
  const withRunway = () => film.calls.filter((x) => x.text.includes('{runway}'))
  const perLap = 3
  const index = perLap + (plan.before.call % perLap)
  for (let t = 0; withRunway().length <= index; t += 60) film.upTo(t)
  const start = withRunway()[index]!.t - plan.before.s
  starts.set(plan, (starts.get(plan) ?? new WeakMap<Scenario, number>()).set(s, start))
  return start
}

/**
 * What an aircraft does out of its laps. It may begin with the exercise, or before it. Another aircraft leaves its laps, or somebody new comes, because of what happens in the exercise: see `slips.ts`.
 * `parked`: on the parking. `circuit`: takes off, and flies up to the downwind leg, then straight on.
 * `straightIn`: on a long final. `base`: from the downwind leg, to the
 * runway, out of it and to the parking. `taxi`: from the parking to the holding point. `goAround`: climbs along the runway, straight on. `delay`: a 360 on the outside of the circuit, before a leg where somebody else is.
 * `lap`: from there, flies the circuit again. `lineUp`: from the holding point, and waits on the runway. `depart`: takes off from
 * there, and leaves the zone.
 * The visitor who comes from far away: `inbound`, on the line of the runway. `hold`: a 360 there, while somebody lands. `straightIn`, then
 * `final`: once it has called it, up to one touch, then out of the zone. See `visitor.ts`.
 * `leave`: takes off from the runway, and goes out of the zone by its point. See `departing.ts`.
 * `flown`: a whole exercise, as a pilot. See `flown.ts`. `moves`: the rest of its own one, for who comes and goes. See `moving.ts`.
 */
export interface Detour {
  callsign: string
  /** Second of the exercise when it begins. */
  t: number
  path: 'parked' | 'circuit' | 'straightIn' | 'base' | 'taxi' | 'goAround' | 'delay' | 'lap' | 'lineUp' | 'depart' | 'inbound' | 'hold' | 'final' | 'flown' | 'leave' | 'moves'
  /** For `inbound`: the second when it is where it looks at the final. */
  arrivesT?: number
  /** For a 360, and for the lap after it: the turn that the aircraft was about to make. */
  before?: { leg: SharedLeg; from: number }
  /** For who comes and goes: what it was doing, and since when, in seconds of the exercise. */
  moving?: MovingFrom
}

/** Where somebody new on the final appears, from the threshold. */
const STRAIGHT_IN_M = 4.5 * NM_TO_M
/** Who comes from far away looks at who is on the final from there, and calls it at the latest here. */
const LOOKS_M = 6 * NM_TO_M
export const CALLS_FINAL_M = 3 * NM_TO_M
/** Before that, it slows down by so many knots a second, and comes down by so many feet a mile. */
const SLOWS_KT_S = 1
const DOWN_FT_NM = 300

const rightOf = (s: Scenario, does: (order: OrderData) => boolean) =>
  s.exercise.steps.flatMap((x) => x.options.filter((o) => o.correct)).find((o) => o.orders.some(does))!

/** Out of the way of everybody: the circuit is on the other side. */
const AWAY: OrderData[] = [{ do: 'turn', towards: 'outside', byDeg: 90 }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }]

/** What the aircraft does there: each group of orders waits for its event, one after the other. */
type Planned = Exclude<Detour['path'], 'lap' | 'delay' | 'inbound' | 'final' | 'flown' | 'moves'>
const stagesOf = (later?: Later): Later[] => (later ? [later, ...stagesOf(later.then)] : [])
function planOf(s: Scenario, path: Planned): { at: EventName; orders: OrderData[] }[] {
  switch (path) {
    case 'straightIn': {
      const { orders, then } = rightOf(s, (x) => x.do === 'leg' && x.leg === 'final')
      return [{ at: 'now', orders }, ...stagesOf(then)]
    }
    case 'base': {
      const [landing] = s.exercise.steps.flatMap(({ decideAt, options }) =>
        options.filter((o) => o.correct && stagesOf(o.then).some((x) => x.orders.some((y) => y.do === 'vacate'))).map((o) => [{ at: decideAt, orders: o.orders }, ...stagesOf(o.then)]))
      const [, ...slope] = planOf(s, 'straightIn')
      const { orders } = rightOf(s, (x) => x.do === 'leg' && x.leg === 'final')
      return [{ at: 'now', orders: [{ do: 'level' }, ...rightOf(s, (x) => x.do === 'leg' && x.leg === 'base').orders] }, { at: 'finalTurn', orders }, ...slope, ...landing!, { at: 'readyToTaxi', orders: [{ do: 'taxi', to: 'parking' }] }]
    }
    case 'parked':
      return [{ at: 'now', orders: [{ do: 'hold' }] }]
    case 'circuit':
      return [
        { at: 'now', orders: [{ do: 'takeoff' }] },
        { at: 'airborne', orders: [{ do: 'configure', phase: 'climb' }] },
        ...(['crosswind', 'downwind'] as const).map((leg) => ({ at: `${leg}Turn` as const, orders: rightOf(s, (x) => x.do === 'leg' && x.leg === leg).orders })),
      ]
    case 'taxi':
      return [{ at: 'now', orders: [{ do: 'taxi', to: 'holdingPoint' }] }]
    case 'goAround':
      return [{ at: 'now', orders: CLIMB }]
    case 'hold':
      return [{ at: 'now', orders: [{ do: 'level' }, { do: 'leg', leg: 'final' }, { do: 'configure', phase: 'final' }, { do: 'fullTurn', towards: 'outside' }] }]
    case 'lineUp':
      return [{ at: 'now', orders: [{ do: 'lineUp' }] }, { at: 'linedUp', orders: [{ do: 'hold' }] }]
    case 'depart':
      return [
        { at: 'now', orders: [{ do: 'takeoff' }] },
        { at: 'airborne', orders: [{ do: 'configure', phase: 'climb' }] },
        { at: 'crosswindTurn', orders: AWAY },
      ]
    case 'leave':
      return [
        { at: 'now', orders: [{ do: 'takeoff' }] },
        { at: 'airborne', orders: [{ do: 'configure', phase: 'climb' }] },
        { at: 'crosswindTurn', orders: rightOf(s, (x) => x.do === 'goTo' && x.place === 'exitPoint').orders },
      ]
  }
}

function detourStart(s: Scenario, detour: Detour, detours: readonly Detour[]): FlightState {
  const parked = startState({ ...s, start: 'parking' })
  // From where the aircraft was. The way of the others changes nothing to it, and they may be of another type.
  const before = detours.filter((x) => x !== detour && x.callsign === detour.callsign && x.t <= detour.t)
  if (detour.path === 'parked' || (detour.path === 'taxi' && !before.length)) return { ...parked, ...fromAxis({ ...parked, deg: s.world.runway.deg }, (standOf(s) - 1) * STAND_M, 0) }
  if (detour.path === 'circuit' && !before.length) return { ...parked, x: s.world.runway.x, y: s.world.runway.y, headingDeg: s.world.runway.deg }
  if (detour.path === 'straightIn' && !before.length) {
    const { speedKt, flapsDeg, gearDown } = phaseOf(s, 'final')
    const place = fromAxis(s.world.runway, -STRAIGHT_IN_M, 0)
    return { ...parked, ...place, headingDeg: s.world.runway.deg, altitudeFt: s.patternAltitudeFt, speedKt, flapsDeg, gearDown, onGround: false }
  }
  const { flight } = othersAt(s, detour.t, before).find((x) => x.callsign === detour.callsign)!
  // One 360 after the other: the last one is over.
  return detour.path === 'hold' ? { ...flight, turning: undefined } : flight
}

const detourFilms = new WeakMap<Scenario, WeakMap<Detour, Film>>()

/** The states of the aircraft since the beginning of this detour, once per second. */
function detourFilm(mine: Scenario, detour: Detour, detours: readonly Detour[]): Film {
  const s = theirsOf(mine, detour.callsign)
  const ofScenario = detourFilms.get(s) ?? new WeakMap<Detour, Film>()
  detourFilms.set(s, ofScenario)
  const known = ofScenario.get(detour)
  if (known) return known
  const { path } = detour
  const moving = detour.moving ?? (whoIs(mine, detour.callsign)?.plan.does === 'moves' ? aroundOf(mine, detour, detours) : undefined)
  const film = moving ? movingFilm(s, planOfMoves(mine, detour.callsign), moving) : path === 'flown' ? flownBy(mine, detour.callsign).film : path === 'lap' ? lapFilm(s, detour, detours) : path === 'delay' ? delayFilm(s, detour, detours) : path === 'inbound' ? inboundFilm(s, detour) : path === 'final' ? finalFilm(s, detour, detours) : planFilm(s, path as Planned, detourStart(s, detour, detours))
  ofScenario.set(detour, film)
  return film
}

/** Who comes and goes has to go around: from where it was, then around the circuit once more. */
function aroundOf(s: Scenario, detour: Detour, detours: readonly Detour[]): MovingFrom {
  const { callsign, t, path } = detour
  const { film, start } = courseAt(s, callsign, t, detours.filter((x) => x !== detour && x.callsign === callsign && x.t <= t))!
  film.upTo(t + start)
  const session = (film as MovingFilm).sessions[Math.floor(t + start)]!
  const now = { ...session, flight: between(film.states, t + start) }
  return path === 'goAround' ? { session: now, sinceT: t, does: 'climbs' } : { session: aroundAgain(theirsOf(s, callsign), now), sinceT: t }
}

const planOfMoves = (s: Scenario, callsign: string) => whoIs(s, callsign)!.plan as PlanFor<'moves'>

const CLIMB: OrderData[] = [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }]

/** Who flies laps goes on with them. Who came for one landing makes a touch, and leaves. */
function lapFilm(s: Scenario, detour: Detour, detours: readonly Detour[]): Film {
  const flight = detourStart(s, detour, detours)
  const intents = whoIs(s, detour.callsign)?.plan.does === 'laps' ? always : thenLeaves
  // After a 360, as if nothing had happened.
  if (detour.before) return flySteps(s, { index: detour.before.from, flight, orders: ordersBefore(s, detour, detours) }, intents)
  const orders = giveOrders(s, flight, startOrders({ ...s, start: 'parking' }), CLIMB)
  // As after the take-off: the next step is the turn to the crosswind leg.
  return flySteps(s, { index: stepAfter(s, takeoffStep(s), undefined)!, flight, orders }, intents)
}

/** Straight along the line of the runway: its place is only a function of the time. */
function inboundFilm(s: Scenario, { t: from, arrivesT }: Detour): Film {
  const parked = startState({ ...s, start: 'parking' })
  const [slow, usual] = [phaseOf(s, 'final'), phaseOf(s, 'arrival')]
  const slowsS = Math.max(usual.speedKt - slow.speedKt, 0) / SLOWS_KT_S
  const highestFt = Math.max(s.arrivalFt ?? 0, s.patternAltitudeFt)
  const at = (t: number): FlightState => {
    const left = arrivesT! - t
    const slowing = Math.min(Math.max(left, 0), slowsS)
    const speedKt = slow.speedKt + SLOWS_KT_S * slowing
    const m = (slow.speedKt * left + (SLOWS_KT_S * slowing ** 2) / 2 + (speedKt - slow.speedKt) * Math.max(left - slowsS, 0)) * KT_TO_MS
    const altitudeFt = Math.min(s.patternAltitudeFt + (DOWN_FT_NM * Math.max(m, 0)) / NM_TO_M, highestFt)
    const { flapsDeg, gearDown } = left > slowsS ? usual : slow
    return { ...parked, ...fromAxis(s.world.runway, -LOOKS_M - m, 0), t, headingDeg: s.world.runway.deg, altitudeFt, speedKt, flapsDeg, gearDown, onGround: false }
  }
  const film: Film = { states: [], orders: [], calls: [], turns: [], upTo }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      film.states.push(at(from + film.states.length))
      film.orders.push(startOrders(s))
    }
  }
  upTo(0)
  return film
}

/** The end of the landing, one touch, then out of the zone. */
function finalFilm(s: Scenario, detour: Detour, detours: readonly Detour[]): Film {
  const flight = detourStart(s, detour, detours)
  const index = s.exercise.steps.findIndex((x) => x.options.some((o) => o.correct && o.orders.some((y) => y.do === 'leg' && y.leg === 'final')))
  const { orders, then } = s.exercise.steps[index]!.options.find((o) => o.correct)!
  return flySteps(s, { index, flight, orders: giveOrders(s, flight, startOrders({ ...s, start: 'parking' }), orders), pending: then }, thenLeaves)
}

/** The orders that this aircraft had when the detour began. A 360 keeps those of before it. */
function ordersBefore(s: Scenario, { callsign, t }: Detour, detours: readonly Detour[]): Orders {
  const { film, start } = courseAt(s, callsign, t, detours.filter((x) => x.callsign !== callsign || x.t < t))!
  return film.orders[Math.floor(t + start)]!
}

function delayFilm(s: Scenario, detour: Detour, detours: readonly Detour[]): Film {
  // After another 360, that one is over.
  let flight: FlightState = { ...detourStart(s, detour, detours), turning: undefined }
  const before = ordersBefore(s, detour, detours)
  // Slower, so shorter: it must not end too close to who comes behind.
  const orders = giveOrders(s, flight, before, [{ do: 'speed', phase: 'approach' }, { do: 'fullTurn', towards: 'outside' }])
  const film: Film = { states: [flight], orders: [before], calls: [], turns: [], upTo }
  function upTo(t: number) {
    while (film.states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) flight = fly(flight, orders, s.world)
      film.states.push(flight)
      film.orders.push(before)
    }
  }
  return film
}

function planFilm(s: Scenario, path: Planned, flight: FlightState): Film {
  let orders = startOrders({ ...s, start: 'parking' })
  const plan = planOf(s, path)
  const states = [flight]
  const given = [orders]
  const upTo = (t: number) => {
    while (states.length <= t + 1) {
      for (let i = 0; i < 1 / STEP_S; i++) {
        if (plan[0] && reached(s, flight, orders, plan[0].at)) {
          const { orders: now } = plan.shift()!
          orders = giveOrders(s, flight, orders, now)
          // Its own place there: the one of the pilot stays free.
          if (now.some((x) => x.do === 'taxi' && x.to === 'parking')) orders = { ...orders, lateral: taxiPath(s, flight, 'parking', standOf(s)) }
        }
        flight = fly(flight, orders, s.world)
      }
      states.push(flight)
      given.push(orders)
    }
  }
  return { states, orders: given, calls: [], turns: [], upTo }
}

export interface OtherNow {
  callsign: string
  flight: FlightState
  detour?: Detour['path']
  /** In the circuit: it has a place there, and others may follow it. */
  laps?: true
  /** For who comes and goes: the runway whose circuit it is in. */
  on?: string
  /** It has looked at who is there, and comes to the downwind leg: it is there at that second of the exercise. */
  arrives?: number
  /** In a flight that comes and goes: its number, from 2. Nothing for the leader, whose callsign is the one of the flight. */
  member?: number
  /** What the whole flight does, for each of its aircraft. */
  stage?: FlightStage
  helicopter?: true
}

/**
 * A flight that comes to land. `coming`: it has called its initial point. `breaking`: until its last aircraft has left the downwind leg.
 * `landing`: until all of them are out of the runway.
 */
export type FlightStage = 'coming' | 'breaking' | 'landing'

/** Between two states, one second apart. */
export function between(states: FlightState[], at: number): FlightState {
  const before = states[Math.floor(at)]!
  const after = states[Math.floor(at) + 1]!
  const part = at - Math.floor(at)
  const mix = (key: 'x' | 'y' | 'altitudeFt' | 'speedKt') => before[key] + (after[key] - before[key]) * part
  return {
    ...before, x: mix('x'), y: mix('y'), altitudeFt: mix('altitudeFt'), speedKt: mix('speedKt'),
    headingDeg: before.headingDeg + turnTo(before.headingDeg, after.headingDeg) * part,
  }
}

/** Once its exercise is over, who leaves still flies on for a while: the film goes on until nobody sees it any more. */
export function untilFar(s: Scenario, film: Pick<Film, 'states' | 'upTo'>): void {
  const last = () => film.states.at(-1)!
  for (let n = 0; n < 30 && !last().onGround && !isFar(s, last()); n++) film.upTo(film.states.length + 9)
}
const isFar = (s: Scenario, flight: FlightState) => fromField(s, flight).m > (s.exercise.arrival?.value.farNm ?? 13) * NM_TO_M

/** Is this aircraft too far to matter any more? */
const gone = (s: Scenario, { path, callsign }: Detour, flight: FlightState) =>
  (path === 'lap' || path === 'depart' || path === 'leave' || path === 'final' || (path === 'flown' && whoIs(s, callsign)!.flies!.start === 'parking')) && isFar(s, flight)

/** The present detour of this aircraft. */
const detourAt = (callsign: string, t: number, detours: readonly Detour[]) => detours.findLast((x) => x.callsign === callsign && x.t <= t)

const lastSeen = new WeakMap<Scenario, { t: number; detours: readonly Detour[]; others: readonly OtherNow[] }>()
const noDetour: readonly Detour[] = []

/** Where the others are at this second. Each step of the exercise asks it many times: the last answer is kept. */
export function othersAt(s: Scenario, t: number, detours: readonly Detour[] = noDetour): readonly OtherNow[] {
  const last = lastSeen.get(s)
  if (last && last.t === t && last.detours === detours) return last.others
  const others = placesAt(s, t, detours)
  lastSeen.set(s, { t, detours, others })
  return others
}

function placesAt(s: Scenario, t: number, detours: readonly Detour[]): readonly OtherNow[] {
  if (s.leads) return othersAt(s.leads, t, detours)
  if (s.apart) return othersAt(s.apart, t, detours)
  return s.others.flatMap((who) => placeAt(s, who, t, detours) ?? [])
}

/** Nothing: it is not there yet, or has left. */
function placeAt(s: Scenario, who: Participant, t: number, detours: readonly Detour[]): OtherNow | readonly OtherNow[] | undefined {
  const { callsign: { short: callsign }, plan } = who
  if (plan.does === 'toParking') return { callsign, flight: helicopterAt(s, plan, t), helicopter: true }
  const course = courseAt(s, callsign, t, detours)
  if (plan.does === 'passes') return passingAt(s, who as Participant<PlanFor<'passes'>>, course, t)
  if (!course) return undefined
  const { film, start, detour } = course
  // Before its flight, an aircraft waits on the parking.
  const at = Math.max(t + start, 0)
  film.upTo(at)
  const flight = between(film.states, at)
  if (plan.does === 'moves') return movingAt(s, who as Participant<PlanFor<'moves'>>, course, flight, t)
  if (!detour) return { callsign, flight, laps: true }
  if (gone(s, detour, flight)) return undefined
  const { path } = detour
  return { callsign, flight, detour: path, ...((path === 'goAround' || path === 'lap' || path === 'delay' || path === 'final') && { laps: true }) }
}

/** With a tower: on its place on the parking before its flight, nowhere before it comes, and gone once it is far. */
function passingAt(mine: Scenario, { callsign: { short: callsign }, flies }: Participant<PlanFor<'passes'>>, course: Course | undefined, t: number): readonly OtherNow[] | undefined {
  const s = flies!
  const crew = (flight: FlightState, wing: readonly { n: number; flight: FlightState }[], detour: Detour['path']): readonly OtherNow[] =>
    [{ callsign, flight, detour }, ...wing.map((x) => ({ callsign, member: x.n, flight: x.flight, detour }))]
  const { film } = flownBy(mine, callsign)
  if (!course) return s.start === 'parking' ? crew(film.states[0]!, film.wing[0]!, 'parked') : undefined
  const at = t + course.start
  film.upTo(at)
  const flight = between(film.states, at)
  const second = Math.floor(at)
  const wing = film.wing[second]!.map((x, i) => ({ n: x.n, flight: between([x.flight, film.wing[second + 1]![i]!.flight], at - second) }))
  return s.start === 'parking' && isFar(s, flight) ? undefined : crew(flight, wing, 'flown')
}

/** Who comes and goes. It counts in the circuit from the holding point, or as soon as it flies, up to the exit of the runway. */
function movingAt(s: Scenario, { callsign: { short: callsign }, flies, plan }: Participant<PlanFor<'moves'>>, { film, start, detour }: Course, flight: FlightState, t: number): readonly OtherNow[] | undefined {
  const at = Math.max(t + start, 0)
  const second = Math.floor(at)
  const { sessions } = film as Partial<MovingFilm>
  const session = sessions?.[second]
  const wing = (session?.wing ?? []).map((x, i) => ({ member: x.n, flight: between([x.flight, sessions![second + 1]!.wing[i]!.flight], at - second) }))
  if (t + start < 0) return flies!.start === 'parking' ? [{ callsign, flight, detour: 'parked' }, ...wing.map((x) => ({ callsign, ...x, detour: 'parked' as const }))] : undefined
  if (session?.phase === 'finished' && [flight, ...wing.map((x) => x.flight)].every((x) => !x.onGround && isFar(s, x))) return undefined
  const turns = flight.turning && isTurning(flight)
  const gate = (film as Partial<MovingFilm>).gates?.findLast((x) => x.t <= t + start)
  const there = session && entryTime(session.orders)
  const arrives = gate?.zone === 'entry' && there !== undefined ? there - session!.flight.t + Math.floor(t + start) - start : undefined
  const runway = session && scenarioAt(flies!, session.route).runway
  const stage = wing.length && session ? stageOf(s, film as MovingFilm, at) : undefined
  // On its way to its initial point, a flight passes above the circuit.
  const above = wing.length > 0 && !flight.onGround && session?.orders.toInitial !== undefined
  // Nor is it in the circuit before it has the place to enter it, wherever it waits for that.
  const outside = !wing.length && plan.from !== undefined && session !== undefined && gate?.zone !== 'entry' && comesIn(flies!, session)
  const place = (x: FlightState) => {
    const on = above || outside || isOffRunway(s, x) ? undefined : runway
    return { on, ...(on === s.runway && { laps: true as const }), ...(stage && { stage }) }
  }
  return [{ callsign, flight, detour: detour?.path === 'goAround' ? 'goAround' : detour?.path === 'delay' || turns ? 'delay' : 'moves', ...(arrives !== undefined && arrives > t && { arrives }), ...place(flight) },
    ...wing.map((x) => ({ callsign, ...x, detour: 'moves' as const, ...place(x.flight) }))]
}

/** An arrival that has not had the place to enter the circuit yet. */
export const comesIn = (s: Scenario, session: Session): boolean =>
  !session.route.slice(0, session.stepIndex).some((i, stepIndex) => {
    if (gateOf(s, { ...session, stepIndex }) !== 'entry') return false
    const { next } = s.exercise.steps[i]!
    // It may have announced a 360 there, and come back later.
    return typeof next !== 'object' || !('byIntent' in next) || next.byIntent[next.whenBusy!.intent] !== s.exercise.steps[session.route[stepIndex + 1]!]!.id
  })

/** Somebody who has just heard its call needs that long to know it, in seconds. */
const HEARD_S = 5
const beforeLastTurn: readonly Wingman['phase'][] = ['formation', 'straight', 'break', 'downwind']
/** Nothing: it has not called its initial point, or goes around above the circuit, or is out of the runway. */
function stageOf(s: Scenario, film: MovingFilm, at: number): FlightStage | undefined {
  const { orders, wing, flight } = film.sessions[Math.floor(at)]!
  const broke = film.gates.findLast((x) => x.zone === 'break' && x.t <= at)
  if (!broke) return !isComingBack(orders) && film.calls.some((x) => x.step === 'lead-initial' && x.t <= at - HEARD_S) ? 'coming' : undefined
  if (isBreaking(s, orders) || wing.some((x) => beforeLastTurn.includes(x.phase) && !x.flight.onGround)) return 'breaking'
  return [flight, ...wing.map((x) => x.flight)].every((x) => isOffRunway(s, x)) ? undefined : 'landing'
}

/** Around the runway line. */
export const ON_AXIS_M = 600
/** That far beyond the place where the pilot enters the runway, an aircraft has passed in front of them. */
const PASSED_M = 50
/** Along the runway, beyond the holding point: whoever waits there may line up behind it. */
export function hasPassed(s: Scenario, flight: FlightState): boolean {
  const { along, out } = inCircuit(s, flight)
  return along > HOLDING_ALONG_M + PASSED_M && Math.abs(out) < ON_AXIS_M
}

/** The aircraft that lands before the pilot. Nothing: there is none in this flight. */
export function landerAt(s: Scenario, t: number, detours: readonly Detour[]): OtherNow | undefined {
  const lander = whoDoes(s, 'lands')?.callsign.short
  return lander === undefined ? undefined : othersAt(s, t, detours).find((x) => x.callsign === lander)
}

/** Does the aircraft that lands first come towards the pilot, from the other end of the runway? */
export const isFacing = (s: Scenario, callsign: string): boolean => Math.abs(turnTo(s.world.runway.deg, theirsOf(s, callsign).world.runway.deg)) > 90

/** On the ground, and past the holding points. */
export const isOffRunway = (s: Scenario, flight: FlightState): boolean => flight.onGround && Math.abs(inCircuit(s, flight).out) >= HOLDING_POINT_M

/** The aircraft that lands before the departure of the pilot: has it passed in front of the holding point, or left the runway? */
export function firstHas(s: Scenario, event: 'firstPassed' | 'firstClear', t: number, detours: readonly Detour[] = []): boolean {
  const now = landerAt(s, t, detours)
  if (!now) return false
  const isClear = isOffRunway(s, now.flight)
  // Face to face, nobody lines up behind it.
  return isClear || (event === 'firstPassed' && !isFacing(s, now.callsign) && hasPassed(s, now.flight))
}

/** Seconds before the aircraft that lands first is at the runway. */
export function runwayAheadS(s: Scenario, t: number, detours: readonly Detour[]): number {
  const { callsign, flight } = landerAt(s, t, detours)!
  return -inCircuit(theirsOf(s, callsign), flight).along / (flight.speedKt * KT_TO_MS)
}

/** Only those who fly the circuit of the pilot. */
export const lappingAt = (s: Scenario, t: number, detours?: readonly Detour[]) => (s.apart ? othersAt(s.apart, t, detours).filter((x) => x.on === s.runway) : othersAt(s, t, detours).filter((x) => x.laps))

/** The pilot, for those who fly on the other runway: so far that nothing depends on them. */
export const outOfSight = (flight: FlightState): FlightState => ({ ...flight, x: 1e7, y: 1e7, onGround: false })

const lineOfStep = (s: Scenario, step: string) => s.rawTexts.steps[step]?.radio?.find((x) => x.who === 'pilot')

/** An aircraft that flies the circuit, and calls. `start`: second of its film when the exercise begins. */
interface Course {
  callsign: string
  film: Film
  start: number
  /** What it does out of its laps. */
  detour?: Detour
  /** Rank of its first call. After a 360, it goes on with its own, not with the first one again. */
  rank: number
}
const lapsOf = (s: Scenario, other: Lapping): Course => ({ callsign: other.callsign.short, film: filmOf(s), start: startOf(s, other), rank: 0 })

/** What this aircraft flies at this second. Nothing: it is not there. */
export function courseAt(s: Scenario, callsign: string, t: number, detours: readonly Detour[]): Course | undefined {
  const detour = detourAt(callsign, t, detours)
  const who = whoIs(s, callsign)
  if (!detour && who?.plan.does === 'moves') return { callsign, film: wholeFilm(who as Participant<PlanFor<'moves'>>), start: -who.plan.t, rank: 0 }
  if (!detour) {
    const other = allWho(s, 'laps').find((x) => x.callsign.short === callsign)
    return other && lapsOf(s, other)
  }
  const rank = detour.before ? CALLS_PER_LAP * detours.filter((x) => x.callsign === callsign && x.t <= t).length : 0
  return { callsign, film: detourFilm(s, detour, detours), start: -(detour.moving?.sinceT ?? detour.t), detour, rank }
}
const wholeFilms = new WeakMap<Scenario, MovingFilm>()
/** All that this one does, if it never waits for anybody. */
export function wholeFilm({ flies, plan }: Participant<PlanFor<'moves'>>): MovingFilm {
  const film = wholeFilms.get(flies!) ?? movingFilm(flies!, plan)
  wholeFilms.set(flies!, film)
  return film
}
/** About as many as in one lap: the mistakes drawn for the calls are not those of the start again. */
const CALLS_PER_LAP = 4

/**
 * What may still happen to an aircraft of the circuit in that many seconds: it goes on, or it flies a 360 before its next turn
 * for whoever has the place. Each one is a list of detours, with those that are already known.
 */
export function mayDelay(s: Scenario, t: number, withinS: number, detours: readonly Detour[]): (readonly Detour[])[] {
  return [detours, ...lappingAt(s, t, detours).flatMap(({ callsign, detour, member }) => {
    if (detour === 'delay' || member) return []
    const { film, start } = courseAt(s, callsign, t, detours)!
    film.upTo(t + withinS + start)
    const next = film.turns.find((x) => x.t > t + start && x.t <= t + withinS + start)
    if (!next) return []
    const turnsT = Math.max(next.t - start - 1, t)
    const moves = (film as Partial<MovingFilm>).sessions
    const second = Math.floor(turnsT + start)
    return [[...detours, { callsign, t: turnsT, path: 'delay' as const, before: { leg: next.leg, from: next.from }, ...(moves && { moving: { session: moves[second]!, sinceT: second - start, does: 'turns' as const } }) }]]
  })]
}

const staying = new WeakMap<Scenario, Scenario>()
/** Those who come and go see the flight of the pilot wherever it is, and have their own way to do everything. */
export function withoutMoves(s: Scenario): Scenario {
  const known = staying.get(s) ?? { ...s, others: s.others.filter((x) => x.plan.does !== 'moves') }
  staying.set(s, known)
  return known
}

const coursesAt = (s: Scenario, t: number, detours: readonly Detour[]): Course[] =>
  s.others.flatMap((x) => courseAt(s, x.callsign.short, t, detours) ?? [])

interface Pilot {
  flight: FlightState
  orders: Orders
}
/** `pilot`: where the pilot of the exercise is while this one talks. */
function said(s: Scenario, { callsign, film, start, rank }: Course, call: Film['calls'][number], pilot?: Pilot, detours?: readonly Detour[], wing: readonly Wingman[] = []): OtherCall {
  const line = call.line ?? lineOfStep(s, call.step)
  let turn: string | undefined
  if (pilot && line && givesTurn(s, line)) {
    const { flight, orders } = pilot
    // A flight counts as one, and has one name: who comes behind follows its last aircraft.
    const mine: Seen[] = isComingBack(orders) ? [] : [{ callsign: s.callsign.short, flight }, ...wing.map((x) => ({ callsign: s.callsign.short, flight: x.flight }))]
    const last = mine.toSorted((a, b) => (toGo(s, b.flight) ?? -1) - (toGo(s, a.flight) ?? -1)).slice(0, 1)
    const who = whoIs(s, callsign)
    if (who?.plan.does === 'moves') {
      // Only those on its own runway are before it.
      const session = (film as MovingFilm).sessions[Math.floor(flight.t + start)]!
      const own = scenarioAt(who.flies!, session.route)
      const there = othersAt(s.apart ?? s, flight.t, detours).filter((x) => x.callsign !== callsign && (x.on ?? (x.laps && (s.apart ?? s).runway)) === own.runway)
      turn = turnsBehind(own, line, session.flight, [...there, ...(own.runway === s.runway ? last : [])])[0]
    } else {
      const all: Seen[] = [...lappingAt(s, flight.t, detours), ...last]
      turn = turnsBehind(s, line, all.find((x) => x.callsign === callsign)!.flight, all.filter((x) => x.callsign !== callsign))[0]
    }
  }
  return { t: call.t - start, callsign, step: call.step, turn, nth: rank + film.calls.indexOf(call), text: withTurn(s.fill(call.text, { callsign }), turn) }
}

/** The first call made after this second, and by now at the latest. `pilot`: where the pilot of the exercise is now. */
export function nextCall(s: Scenario, afterT: number, pilot: Pilot, detours: readonly Detour[] = [], wing: readonly Wingman[] = []): OtherCall | undefined {
  const { t } = pilot.flight
  const comes = (x: Course) => whoIs(s, x.callsign)!.plan.does === 'moves'
  const apart = s.apart && nextCall(withoutMoves(s.apart), afterT, { ...pilot, flight: outOfSight(pilot.flight) }, detours)
  const calls = coursesAt(s, t, detours).filter((x) => !s.apart || comes(x)).flatMap((course) => {
    const { film, start } = course
    film.upTo(t + start)
    const call = film.calls.find((x) => x.t - start > afterT && x.t - start <= t)
    return call ? [said(s, course, call, pilot, detours, wing)] : []
  })
  const helicopter = allWho(s, 'toParking').flatMap((who) => helicopterCalls(s, who).map((x, nth) => ({ ...x, callsign: who.callsign.short, step: '', nth }))).filter((x) => x.t > afterT && x.t <= t)
  return [...calls, ...(apart ? [apart] : s.apart ? [] : helicopter)].toSorted((a, b) => a.t - b.t)[0]
}

/** What the pilot adds now to this message about their place. Nothing: nobody is ahead, or the message does not give it. */
export const turnNow = (s: Scenario, line: PilotLine, flight: FlightState, detours?: readonly Detour[]): string | undefined =>
  givesTurn(s, line) ? turnsBehind(s, line, flight, lappingAt(s, flight.t, detours))[0] : undefined

/** An aircraft lands or takes off while the pilot prepares their words: both answers are right around that moment. */
const TURN_BEFORE_S = 20
const TURN_AFTER_S = 10

/** Why the place given in this message is wrong, or the lack of it. Nothing: it is right. `begun`: when the pilot chose their words, for a list that only has who was there then. */
export function turnProblem(s: Scenario, line: PilotLine, flight: FlightState, claimed?: string, detours?: readonly Detour[], begun?: FlightState): string | undefined {
  const { turn } = s.texts
  if (!turn || !givesTurn(s, line)) return undefined
  if (begun && whoDoes(s, 'moves') && turnNow(s, line, begun, detours) === claimed) return undefined
  const right = turnNow(s, line, flight, detours)
  const rights = [0, -TURN_BEFORE_S, TURN_AFTER_S].flatMap((inS): (string | undefined)[] => {
    const turns = turnsBehind(s, line, flight, lappingAt(s, flight.t + inS, detours), inS)
    return [...(turns.length ? turns : [undefined]), ...turnsBehind(s, line, flight, lappingAt(s, flight.t + inS, detours), inS, true)]
  })
  if (rights.includes(claimed)) return undefined
  return right ? s.fill(claimed ? turn.wrongName : turn.missing, { turn: right }) : s.interpolate(turn.nobody)
}

/** What an aircraft says before a 360: the words of the pilot. */
export function delayCall(s: Scenario, callsign: string): string {
  for (const { id, next } of s.exercise.steps) {
    const intent = typeof next === 'object' ? next.whenBusy?.intent : undefined
    const line = s.texts.steps[id]?.radio?.find((x) => x.who === 'pilot' && choicesOf(x).some((c) => c.intent === intent))
    if (line?.who === 'pilot') return s.fill(sentence(line, intent), { callsign })
  }
  throw new Error(`${s.exercise.id} has no 360`)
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
  // Who came for one landing leaves after a touch, and may talk until it is gone.
  const last = takeoffFilm(theirsOf(s), thenLeaves)
  for (let t = 60; !isFar(s, last.states.at(-1)!); t += 60) last.upTo(t)
  const texts = [...new Set([...film.calls, ...last.calls].map((x) => x.text))]
  return [...texts.map((x) => s.fill(x, { callsign: callsignOf().short })), delayCall(s, callsignOf().short)]
}

/** How far the aircraft that lands first is from the pilot, in nautical miles, and whether they can see it from there. Nothing once it is parked. */
export function sightOf(s: Scenario, { x, y, t }: FlightState, detours: readonly Detour[]): { nm: number; seen: boolean } | undefined {
  const flight = landerAt(s, t, detours)?.flight
  if (!flight) return undefined
  const nm = Math.hypot(flight.x - x, flight.y - y) / NM_TO_M
  return { nm, seen: nm <= s.exercise.landsFirst!.value.seenNm }
}
