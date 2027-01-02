/**
 * From a scenario to a flight. All the chance is here, and it comes from a number: the same scenario and the same number give the
 * same flight. The engine still has none: `newFlight` gets its numbers from here.
 */
import { aircraft, airfields, exercises } from '../data'
import type { Exercise } from '../data/schema'
import { directions } from '../exercise/arrival'
import { everyWind, runwayIntoWind } from '../exercise/conditions'
import { exerciseIds, loadScenario, newFlight, planeNames, windRunways, wingmenOf, withMovements, type Flight, type Scenario, type Wishes } from '../exercise/scenario'
import { drawnFor } from '../journal/format'
import { norm360 } from '../sim/geo'
import { ui } from '../ui'
import { describeParam } from './describe'
import { fixed, isNumber, isRandom, LAST_NUMBER, names, refuse, Refused, takes, type Name, type Param, type ScenarioFile, type Values } from './format'

/** Numbers from 0 to 1, 1 excluded, always the same ones for the same words. */
export function numbersOf(words: string): () => number {
  let state = 0x811c9dc5
  for (const c of words) state = Math.imul(state ^ c.codePointAt(0)!, 0x01000193) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let x = Math.imul(state ^ (state >>> 15), state | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32
  }
}
/** `random`: from 0 to 1, 1 excluded. */
export const newNumber = (random: () => number): number => 1 + Math.floor(random() * LAST_NUMBER)

/** A flight that the app has: what decides of its exercise, and what this exercise can do. */
export interface Kind extends Pick<Values, 'aircraft' | 'flight' | 'airfield' | 'controlled' | 'wingmen' | 'role'> {
  exercise: string
  /** Somebody else may be there. */
  others: boolean
  /** They may make mistakes: who puts them right. */
  mistakes?: 'pilot' | 'tower'
  /** The pilot may ask for the reporting points. With a controller, or with mountains around, there is no choice. */
  points: boolean
  alwaysPoints: boolean
  /** A departure may go on to the AWACS, and an arrival may come back from it, with two radios. */
  handover: boolean
  /** Where an arrival may come back from a mission. Empty: it may not. */
  mission: readonly Values['from'][]
}
/** In this order, each one drawn among what the ones before leave. */
export const kindNames = ['aircraft', 'flight', 'airfield', 'controlled', 'wingmen', 'role'] as const
type KindName = (typeof kindNames)[number]

function kindsOf(id: string): Kind[] {
  const exercise = exercises[id]!
  const { airfield, station, follows, ils, tacan, arrival, only, traffic, landsFirst, mission, handover } = exercise
  const tower = arrival?.value.points?.tower
  const shared = {
    exercise: id, airfield, controlled: exercise.controlled || station !== undefined, role: follows ? 'wingman' as const : 'leader' as const,
    others: Boolean(traffic ?? landsFirst ?? tower?.wait), mistakes: traffic ? 'pilot' as const : landsFirst ? 'tower' as const : undefined, points: Boolean(arrival?.value.points && !tower && !arrival.value.points.always), alwaysPoints: Boolean(tower ?? arrival?.value.points?.always),
  }
  return exercise.aircraft.flatMap((plane) => {
    const kind = (flight: Kind['flight'], wingmen: Kind['wingmen']): Kind => ({ ...shared, aircraft: plane, flight, wingmen, handover: Boolean(handover && !follows && wingmen && (flight === 'departure' || (flight === 'arrival' && mission))), mission: (flight === 'arrival' && !follows && mission?.value.from) || [] })
    if (ils) return [kind('ils', 0)]
    if (tacan) return [kind('tacan', 0)]
    const flown = wingmenOf(exercise, aircraft[plane]!)
    const all = follows ? flown : [0 as const, ...flown]
    return [
      ...(only ? [] : all.map((x) => kind('departure', x))),
      // A flight of several always leaves.
      ...(only || follows ? [] : [kind('circuit', 0)]),
      ...(arrival ? all.map((x) => kind('arrival', x)) : []),
    ]
  })
}
/** Everything that the app can fly. */
export const everyKind: readonly Kind[] = exerciseIds.flatMap(kindsOf)

// --- The weather --------------------------------------------------------------------------------------

export type WeatherName = 'windFromDeg' | 'windKt' | 'temperatureC' | 'qnhHpa'
const range = ([min, max]: readonly [number, number]) => Array.from({ length: max - min + 1 }, (_, i) => min + i)
const unique = <T>(items: T[]) => [...new Set(items)]

