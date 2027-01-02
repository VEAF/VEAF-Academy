/**
 * The way through the steps of an exercise. The messages of the pilot decide of it, and a step may come
 * back: a session keeps the list of the steps it went through. Everywhere else, `stepIndex` is a place
 * in that list, not in the file.
 */
import type { ExerciseStep, ExerciseTexts, PilotLine, RadioLine } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { whoDoes } from './participants'
import { isDeparting, type Scenario } from './scenario'

/** Indexes, in the exercise, of the steps gone through, in order. */
export type Route = readonly number[]

/** Nobody flies that many steps. Beyond that, the data go round in circles. */
const LONGEST = 1000

const indexOf = (s: Scenario, named: string): number => {
  // By the reporting points, or for a leader, some steps take the place of others.
  const tower = s.exercise.arrival?.value.points?.tower
  const id = (s.sequence === 'waits' && tower?.wait?.instead[named]) || (s.sequence === 'around' && tower?.taken?.instead[named]) || (s.points && s.exercise.arrival?.value.points?.instead[named]) || (s.wingmen && s.exercise.flights?.value.instead[named]) || named
  const index = s.exercise.steps.findIndex((x) => x.id === ((s.queued && tower?.queue?.instead[id]) || (s.start === 'parking' && whoDoes(s, 'lands') && s.exercise.landsFirst?.value.instead[id]) || id))
  if (index < 0) throw new Error(`No step ${id}`)
  const { runUpOnly, next } = s.exercise.steps[index]!
  return runUpOnly && !s.aircraft.runUp ? indexOf(s, next as string) : index
}

export function stepAt(s: Scenario, route: Route, stepIndex: number) {
  const step = s.exercise.steps[route[stepIndex]!]
  if (!step) throw new Error(`No step ${stepIndex}`)
  return step
}

/**
 * The flight as it is at this step: some airfields have a runway to take off and another one to land. From the step that says
 * so to the end, everything is measured on the one of the landings. The place of the aircraft stays the same: both are
 * measured from the middle of the runway. Everywhere else, it is always the same scenario.
 */
export function scenarioAt(s: Scenario, route: Route, stepIndex = route.length - 1): Scenario {
  if (s.landing) return route.some((x, i) => i <= stepIndex && s.exercise.steps[x]!.runway) ? s.landing : s
  if (!s.across && !s.apart) return s
  // The last point that the pilot has chosen gives the runway, up to the next one.
  const sides = sidesOf(s.exercise)
  for (let i = Math.min(stepIndex, route.length - 1); i >= 0; i--) {
    const side = sides[route[i]!]
    if (side) return side === 'across' ? (s.across ?? s) : (s.apart ?? s)
  }
  return s
}
/** For each step that chooses one of two runways side by side: which one. The engine asks it at each moment of the flight. */
const sidesKnown = new WeakMap<Scenario['exercise'], readonly ('across' | 'own' | undefined)[]>()
function sidesOf(exercise: Scenario['exercise']) {
  const known = sidesKnown.get(exercise)
  if (known) return known
  const across = Object.entries(exercise.arrival!.value.points!.across!)
  const sides = exercise.steps.map(({ id }) => (across.some(([, x]) => x === id) ? 'across' as const : across.some(([x]) => x === id) ? 'own' as const : undefined))
  sidesKnown.set(exercise, sides)
  return sides
}

/** Does this point lead to the other one of two runways side by side? */
function servesAcross(s: Scenario, point?: string): boolean {
  const drawn = s.apart ?? s
  const runways = drawn.across && drawn.chart?.points.find((x) => x.name === point)?.runways
  return Boolean(runways?.length && !runways.some((x) => x === drawn.runway || x === drawn.otherRunway))
}

/** The same for a step of this lap. A step that is not in the route any more: the flight as it began. */
export function scenarioOfStep(s: Scenario, route: Route, step: number, lap = 1): Scenario {
  const lapAt = laps(route)
  return scenarioAt(s, route, route.findIndex((x, i) => x === step && lapAt[i] === lap))
}

export function textsAt(s: Scenario, route: Route, stepIndex: number): ExerciseTexts['steps'][string] {
  s = scenarioAt(s, route, stepIndex)
  const { id } = stepAt(s, route, stepIndex)
  const texts = textsFor(s, route.slice(0, stepIndex)).steps[id]
  if (!texts) throw new Error(`No text for the step ${id}`)
  return texts
}

