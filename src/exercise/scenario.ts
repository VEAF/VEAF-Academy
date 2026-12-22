import { aircraft, airfields, exercises, exerciseTexts, maps } from '../data'
import type { Aircraft, Airfield, AirfieldMap, Exercise, ExerciseTexts, PhaseName, PilotLine } from '../data/schema'
import type { FlightState, World } from '../sim/flight'
import { fromAxis, norm360, onAxis, project, type Axis, type Point } from '../sim/geo'

export interface Scenario {
  exercise: Exercise
  texts: ExerciseTexts
  aircraft: Aircraft
  airfield: Airfield
  map: AirfieldMap
  world: World
  runwayLengthM: number
  /** +1 when the circuit is on the right of the runway in use, -1 on the left. */
  circuitSign: 1 | -1
  /** Same thing for the apron. */
  apronSign: 1 | -1
  patternAltitudeFt: number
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

export function buildScenario(
  exercise: Exercise,
  texts: ExerciseTexts,
  plane: Aircraft,
  field: Airfield,
  map: AirfieldMap,
): Scenario {
  const ends = field.runway.value.ends
  const used = must(ends.find((e) => e.name === exercise.runway), `runway ${exercise.runway} at ${field.id}`)
  const other = ends[0] === used ? ends[1] : ends[0]
  const middle = { lat: (used.lat + other.lat) / 2, lon: (used.lon + other.lon) / 2 }
  const threshold = project(used.lat, used.lon, middle.lat, middle.lon)
  const far = project(other.lat, other.lon, middle.lat, middle.lon)
  const dx = far.x - threshold.x
  const dy = far.y - threshold.y
  const runway: Axis = { ...threshold, deg: norm360((Math.atan2(dx, dy) * 180) / Math.PI) }

  const circuitSide = must(field.circuits[exercise.runway], `circuit of runway ${exercise.runway}`).value.side
  const apron = field.apron.value
  const apronSide = apron.runway === exercise.runway ? apron.side : apron.side === 'left' ? 'right' : 'left'
  const variation = field.magneticVariationDeg.value
  const wind = exercise.wind.value
  const gear = plane.gear.value
  const patternAltitudeFt = Math.round((field.elevationFt.value + field.patternHeightFt.value) / 100) * 100

  const values: Record<string, string> = {
    station: field.station,
    callsign: exercise.callsign.value.short,
    runway: exercise.runway,
    side: circuitSide === 'right' ? 'droite' : 'gauche',
    otherSide: circuitSide === 'right' ? 'gauche' : 'droite',
    wind: `vent ${String(wind.fromDeg).padStart(3, '0')} degrés ${wind.kt} nœuds`,
    pattern: patternAltitudeFt.toLocaleString('fr-FR').replace(/\s/g, ' '),
    rotate: String(plane.rotateKt.value),
    tower: field.towerMhz.value.toFixed(3).replace('.', ','),
    aircraft: plane.name,
    airfield: field.name,
  }
  for (const [name, phase] of Object.entries(plane.phases)) {
    values[`${name}.speed`] = String(phase.value.speedKt)
    values[`${name}.flaps`] = String(phase.value.flapsDeg)
  }
  const limits = plane.flapLimits.value
  values['flaps.fullLimit'] = String(must(limits.at(-1), 'flap limits').maxKt)

  return {
    exercise,
    texts,
    aircraft: plane,
    airfield: field,
    map,
    runwayLengthM: Math.hypot(dx, dy),
    circuitSign: circuitSide === 'right' ? 1 : -1,
    apronSign: apronSide === 'right' ? 1 : -1,
    patternAltitudeFt,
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

export function loadScenario(id: string): Scenario {
  const exercise = must(exercises[id], `exercise ${id}`)
  const field = must(airfields[exercise.airfield], `airfield ${exercise.airfield}`)
  return buildScenario(
    exercise,
    must(exerciseTexts[id], `texts of ${id}`),
    must(aircraft[exercise.aircraft], `aircraft ${exercise.aircraft}`),
    field,
    must(maps[field.map], `map ${field.map}`),
  )
}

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

export function startState(s: Scenario): FlightState {
  const { runway, elevationFt } = s.world
  const takeoff = phaseOf(s, 'takeoff')
  return {
    ...fromAxis(runway, 20, HOLDING_POINT_M * s.apronSign),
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

/** The exact words of a pilot message. */
export const sentence = (line: PilotLine) => line.elements.map((e) => e.text).join(', ') + '.'