/** Every weather that this exercise may draw. A list with nothing: the exercise decides, and nobody chooses. */
function weatherOf({ airfield, weather, wind, qnhHpa, arrival }: Exercise): Record<WeatherName, number[]> & { runwayOf: (fromDeg: number) => string | undefined } {
  const field = airfields[airfield]!
  const drawn = wind && 'stepDeg' in wind.value ? wind.value : undefined
  const ends = windRunways(field)
  const degs = ends.map((x) => x.deg)
  // Elsewhere, the runway comes from the point where the aircraft comes in, which brings its wind, or gives one of two runways side by side.
  const byWind = !arrival?.value.points?.tower?.gates.some((x) => x.wind || (x.runway && field.parallelRunway))
  const runwayOf = (fromDeg: number) => (byWind ? runwayIntoWind(ends, fromDeg).name : undefined)
  if (weather) {
    const { offRunwayDeg, windKt, temperatureC, qnhHpa } = weather.value
    return { windFromDeg: unique(degs.flatMap((deg) => range([-offRunwayDeg, offRunwayDeg]).map((off) => norm360(Math.round(deg + off)) || 360))), windKt: range(windKt), temperatureC: range(temperatureC), qnhHpa: range(qnhHpa), runwayOf }
  }
  return {
    windFromDeg: drawn ? unique(everyWind(drawn, degs).map((x) => x.fromDeg)) : [],
    windKt: drawn ? range(drawn.windKt) : [],
    temperatureC: [],
    qnhHpa: qnhHpa ? range(qnhHpa.value.drawn) : [],
    runwayOf,
  }
}
const weathers = Object.fromEntries(exerciseIds.map((id) => [id, weatherOf(exercises[id]!)]))

/** The directions of the wind that this scenario takes, for the runway that it wants. */
const windsFor = (file: ScenarioFile, { windFromDeg, runwayOf }: (typeof weathers)[string]) =>
  windFromDeg.filter((x) => takes(file.windFromDeg, x) && (isRandom(file.runway) || takes(file.runway, runwayOf(x) ?? '')))

// --- What a scenario leaves --------------------------------------------------------------------------

/** What the scenario promises, one by one. What it does not ask for takes everything. */
const promises: Partial<Record<Name, (file: ScenarioFile, kind: Kind) => boolean>> = {
  ...Object.fromEntries(kindNames.map((name) => [name, (file: ScenarioFile, kind: Kind) => takes(file[name] as Param<unknown>, kind[name])])),
  others: ({ others }, kind) => takes(others, 'none') || kind.others,
  // An arrival has two radios only when it comes back from a mission.
  handover: ({ handover, mission, from }, kind) => takes(handover, false) || (kind.handover && (kind.flight !== 'arrival' || (mission !== undefined && takes(mission, true) && kind.mission.some((x) => takes(from, x))))),
  mission: ({ mission, from }, kind) => takes(mission, false) || kind.mission.some((x) => takes(from, x)),
  runway: (file, { exercise }) => isRandom(file.runway) || windsFor({ ...file, windFromDeg: undefined }, weathers[exercise]!).length > 0,
  windFromDeg: (file, { exercise }) => isRandom(file.windFromDeg) || windsFor(file, weathers[exercise]!).length > 0,
  ...Object.fromEntries((['windKt', 'temperatureC', 'qnhHpa'] as const).map((name) => [name, (file: ScenarioFile, { exercise }: Kind) => isRandom(file[name]) || weathers[exercise]![name].some((x) => takes(file[name], x))])),
}
const promised = Object.keys(promises) as Name[]
/** These ones only matter in some flights. In a scenario where no flight has them, they are a mistake of the author. */
const useful: Partial<Record<Name, (file: ScenarioFile, kind: Kind) => boolean>> = {
  from: (_, { flight }) => flight === 'arrival',
  together: ({ together }, { flight, wingmen }) => fixed(together) === false || (flight === 'departure' && wingmen === 1),
  mistakes: ({ mistakes }, kind) => fixed(mistakes) === false || kind.others,
  radio: ({ radio }, kind) => fixed(radio) === false || kind.role === 'leader',
  points: ({ points }, kind) => fixed(points) === false || kind.points || kind.controlled || kind.alwaysPoints,
}