/** The step where a flight begins in the air. */
const beginsAt = ({ mission, exercise: { id, arrival, ils, tacan, mission: back } }: Scenario): string => {
  if (mission) return back!.value.step
  const begins = arrival ?? ils ?? tacan
  if (!begins) throw new Error(`${id} never begins in the air`)
  return begins.value.step
}
/** Where the exercise begins. */
export const firstStep = (s: Scenario): number => indexOf(s, s.start === 'arrival' ? beginsAt(s) : ((isDeparting(s) && s.exercise.flights?.value.first) || s.exercise.steps[0]!.id))
/** At this step, the leader asks the wingmen to say that they are there. */
export const asksWing = ({ options }: ExerciseStep): boolean => options.some((x) => x.correct && x.orders.some((order) => order.do === 'checkIn'))

/** Has the pilot seen the windsock? */
export const seesWind = (s: Scenario, route: Route): boolean => route.some((x) => s.exercise.steps[x]!.showsWind)

/** The texts for a pilot who has gone through these steps. */
const textsFor = (s: Scenario, before: Route): ExerciseTexts => (s.textsOnceSeen && seesWind(s, before) ? s.textsOnceSeen : s.texts)

/** Does the pilot know the runway in use? Until they have chosen it, the chart must not give it away. Once seen, it stays known. */
export function knowsRunway(s: Scenario, route: Route): boolean {
  const step = stepAt(s, route, route.length - 1)
  // The tower gives it, on an airfield that has one.
  if (s.exercise.controlled && step.beforeRunway) return false
  return s.weatherKnown || seesWind(s, route.slice(0, -1)) || (step.id !== s.exercise.arrival?.value.step && !step.showsWind && !step.beforeRunway)
}

/** Slower than that on the ground, the aircraft taxies. */
const TAXIING_KT = 40
/** Above the airfield, in feet: it has taken off. */
const FLOWN_FT = 50

/** What was said on the frequency. `passed`: false for a message of the pilot that was wrong or too early; step by step, it is `refused`. `lacking`: nothing wrong in it. `line`: -1 for an answer to another aircraft. */
type Heard = readonly { who: string; text: string; passed?: boolean; refused?: true; lacking?: true; line?: number }[]

/** The tower has given the runway in use, or the pilot has said the right one in a message of their own. */
function runwaySaid(s: Scenario, log: Heard): boolean {
  if (s.exercise.controlled) return weatherLines(s).length > 0 && hasWeather(s, log)
  const named = new RegExp(`\\b${s.runway}\\b`)
  return log.some((x) => x.who === 'pilot' && (x.passed !== false || x.lacking) && !x.refused && x.line !== -1 && named.test(x.text))
}

/** Would the circuit tell the runway in use to a pilot who has to find it? Before the take-off too: the weather gives it, for the pilot to read. */
export function circuitGivesRunway(s: Scenario, { route, flight, trail, log }: { route: Route; flight: FlightState; trail: readonly { altitudeFt: number }[]; log: Heard }): boolean {
  // The pilot asks for the ILS or the TACAN, and only one runway has it.
  if (s.instruments) return false
  if (runwaySaid(s, log)) return false
  if (!knowsRunway(s, route)) return true
  if (!s.exercise.ground || !flight.onGround || flight.speedKt >= TAXIING_KT) return false
  return !trail.some((x) => x.altitudeFt > s.world.elevationFt + FLOWN_FT)
}

/** A wingman hears what the tower tells the leader. */
const weatherLines = (s: Scenario): RadioLine[] => (s.leads ? weatherLines(s.leads) : Object.values(s.texts.steps).flatMap((x) => (x.radio ?? []).filter((line) => line.who === 'tower' && line.givesWeather)))

/**
 * Has the tower given the weather? `log`: what was said so far. An exercise where the tower never gives it hides
 * nothing: the wind is on the chart, or the pilot reads the weather in a message.
 */
export function hasWeather(s: Scenario, log: readonly { who: string; text: string }[]): boolean {
  const lines = weatherLines(s)
  return !lines.length || lines.some((line) => 'text' in line && log.some((x) => x.who === 'tower' && x.text === s.interpolate(line.text)))
}

/** Does the pilot read the approach chart now? Not in the circuit. */
export const readsChart = (s: Scenario, route: Route): boolean => stepAt(s, route, route.length - 1).chart === true

/** Does the intention of the pilot decide what follows this step? */
export const isFork = (s: Scenario, step: number) => typeof s.exercise.steps[step]!.next === 'object'

/** Another step takes the place of the present one, which never was. */
export const insteadOf = (s: Scenario, route: Route, named: string): Route => [...route.slice(0, -1), indexOf(s, named)]

