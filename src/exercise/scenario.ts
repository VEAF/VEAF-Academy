import { aircraft, airfields, exercises, exerciseTexts, maps } from '../data'
import type { Aircraft, Airfield, AirfieldMap, Exercise, ExerciseTexts, PhaseName, PilotLine, Wind } from '../data/schema'
import { turnRadius, type FlightState, type World } from '../sim/flight'
import { drawConditions, runwayIntoWind, type Conditions } from './conditions'
import { fromAxis, norm360, onAxis, project, type Axis, type Point } from '../sim/geo'

export interface Scenario {
  exercise: Exercise
  texts: ExerciseTexts
  aircraft: Aircraft
  airfield: Airfield
  map: AirfieldMap
  world: World
  /** Names of the runway in use, and of the same one from the other end. */
  runway: string
  otherRunway: string
  /** As a pilot hears it: magnetic. */
  wind: Wind
  /** The weather of this flight, when it was drawn. The pilot finds the runway from it. */
  conditions?: Conditions
  runwayLengthM: number
  /** +1 when the circuit is on the right of the runway in use, -1 on the left. */
  circuitSign: 1 | -1
  /** Same thing for the apron. */
  apronSign: 1 | -1
  patternAltitudeFt: number
  /** Distance between the runway and the downwind leg. */
  spacingM: number
  /** Replaces the {placeholders} of the texts with the values of the data files. */
  interpolate: (text: string) => string
}

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing data: ${what}`)
  return value
}

/** French typography: no line break inside a number, before its unit, or next to « » : ? ! */
const noBreak = (text: string) =>
  text.replace(/(\d) (?=\d{3}\b|ft\b|kt\b)/g, '$1\u00a0').replace(/ (?=[»:;?!])/g, '\u00a0').replace(/« /g, '«\u00a0')

/** A half turn at the speed of the downwind leg must fit between that leg and the runway, with this margin. */
const TURN_MARGIN = 1.1

const halfTurn = (plane: Aircraft) => 2 * turnRadius(plane.phases.downwind.value.speedKt, plane.bankDeg.value) * TURN_MARGIN

/** The two ends of a runway: thresholds, and true directions. */
function runwayEnds(field: Airfield): { name: string; axis: Axis; lengthM: number }[] {
  const ends = field.runway.value.ends
  const middle = { lat: (ends[0].lat + ends[1].lat) / 2, lon: (ends[0].lon + ends[1].lon) / 2 }
  const [a, b] = ends.map((x) => project(x.lat, x.lon, middle.lat, middle.lon)) as [Point, Point]
  return [[a, b], [b, a]].map(([threshold, far], i) => {
    const dx = far!.x - threshold!.x
    const dy = far!.y - threshold!.y
    const deg = norm360((Math.atan2(dx, dy) * 180) / Math.PI)
    return { name: ends[i]!.name, axis: { ...threshold!, deg }, lengthM: Math.hypot(dx, dy) }
  })
}

/** What the pilots call this flap setting, for an aircraft that names them. While they move, the next setting. */
export const flapsName = (plane: Aircraft, deg: number): string | undefined =>
  deg < 0.5 ? undefined : plane.flapLimits.value.find((x) => deg <= x.deg + 0.5)?.name

/** Magnetic direction of each end of the runway. */
export const runwayDirections = (field: Airfield) =>
  runwayEnds(field).map(({ name, axis }) => ({ name, deg: norm360(axis.deg - field.magneticVariationDeg.value) }))

/** `conditions` is the weather of this flight, for an exercise that draws it. */
export function buildScenario(
  exercise: Exercise,
  texts: ExerciseTexts,
  plane: Aircraft,
  field: Airfield,
  map: AirfieldMap,
  conditions?: Conditions,
): Scenario {
  const wind = must(conditions?.wind ?? exercise.wind?.value, `wind of ${exercise.id}`)
  const runwayName = exercise.runway ?? runwayIntoWind(runwayDirections(field), wind.fromDeg).name
  const ends = runwayEnds(field)
  const used = must(ends.find((e) => e.name === runwayName), `runway ${runwayName} at ${field.id}`)
  const otherName = must(ends.find((e) => e !== used), `other end of runway ${runwayName}`).name
  const runway = used.axis

  const circuitSide = must(field.circuits[runwayName], `circuit of runway ${runwayName}`).value.side
  const apron = field.apron.value
  const apronSide = apron.runway === runwayName ? apron.side : apron.side === 'left' ? 'right' : 'left'
  const variation = field.magneticVariationDeg.value
  const gear = plane.gear.value
  const patternAltitudeFt = Math.round((field.elevationFt.value + field.patternHeightFt.value) / 10) * 10

  const spacingM = Math.max(field.downwindSpacingM.value, halfTurn(plane))
  const windDeg = String(wind.fromDeg).padStart(3, '0')

  const values: Record<string, string> = {
    station: field.station,
    callsign: exercise.callsign.value.short,
    runway: runwayName,
    otherRunway: otherName,
    windDeg,
    side: circuitSide === 'right' ? 'droite' : 'gauche',
    otherSide: circuitSide === 'right' ? 'gauche' : 'droite',
    wind: `vent ${windDeg} degrés ${wind.kt} nœuds`,
    spacing: (spacingM / 1852).toFixed(1).replace('.', ','),
    pattern: patternAltitudeFt.toLocaleString('fr-FR').replace(/\s/g, ' '),
    rotate: String(plane.rotateKt.value),
    tower: field.towerMhz.value.toFixed(3).replace('.', ','),
    aircraft: plane.name,
    airfield: field.name,
  }
  for (const [name, phase] of Object.entries(plane.phases)) {
    values[`${name}.speed`] = String(phase.value.speedKt)
    values[`${name}.flaps`] = flapsName(plane, phase.value.flapsDeg) ?? String(phase.value.flapsDeg)
  }
  const limits = plane.flapLimits.value
  values['flaps.fullLimit'] = String(must(limits.at(-1), 'flap limits').maxKt)

  return {
    exercise,
    texts,
    aircraft: plane,
    airfield: field,
    map,
    runway: runwayName,
    otherRunway: otherName,
    wind,
    conditions,
    runwayLengthM: used.lengthM,
    circuitSign: circuitSide === 'right' ? 1 : -1,
    apronSign: apronSide === 'right' ? 1 : -1,
    patternAltitudeFt,
    spacingM,
    world: {
      runway,
      elevationFt: field.elevationFt.value,
      wind: { fromDeg: norm360(wind.fromDeg + variation), kt: wind.kt },
      performance: {
        rotateKt: plane.rotateKt.value,
        climbFpm: plane.climbFpm.value,
        stallCleanKt: plane.stallCleanKt.value,
        stallLandingKt: plane.stallLandingKt.value,
        flapLimits: limits,
        gearMaxKt: gear.type === 'retractable' ? gear.maxKt : undefined,
        bankDeg: plane.bankDeg.value,
      },
    },
    interpolate: (text) =>
      noBreak(text.replace(/\{([\w.]+)\}/g, (_, key: string) => must(values[key], `placeholder {${key}}`))),
  }
}

/** `conditions`: see `drawConditions`. Without them, an exercise that draws its weather has a light wind on the first runway. */
export function loadScenario(id: string, conditions?: Conditions): Scenario {
  const exercise = must(exercises[id], `exercise ${id}`)
  const field = must(airfields[exercise.airfield], `airfield ${exercise.airfield}`)
  return buildScenario(
    exercise,
    must(exerciseTexts[id], `texts of ${id}`),
    must(aircraft[exercise.aircraft], `aircraft ${exercise.aircraft}`),
    field,
    must(maps[field.map], `map ${field.map}`),
    conditions ?? (exercise.weather && steadyConditions(field)[0]),
  )
}

/** The exercise with a new weather, when it draws one. `random`: see `drawConditions`. */
export function newFlight(id: string, random: () => number): Scenario {
  const { weather, airfield } = must(exercises[id], `exercise ${id}`)
  if (!weather) return loadScenario(id)
  const runways = runwayDirections(must(airfields[airfield], `airfield ${airfield}`))
  return loadScenario(id, drawConditions(weather.value, runways.map((x) => x.deg), random))
}

/** An ordinary weather for each end of the runway, always the same: for the sounds, the sources and the tests. */
const steadyConditions = (field: Airfield): Conditions[] =>
  runwayDirections(field).map(({ deg }) => ({
    wind: { fromDeg: Math.round(deg) || 360, kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013,
  }))

/** The exercise with each runway it may use. */
export function everyRunway(id: string): Scenario[] {
  const exercise = must(exercises[id], `exercise ${id}`)
  if (!exercise.weather) return [loadScenario(id)]
  return steadyConditions(must(airfields[exercise.airfield], `airfield ${exercise.airfield}`)).map((x) => loadScenario(id, x))
}

/** The exercises, in the order of the list. */
export const exerciseIds = Object.values(exercises).toSorted((a, b) => a.order - b.order).map((x) => x.id)

/** Position in the circuit: `along` from the threshold, `out` from the centre line towards the circuit side. */
export function inCircuit(s: Scenario, p: Point): { along: number; out: number } {
  const { along, right } = onAxis(s.world.runway, p)
  return { along, out: right * s.circuitSign }
}

export const phaseOf = (s: Scenario, name: PhaseName) => s.aircraft.phases[name].value

export const magnetic = (s: Scenario, trueDeg: number) =>
  norm360(trueDeg - s.airfield.magneticVariationDeg.value)

/** Distance between the centre line and the holding point where the exercise starts. */
export const HOLDING_POINT_M = 75
const HOLDING_ALONG_M = 20
/** The exits cut the runway in that many equal parts. */
const EXITS = 6

/** The places of the ground the aircraft taxis to. A drawing, not a survey: see `ground` in the exercise. */
export function places(s: Scenario) {
  const { taxiwayM, parkingM } = s.exercise.ground?.value ?? { taxiwayM: 0, parkingM: 0 }
  const at = (along: number, out: number) => fromAxis(s.world.runway, along, out * s.apronSign)
  const middle = s.runwayLengthM / 2
  return {
    at,
    /** Where the exits of the runway are, from the threshold: the same ones for both directions. */
    exits: Array.from({ length: EXITS - 1 }, (_, i) => ((i + 1) * s.runwayLengthM) / EXITS),
    parking: at(middle, parkingM),
    parkingTurn: at(middle, taxiwayM),
    holdingPoint: at(HOLDING_ALONG_M, HOLDING_POINT_M),
    holdingTurn: at(HOLDING_ALONG_M, taxiwayM),
    otherEnd: at(s.runwayLengthM - HOLDING_ALONG_M, HOLDING_POINT_M),
    otherTurn: at(s.runwayLengthM - HOLDING_ALONG_M, taxiwayM),
  }
}

export function startState(s: Scenario): FlightState {
  const { runway, elevationFt } = s.world
  const takeoff = phaseOf(s, 'takeoff')
  const { parking, holdingPoint } = places(s)
  return {
    ...(s.exercise.ground ? parking : holdingPoint),
    t: 0,
    altitudeFt: elevationFt,
    headingDeg: norm360(runway.deg - 90 * s.apronSign),
    speedKt: 0,
    verticalFpm: 0,
    flapsDeg: takeoff.flapsDeg,
    gearDown: true,
    onGround: true,
  }
}

/** The labels of a pilot message, in order. With this intention, when the message announces one. `null`: with none, where the data allow it. */
export const wordsOf = (line: PilotLine, intent?: string | null): string[] =>
  line.elements.flatMap((e) => {
    if ('text' in e) return [e.text]
    return intent === null && e.optional ? [] : [(e.choices.find((x) => x.intent === intent) ?? e.choices[0]!).text]
  })

/** The exact words of a pilot message. */
export const sentence = (line: PilotLine, intent?: string | null) => wordsOf(line, intent).join(', ') + '.'