const own = (file: ScenarioFile, pilot: Pilot): ScenarioFile => ({ ...file, aircraft: file.aircraft ?? pilot.aircraft, callsign: file.callsign ?? pilot.callsign })
/** Every flight that keeps the promises of the scenario. None: the scenario is refused, with the first choice that leaves nothing. */
function kindsFor(file: ScenarioFile): Kind[] {
  let left = [...everyKind]
  const before: Name[] = []
  const said = (name: Name) => `«\u00a0${ui.scenario.names[name]}\u00a0: ${describeParam(name, file[name])}\u00a0»`
  for (const name of promised) {
    if (isRandom(file[name])) continue
    const next = left.filter((kind) => promises[name]!(file, kind))
    if (!next.length) {
      const alone = everyKind.filter((kind) => promises[name]!(file, kind))
      if (!alone.length) return refuse('nowhere', { choice: said(name) })
      // One of the choices before is often enough to explain it. Otherwise, it is all of them together.
      const one = before.find((x) => !alone.some((kind) => promises[x]!(file, kind)))
      return refuse('impossible', { choice: said(name), others: (one ? [one] : before).map(said).join(', ') })
    }
    left = next
    before.push(name)
  }
  for (const [name, isUseful] of Object.entries(useful) as [Name, NonNullable<(typeof useful)[Name]>][]) {
    if (!isRandom(file[name]) && !left.some((kind) => isUseful(file, kind))) refuse('useless', { choice: said(name) })
  }
  return left
}
/** Throws `Refused` for a scenario that no draw can make. */
export const checkScenario = (file: ScenarioFile, pilot: Pilot): void => void kindsFor(own(file, pilot))

/** The runways that a scenario may ask for: a wind gives them. */
export const runwaysToAsk: string[] = unique(Object.values(weathers).flatMap(({ windFromDeg, runwayOf }) => windFromDeg.flatMap((x) => runwayOf(x) ?? [])))
/** The weather that the other choices leave, from the smallest: for who writes a scenario. Nothing: the other choices do not go together. */
export function weatherLeft(file: ScenarioFile, name: WeatherName, pilot: Pilot): number[] {
  const others = { ...file, [name]: undefined }
  try {
    return unique(kindsFor(own(others, pilot)).flatMap(({ exercise }) => (name === 'windFromDeg' ? windsFor(others, weathers[exercise]!) : weathers[exercise]![name]))).sort((a, b) => a - b)
  } catch (error) {
    if (error instanceof Refused) return []
    throw error
  }
}

/** What the pilot may still choose, once the ones before it are chosen. */
export function valuesFor<N extends KindName>(file: ScenarioFile, name: N): Values[N][] {
  const before = kindNames.slice(0, kindNames.indexOf(name))
  return unique(everyKind.filter((kind) => before.every((x) => takes(file[x] as Param<unknown>, kind[x]))).map((x) => x[name] as unknown as Values[N]))
}
/** The flights that these choices leave, whatever the other ones. */
export const kindsLeft = (file: ScenarioFile): Kind[] => everyKind.filter((kind) => kindNames.every((x) => takes(file[x] as Param<unknown>, kind[x])))

/** The choices that change something in one of these flights at least. The others are not worth a word. */
export function namesThatCount(kinds: readonly Kind[]): Name[] {
  const some = (is: (kind: Kind) => boolean) => kinds.some(is)
  const hasWeather = (name: WeatherName) => some(({ exercise }) => weathers[exercise]![name].length > 0)
  const counts: Record<Name, boolean> = {
    aircraft: true, callsign: true, flight: true, airfield: true, controlled: true, wingmen: true,
    role: some((x) => x.wingmen > 0),
    together: some((x) => x.flight === 'departure' && x.wingmen === 1),
    from: some((x) => x.flight === 'arrival'),
    mission: some((x) => x.mission.length > 0),
    radio: some((x) => x.role === 'leader'),
    handover: some((x) => x.handover),
    points: some((x) => x.points),
    others: some((x) => x.others),
    mistakes: some((x) => x.others),
    runway: some(({ exercise }) => weathers[exercise]!.windFromDeg.some((x) => weathers[exercise]!.runwayOf(x) !== undefined)),
    windFromDeg: hasWeather('windFromDeg'), windKt: hasWeather('windKt'), temperatureC: hasWeather('temperatureC'), qnhHpa: hasWeather('qnhHpa'),
  }
  return names.filter((x) => counts[x])
}

// --- The draw ----------------------------------------------------------------------------------------

export interface Pilot {
  aircraft: string
  callsign: string
}
export interface Drawn {
  scenario: Scenario
  kind: Kind
  /** The one that was drawn, with the aircraft and the callsign of the pilot: with the number, it is the same flight anywhere. */
  file: ScenarioFile
  number: number
}

/**
 * `steps`: step by step, where the flight stops to listen to the others. It changes nothing to the situation. `alone`: without those who
 * come and go, for who only looks at the choices: they take half a second to draw.
 */