/** The aircraft that was to land first is already down, or almost: the pilot has the usual step, with nobody to line up behind. */
export function withoutLander(s: Scenario, route: Route): Route {
  const { id } = stepAt(s, route, route.length - 1)
  const usual = Object.entries(s.exercise.landsFirst!.value.instead).find(([, x]) => x === id)![0]
  return [...route.slice(0, -1), s.exercise.steps.findIndex((x) => x.id === usual)]
}

/** The present step, once the aircraft that was its reason is gone. */
export const onceGone = (s: Scenario, route: Route, named: string): Route => [...route.slice(0, -1), s.exercise.steps.findIndex((x) => x.id === named)]

/** This step comes after the present one, whatever the data say of what follows it. */
export const thenGoTo = (s: Scenario, route: Route, named: string): Route => [...route, indexOf(s, named)]

/** The step that follows this one. Nothing: the exercise is over. `before`: the steps already gone through. */
export function stepAfter(s: Scenario, step: number, intent?: string, before: Route = []): number | undefined {
  const { id, next, ends, comeBack } = s.exercise.steps[step]!
  // The flight does not end where it leaves the airfield: it goes to the AWACS.
  if ((ends || comeBack) && s.handover && !s.mission && id !== s.exercise.handover!.value.call) return indexOf(s, s.exercise.handover!.value.step)
  if (ends || comeBack) return undefined
  if (s.handover && id === s.exercise.mission?.value.step) return indexOf(s, s.exercise.handover!.value.back)
  if (next === undefined) return step + 1 < s.exercise.steps.length ? step + 1 : undefined
  const named = typeof next === 'string' ? next : (next.byIntent[intent ?? otherwise(s, step, before) ?? ''] ?? next.byIntent[next.otherwise]!)
  const there = servesAcross(s, intent) && s.exercise.arrival?.value.points?.across?.[named]
  return indexOf(s, (s.wingmen && s.exercise.flights?.value.insteadAfter?.[id]?.[named]) || there || named)
}

/** What happens when the pilot announces nothing. If that would be wrong today: the first thing that is right. */
function otherwise(s: Scenario, step: number, before: Route): string | undefined {
  const { id, next } = s.exercise.steps[step]!
  const usual = typeof next === 'object' ? next.otherwise : undefined
  const intents = (texts: ExerciseTexts) => (texts.steps[id]?.radio ?? []).flatMap((x) => (x.who === 'pilot' ? choicesOf(x).map((c) => c.intent) : []))
  const today = intents(textsFor(s, before))
  return usual && intents(s.rawTexts).includes(usual) && !today.includes(usual) ? today[0] : usual
}

/** Does the exercise end there, wherever the aircraft is? */
export const endsHere = (s: Scenario, step: number): boolean => s.exercise.steps[step]!.ends === 'here'

/** Is this line left out, because of what the pilot has announced? */
export const isLeftOut = ({ unless = [] }: Pick<RadioLine, 'unless'>, intent?: string | null): boolean =>
  Boolean(intent) && [unless].flat().some((x) => x === intent || intent!.split(':').includes(x))

/**
 * The steps that a pilot may go through in this exercise, whatever they announce. With a tower, a pilot alone and a leader do not
 * go through the same ones: `wingmen` tells which of them, or the pilot of this flight when it is absent.
 */
export function reachable(s: Scenario, wingmen = Boolean(s.wingmen)): string[] {
  const { steps, arrival, only, controlled, flights, landsFirst } = s.exercise
  if (!only && !(controlled && flights)) return steps.map((x) => x.id)
  const points = arrival?.value.points
  const seen = new Set<string>()
  const visit = (named: string | undefined) => {
    const id = named && ((wingmen && flights?.value.instead[named]) || named)
    if (!id || seen.has(id)) return
    seen.add(id)
    const index = steps.findIndex((x) => x.id === id)
    const { next = steps[index + 1]?.id, ends, comeBack, needsClearance, ifPassed } = steps[index]!
    visit(points?.tower?.wait?.instead[id])
    if (wingmen) visit(points?.tower?.taken?.instead[id])
    visit(needsClearance?.instead)
    visit(landsFirst?.value.instead[id])
    if (!wingmen) visit(points?.tower?.queue?.instead[id])
    visit(ifPassed)
    const after = wingmen ? flights?.value.insteadAfter?.[id] : undefined
    if (!ends && !comeBack) (typeof next === 'object' ? Object.values(next.byIntent) : [next]).forEach((x) => visit((x && after?.[x]) || x))
  }
  visit(beginsAt(s))
  if (!s.leads) visit(s.exercise.mission?.value.step)
  if (!s.leads && wingmen) [s.exercise.handover?.value.step, s.exercise.handover?.value.back].forEach(visit)
  if (!only) visit((wingmen && flights?.value.first) || steps[0]!.id)
  return steps.map((x) => x.id).filter((id) => seen.has(id))
}

