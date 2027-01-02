/** All the chance of an arrival to draw on the chart: an airfield, its weather, and where the aircraft comes from. The same number gives the same one. */
import { usualEntry } from '../exercise/arrival'
import { flyOn } from '../exercise/reference'
import { scenarioAt } from '../exercise/route'
import { loadScenario, newFlight, type Scenario } from '../exercise/scenario'
import { startSession, type Said } from '../exercise/session'
import { airfields } from '../data'
import { drawnFor } from '../journal/format'
import type { FlightState } from '../sim/flight'
import { NM_TO_M, type Point } from '../sim/geo'
import { everyKind, numbersOf } from './draw'

export interface TracingChoice {
  /** Nothing: drawn. */
  airfield?: string
  controlled?: boolean
}
export interface Tracing {
  scenario: Scenario
  /** Where the way begins. */
  start: FlightState
  /** Where the aircraft comes in. */
  point: NonNullable<Scenario['chart']>['points'][number]
  /** What the controller says of the way. Without a controller, nobody does. */
  told: Said[]
  /** The way of the app, from the same place to the runway: one that is right, not the only one. */
  flown: Point[]
}

/** Every arrival that the app has for a pilot alone, but for the approaches by the instruments, which fly no circuit. */
export const arrivals = everyKind.filter((x) => x.flight === 'arrival' && x.role === 'leader' && x.wingmen === 0)
export const tracingFields: string[] = Object.keys(airfields).filter((x) => arrivals.some((a) => a.airfield === x))

/** The way begins this far before the reporting point: from further, all the rest would be too small on the chart. Chosen for the exercise. */
const BEFORE_POINT_M = 4 * NM_TO_M

export function drawTracing({ airfield, controlled }: TracingChoice, aircraft: string, number: number): Tracing {
  const random = numbersOf(`${number} tracing`)
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!
  const among = arrivals.filter((x) => x.aircraft === aircraft && (airfield === undefined || x.airfield === airfield) && (controlled === undefined || x.controlled === controlled))
  // The airfield first: one of them has more exercises than the others.
  const field = pick([...new Set(among.map((x) => x.airfield))])
  const way = pick([...new Set(among.filter((x) => x.airfield === field).map((x) => x.controlled))])
  const { exercise } = pick(among.filter((x) => x.airfield === field && x.controlled === way))
  const { conditions, flight } = drawnFor(newFlight(exercise, random, { start: 'arrival', from: 'any', traffic: 'none', points: true, aircraft }))
  // The app tells the runway in use: finding it is for the other exercises.
  const whole = loadScenario(exercise, conditions, { ...flight, weatherKnown: true })
  const states: FlightState[] = []
  const end = flyOn(whole, startSession(whole), (x) => states.push(x.flight), undefined, (x) => x.flight.onGround)
  // By some points, the aircraft comes in for the runway beside.
  const scenario = scenarioAt(whole, end.route)
  const point = scenario.downwindGate ?? scenario.gate ?? usualEntry(whole, states[0]!)!
  const near = states.findIndex((x) => Math.hypot(x.x - point.x, x.y - point.y) <= BEFORE_POINT_M)
  const lands = states.findIndex((x, i) => i > near && x.onGround)
  if (near < 0 || lands < 0) throw new Error(`${exercise}: the arrival does not go by ${point.name}`)
  const flown = states.slice(near, lands + 1).filter((x, i, all) => i === 0 || i === all.length - 1 || Math.floor(x.t) > Math.floor(all[i - 1]!.t))
  return { scenario, start: states[near]!, point, told: toldBy(scenario, point.said, end.log), flown: flown.map(({ x, y }) => ({ x, y })) }
}

/** The two messages of the controller that give the way: to the reporting point, then into the circuit. */
function toldBy(s: Scenario, point: string, log: readonly Said[]): Said[] {
  if (!s.exercise.controlled) return []
  const tower = log.filter((x) => x.who === 'tower')
  const first = tower.findIndex((x) => x.text.includes(point))
  return tower.slice(first, first + 2)
}