export function drawScenario(from: ScenarioFile, number: number, pilot: Pilot, { steps, alone }: { steps: boolean; alone?: boolean }): Drawn {
  if (!isNumber(number)) refuse('number', { last: LAST_NUMBER })
  const file = own(from, pilot)
  // Each choice has its own numbers: a choice added one day to this format changes none of the others.
  const pick = <T>(name: string, items: readonly T[]): T => items[Math.floor(numbersOf(`${number} ${name}`)() * items.length)]!
  let left = kindsFor(file)
  for (const name of kindNames) {
    const value = pick(name, unique(left.map((x) => x[name])))
    left = left.filter((x) => x[name] === value)
  }
  const kind = left[0]!
  const { exercise: id } = kind
  const start = kind.flight === 'arrival' || kind.flight === 'ils' || kind.flight === 'tacan' ? 'arrival' : 'parking'
  const among = <N extends Name>(name: N, all: readonly Values[N][]): Values[N] => pick(name, all.filter((x) => takes(file[name] as Param<Values[N]>, x)))
  const either = (name: 'together' | 'points' | 'mistakes') => among(name, [false, true])
  const follows = exercises[id]!.follows !== undefined
  const mistakes = either('mistakes')
  const ways = kind.mission.filter((x) => takes(file.from, x))
  const mission = file.mission !== undefined && ways.length > 0 && among('mission', fixed(file.handover) === true ? [true] : [false, true])
  const wishes: Wishes = {
    start,
    // What is left to chance here is drawn by the exercise, with its own odds.
    from: isRandom(file.from) ? 'any' : among('from', mission ? ways : directions),
    ...(mission && { mission }),
    traffic: isRandom(file.others) ? 'any' : among('others', kind.others ? ['none', 'some'] : ['none']),
    slips: mistakes,
    // The last wingman answers nobody: their leader does.
    stops: steps && mistakes && !follows,
    points: either('points'),
    wingmen: kind.wingmen,
    together: either('together'),
    callsign: { name: among('callsign', planeNames.map((x) => x.short)) },
    aircraft: kind.aircraft,
  }
  const drawn = newFlight(id, numbersOf(`${number} flight`), wishes)
  const weather = weatherFor(file, drawn, id, pick)
  const usual = Object.keys(weather).length ? changed(drawn, weather) : drawn
  // Once the weather is known: it gives the runway that they use.
  const { conditions, flight } = drawnFor(usual)
  const busy = alone ? usual : withMovements(id, conditions, flight, wishes.traffic, numbersOf(`${number} movements`))
  const quiet = steps && follows && mistakes ? changed(busy, { slips: undefined, firstSlips: undefined }) : busy
  // Step by step, the radio is always right. Drawn last: it changes nothing else.
  const handover = !steps && kind.handover && (start === 'parking' || mission) && file.handover !== undefined && among('handover', [false, true])
  // With two radios, there is no frequency to set.
  const radio = !steps && !follows && !handover && file.radio !== undefined && among('radio', [false, true])
  const scenario = radio || handover ? changed(quiet, { ...(radio && { radio }), ...(handover && { handover }) }) : quiet
  made.set(scenario, { file, number })
  return { scenario, kind, file, number }
}

type Changes = Partial<Record<WeatherName, number>> & { slips?: undefined; firstSlips?: undefined; radio?: true; handover?: true }
/** Only what the scenario asks for. The rest stays as the exercise drew it. */
function weatherFor(file: ScenarioFile, { wind }: Scenario, id: string, pick: <T>(name: string, items: readonly T[]) => T): Changes {
  const weather = weathers[id]!
  const asked: Changes = {}
  if (!isRandom(file.windFromDeg) || !isRandom(file.runway)) {
    const winds = windsFor(file, weather)
    asked.windFromDeg = winds.includes(wind.fromDeg) ? wind.fromDeg : pick('windFromDeg', winds)
  }
  for (const name of ['windKt', 'temperatureC', 'qnhHpa'] as const) if (!isRandom(file[name])) asked[name] = pick(name, weather[name].filter((x) => takes(file[name], x)))
  return asked
}
function changed(s: Scenario, { windFromDeg, windKt, temperatureC, qnhHpa, ...rest }: Changes): Scenario {
  const { exercise, conditions, flight } = drawnFor(s)
  const wind = { fromDeg: windFromDeg ?? s.wind.fromDeg, kt: windKt ?? s.wind.kt }
  const weather = conditions && {
    wind, qnhHpa: qnhHpa ?? conditions.qnhHpa, temperatureC: temperatureC ?? conditions.temperatureC,
    // As far below the temperature as it was drawn.
    dewPointC: conditions.dewPointC + (temperatureC ?? conditions.temperatureC) - conditions.temperatureC,
  }
  const now: Flight = { ...flight, wind, qnhHpa: qnhHpa ?? flight.qnhHpa, ...rest }
  return loadScenario(exercise, weather, now)
}

/** Where each flight comes from, for its journal: the screens of the flight have nothing to pass along. */
const made = new WeakMap<Scenario, Pick<Drawn, 'file' | 'number'>>()
export const drawOf = (s: Scenario): Pick<Drawn, 'file' | 'number'> | undefined => made.get(s)