/** The exercise ends after this step, but the pilot may go on with this one. */
export function stepBack(s: Scenario, step: number): number | undefined {
  const { comeBack } = s.exercise.steps[step]!
  return comeBack ? indexOf(s, comeBack) : undefined
}

/** What the pilot announced for later. `kept`: what they had announced before a 360, which counts again after it. */
export interface Announced {
  intent?: string
  kept?: string
  /** They said it before its time: they may still announce something else where it is usual. */
  early?: true
}

/** The intention that asks for more time at this step, when the place may be taken. */
export function waitingIntent(s: Scenario, step: number): string | undefined {
  const { next } = s.exercise.steps[step]!
  return typeof next === 'object' ? next.whenBusy?.intent : undefined
}

/** The pilot announces this. A 360 does not change what they will do on the runway. */
export function announce({ intent, kept }: Announced, now: string, waits: string | undefined, early?: true): Announced {
  return { intent: now, kept: now === waits && intent !== now ? intent : kept, early }
}

/** What still counts after this step. It has been used by a fork, unless that fork was only about waiting, or keeps it. */
export function announcedAfter(s: Scenario, step: number, { intent, kept, early }: Announced): Announced {
  const { next } = s.exercise.steps[step]!
  if (typeof next !== 'object' || next.keeps) return { intent, kept, early }
  if (!next.whenBusy) return { intent: undefined, kept: undefined, early: undefined }
  return { intent: intent === next.whenBusy.intent ? kept : intent, kept: undefined, early }
}

/** Does the app leave out what this message may announce? */
const isRare = (line: PilotLine) => line.elements.some((x) => 'choices' in x && x.optional === 'rare')

/** What the pilot announces when the app talks for them: what they have already announced, if they have. `null`: they chose to announce nothing. */
export function usualIntent(line: PilotLine, intent?: string | null): string | null | undefined {
  if (intent === null) return null
  const choices = choicesOf(line)
  if (intent && intent === withoutChoice(line)) return intent
  const known = choices.find((x) => x.intent === intent)
  return known || !isRare(line) ? (known ?? choices[0])?.intent : null
}

/** What a message announces when it leaves its choices out. */
export const withoutChoice = (line: PilotLine) => line.elements.flatMap((x) => ('choices' in x && x.without) || [])[0]

/** Is what this message announces only a first word about it? */
export const isEarly = (line: PilotLine): true | undefined => line.elements.some((x) => 'choices' in x && x.early) || undefined

export const choicesOf = (line: PilotLine) => line.elements.flatMap((x) => ('choices' in x ? x.choices : []))

/** Each thing this message may announce, the usual one first. `null`: nothing. Empty: the pilot has no choice here. */
export const intentsOf = (line: PilotLine): (string | null)[] =>
  line.elements.flatMap((x) => {
    if (!('choices' in x)) return []
    const intents = x.choices.map((c) => c.intent)
    return x.optional === 'rare' ? [null, ...intents] : x.optional ? [...intents, null] : x.without ? [...intents, x.without] : intents
  })

const known = new WeakMap<Scenario, Map<string, Route>>()

/** This route, up to the end of the exercise, if the pilot announces nothing new. */
export function wholeRoute(s: Scenario, route: Route, { intent, kept }: Announced = {}): Route {
  const routes = known.get(s) ?? new Map<string, Route>()
  known.set(s, routes)
  const key = `${route.join()} ${intent} ${kept}`
  const found = routes.get(key)
  if (found) return found
  const whole = [...route]
  for (let step = route.at(-1)!; whole.length < LONGEST; whole.push(step)) {
    for (const line of textsFor(s, whole.slice(0, -1)).steps[s.exercise.steps[step]!.id]?.radio ?? []) {
      if (line.who === 'pilot' && !line.optional && !isLeftOut(line, intent)) intent = usualIntent(line, intent) ?? intent
    }
    const next = stepAfter(s, step, intent, whole)
    if (next === undefined) {
      routes.set(key, whole)
      return whole
    }
    ;({ intent, kept } = announcedAfter(s, step, { intent, kept }))
    step = next
  }
  throw new Error('The exercise never ends')
}

/** Number of the lap at each place of the route. A lap begins when a step comes back. */
export function laps(route: Route): number[] {
  const times = new Map<number, number>()
  let lap = 1
  return route.map((step) => {
    times.set(step, (times.get(step) ?? 0) + 1)
    lap = Math.max(lap, times.get(step)!)
    return lap
  })
}
