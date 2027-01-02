import { aircraft, airfields, callsigns, exercises, exerciseTexts, maps, radio } from '../data'
import { briefingValues } from './briefing'
import type { Aircraft, Airfield, AirfieldMap, Direction, DrawnWind, Exercise, ExerciseTexts, Need, PhaseName, PilotLine, RadioLine, TowerSlipKind, Trait, Wind } from '../data/schema'
import { arrivalState, bearings, directionOf, directions } from './arrival'
import { waysOut } from './compass'
import { approachChart, pointsFor, type ApproachChart, type Served } from './chart'
import { bankFor, groundVelocity, headingForTrack, turnRadius, type FlightState, type Orders, type World } from '../sim/flight'
import { towerSlipKinds } from '../data/schema'
import { drawConditions, drawWhole, drawWind, everyWind, otherQnh, runwayIntoWind, type Conditions } from './conditions'
import { ilsApproach, ilsSides, type IlsApproach, type IlsSide } from './ils'
import { slopeHeightFt } from './slope'
import { dmeOnSlope, tacanApproach, type TacanApproach } from './tacan'
import { drawPassing } from './passing'
import { drawMovements } from './programme'
import { participantsOf, whoIs, type Participant } from './participants'
import { cosDeg, fromAxis, NM_TO_M, norm360, onAxis, project, type Axis, type Point } from '../sim/geo'

/** What changes from one flight to the next, besides the weather. */
export interface Flight {
  /** Where the exercise begins. */
  start: 'parking' | 'arrival'
  /** Where an arrival comes from. Absent: straight on from the runway, as after a departure. */
  from?: Direction
  /** False: the pilot finds the runway without the weather. */
  weatherKnown: boolean
  /** The other aircraft. Nobody: empty. */
  others: Other[]
  /** What the others fly. Absent, or not accepted by the exercise: the first type of its list. */
  theirs?: string
  /** What the pilot chose. Absent, or not accepted by the exercise: the default one. */
  callsign?: ChosenCallsign
  aircraft?: string
  /** The mistakes of the others. Absent: they make none, and the pilot has nobody to answer. */
  slips?: Slips
  /** Step by step: the flight stops after what the others say, for the pilot to answer or not. Absent, as in older journals: it goes on. */
  stops?: boolean
  helicopter?: Helicopter
  /** By the reporting points of the chart, for an airfield that has them. */
  points?: boolean
  /** With a tower: the reporting point of a departure. An arrival goes by the one of its direction. */
  gate?: string
  /** The tower makes the pilot wait above that point. */
  waits?: boolean
  /** The place is taken when the flight of the pilot is at the initial point: the tower sends it around. */
  taken?: boolean
  /** With a tower: the name of who lands before the pilot. A departure lines up behind it. An arrival waits for it, or finds it in the circuit. */
  first?: string
  /** Its mistakes, which the tower puts right. Absent: it makes none. */
  firstSlips?: TowerSlips
  /** It comes from there, from out of the zone. Absent, as in older journals: it has taken off from the runway where it lands. */
  firstFrom?: Direction
  /** Somebody on the runway beside the one of the pilot. Absent, as in older journals: nobody. */
  beside?: Beside
  /** More aircraft before a pilot who is alone. Absent, as in older journals: one at most, and the runway is free in time. */
  queue?: Queue
  /** Who comes and goes during the whole flight. Absent, as in older journals: nobody does, and `others` fly laps without an end. */
  movements?: Movement[]
  /** One of them says the runway in use before the pilot has to know it. */
  heardRunway?: true
  /** For an exercise that draws it. Absent: a light wind on the first runway. */
  wind?: Wind
  /** With a tower that gives it. Absent: the usual one of the exercise. */
  qnhHpa?: number
  /** How many aircraft follow the pilot. */
  wingmen?: Wingmen
  /** Two aircraft take off at the same time. Otherwise, one after the other. */
  together?: boolean
  /** For an approach by the ILS: the side of the runway line where it begins. */
  ilsSide?: IlsSide
  /** An arrival that begins before, on the frequency of the AWACS: see `mission` in the data. Absent, as in older journals: an ordinary one. */
  mission?: true
  /** In real time, the pilot sets the frequency before they call. Absent, as in older journals: the radio is already on the right one. */
  radio?: true
  /** With two radios, the leader takes the flight to the AWACS after a departure, or back from it with `mission`: see `handover` in the data. Absent, as in older journals: the flight ends when it leaves, and an arrival has one radio. */
  handover?: true
  /** Never drawn: on the other one of two runways side by side. See `Scenario.across`. */
  across?: true
}

/** The pilot is alone, or leads a flight of two or four. */
export const wingmenCounts = [0, 1, 3] as const
export type Wingmen = (typeof wingmenCounts)[number]

/** Who flies on the runway beside. `t`: second when its flight begins, before the first one. `from`: where it comes from. Absent: it takes off. */
export interface Beside {
  callsign: Callsign
  t: number
  from?: Direction
  aircraft?: string
}

/**
 * Who uses the runway just before the pilot. `departs`: takes off from it. With an arrival that waits for who lands first: `leads` lands
 * before that one, and `close`: that one is still on the runway when the pilot is on their final.
 */
export interface Queue {
  departs?: { callsign: Callsign; aircraft: string }
  leads?: { callsign: Callsign; aircraft: string; from: Direction }
  close?: true
}

/** A helicopter that comes to the parking. `t`: second when it appears. `offDeg`: from the perpendicular of the runway. */
export interface Helicopter {
  callsign: Callsign
  t: number
  offDeg: number
}

/** What was drawn about the mistakes of the others: see `slips.ts`. */
export interface Slips {
  /** For each call of the aircraft that flies laps, in turn. The mistake is only made when it can be. */
  calls: { runway: boolean; turn: boolean }[]
  /**
   * Somebody who comes only to make a mistake, once. `takeoff` and `landing`: on the final while the pilot is on the
   * runway. `holding`: lines up while the pilot is on the final.
   */
  visitor?: { callsign: Callsign; when: 'takeoff' | 'landing' | 'holding'; /** What it flies. Absent: the same as the others. */ aircraft?: string; /** With `holding`: it goes on the runway whatever the pilot says. Never drawn: only a lesson asks for it. */ deaf?: true; /** It is on its way from the first second. Absent, as in older journals: `takeoff` and `landing` appear on the final. */ far?: true }
}

/** For each exchange with the tower, the mistake of the aircraft that lands first, if any: see `corrections.ts`. */
export type TowerSlips = Partial<Record<LanderCall, TowerSlipKind>>
export const landerCalls = ['ready', 'airborne', 'downwind', 'base', 'final'] as const
export type LanderCall = (typeof landerCalls)[number]

/** A name of `callsigns.json`. */
export interface ChosenCallsign {
  name: string
}

export interface Callsign {
  short: string
  spoken: string
}

/** Another aircraft of the circuit, as it is drawn. It never stops, and does not see the pilot. */
export interface Other {
  callsign: Callsign
  /** When the exercise begins, it is this long before one of its calls, in seconds. */
  before: { call: number; s: number }
}

/**
 * Another aircraft, or a patrol, that comes and goes. It takes off from the parking, or comes from out of the zone, and it ends its flight the
 * same way. Drawn for the whole flight, and flown in advance: see `programme.ts`.
 */
export interface Movement {
  callsign: Callsign
  aircraft: string
  /** Second of the exercise when it begins to move. Less than zero: it was there before the pilot. */
  t: number
  /** Where it comes from. Absent: the parking. */
  from?: Direction
  /** Touches before it lands or leaves. */
  laps: number
  then: 'lands' | 'leaves'
  wingmen?: Wingmen
  /** Its first place on the parking, counted from the one of the pilot. */
  stand: number
  /** With a tower: `t` counts from the moment when the pilot has left the runway for good. Nobody makes them hurry, nor wait without a word. */
  after?: true
}

const QUIET: Flight = { start: 'parking', weatherKnown: true, others: [] }

export interface Scenario {
  exercise: Exercise
  texts: ExerciseTexts
  /** Before the choices of today are sorted out for the pilot. The others have their own. */
  rawTexts: ExerciseTexts
  aircraft: Aircraft
  /** Of the pilot, and of their flight when they lead one. */
  callsign: Callsign
  airfield: Airfield
  map: AirfieldMap
  world: World
  /** Names of the runway in use, and of the same one from the other end. */
  runway: string
  otherRunway: string
  /** The runway beside the one in use, seen in the same direction: what to put in the place of the same fields to measure on it. */
  parallel?: Strip
  /** Where the aircraft park, when it is beside the other runway. */
  apronAt?: Point
  /** Of another aircraft: how many places there are on the parking between its own one and the one of the pilot. */
  stand?: number
  /** The same flight, on the runway where it comes back to land, when it did not take off from that one. See `scenarioAt`. */
  landing?: Scenario
  /**
   * Without a tower, where two runways are side by side: the same flight on the other one, for a pilot who comes in by a point that
   * serves it. See `scenarioAt`.
   */
  across?: Scenario
  /** In that one: the flight as it was drawn. The others are there, on their own runway: nobody waits for them, and they wait for nobody. */
  apart?: Scenario
  /** As a pilot hears it: magnetic. */
  wind: Wind
  /** The one that the tower gives. */
  qnhHpa?: number
  /** The weather of this flight, when it was drawn. The pilot finds the runway from it. */
  conditions?: Conditions
  /** The same flight in the aircraft of the others, when it is not the one of the pilot. */
  theirs?: Scenario
  start: Flight['start']
  /**
   * The flight comes back from a mission. Its seconds before zero are spent with the AWACS: at zero, it is where an ordinary
   * arrival begins, so everything after it is the same.
   */
  mission?: { startS: number }
  /** In real time, the pilot sets the frequency themselves. */
  radio?: true
  /** In real time, the leader takes the flight to the AWACS after a departure, or back from it after a mission. */
  handover?: true
  /** Where an arrival begins. Later, only the place of the aircraft counts. */
  from: Direction
  weatherKnown: boolean
  /** The weather or somebody else gives the runway in use. */
  runwayKnown: boolean
  /** Nobody has the weather: one of those who come and go soon says the runway in use. */
  heardRunway?: true
  /** When nothing gives it: the texts once the pilot has seen the windsock. */
  textsOnceSeen?: ExerciseTexts
  /** Everybody else, whatever they come for: see `participants.ts`. */
  others: readonly Participant[]
  /** The mistakes drawn for their calls. Absent: they make none, and the pilot has nobody to answer. */
  slips?: Pick<Slips, 'calls'>
  /** See `Flight`. */
  stops?: boolean
  runwayLengthM: number
  /** Absent from the data of some airfields. */
  zone?: { corners: (Point & { high?: true })[]; ceilingFt: number }
  /** Highest altitude of the arrivals and departures. */
  transitMaxFt?: number
  /** From the initial point to the threshold. */
  initialM: number
  /** To look at the airfield: MSL. */
  overheadFt?: number
  /** Where an arrival begins: above the control zone, or at the altitude of the ILS approach. */
  arrivalFt?: number
  /** The pilot comes for an approach by the ILS. */
  ils?: IlsApproach
  tacan?: TacanApproach
  /** An approach by one of these two: alone, from the air, without a circuit. */
  instruments?: true
  chart?: ApproachChart
  /** The pilot arrives and leaves by the reporting points of the chart. */
  points: boolean
  /** With a tower: the reporting point of this flight. */
  gate?: ApproachChart['points'][number]
  /** For an arrival that lands without a break: the point of that side where the downwind leg begins. It may be the same one. */
  downwindGate?: ApproachChart['points'][number]
  /**
   * What the tower does with an arrival that is not the first one. `waits`: above the reporting point. `around`: its flight comes for a
   * break and finds the place taken, so it flies over the circuit once. Absent: the pilot goes straight in.
   */
  sequence?: 'waits' | 'around'
  /** The pilot is in a line: see `Queue`. `close`: the aircraft before them leaves the runway late. */
  queued?: 'usual' | 'close'
  /** Only to measure a flight that waits, see `lander.ts`: the tower lets it go in at this second. */
  entersT?: number
  wingmen: Wingmen
  /** The pilot flies the last wingman: the flight of the leader, that the app flies. See `follow.ts`. */
  leads?: Scenario
  /** In that flight: the number of the wingman that the pilot flies. */
  seat?: number
  /** The two aircraft of the flight take off at the same time. */
  together: boolean
  /** +1 when the circuit is on the right of the runway in use, -1 on the left. */
  circuitSign: 1 | -1
  /** Same thing for the apron. */
  apronSign: 1 | -1
  patternAltitudeFt: number
  /** Distance between the runway and the downwind leg. */
  spacingM: number
  /** Replaces the {placeholders} of the texts with the values of the data files. */
  interpolate: (text: string) => string
  /** The same, with other values for some of them. */
  fill: (text: string, others: Record<string, string>) => string
}

/** The frequency of the AWACS, in `Orders.tuned`. Any other value is the airfield that has the frequency. */
export const MAGIC = 'magic'
/** What the radio shows when a flight begins: nobody is there. In `Orders.tuned`, a frequency that is nobody's is written like this, in MHz. */
export const QUIET_MHZ = radio.startMhz.value.toFixed(3)
/** A frequency as a pilot says it. */
const mhzSaid = (mhz: number) => (Number.isInteger(mhz) ? `${mhz}.0` : String(mhz)).replace('.', ' décimale ')
const mhzShown = (mhz: number) => mhz.toFixed(3).replace('.', ',')

/** The words of a flight that comes back from a mission. The other frequency is one of another airfield. */
function missionValues({ mission }: Exercise, field: Airfield): Record<string, string> {
  if (!mission) return {}
  const own = field.towerMhz.value
  const other = Object.values(airfields).map((x) => x.towerMhz.value).find((x) => x !== own)!
  return { magic: mission.value.station, magicMhz: mhzShown(mission.value.mhz), fieldMhz: mhzSaid(own), otherMhz: mhzSaid(other), otherMhzShown: mhzShown(other) }
}

/** The words of a flight that goes to the AWACS, or comes back. A preset is said with the letter of its radio. */
function handoverValues(exercise: Exercise, field: Pick<Airfield, 'station'>, back: boolean): Record<string, string> {
  if (!exercise.handover) return {}
  const { station, uhf, vhf, level, zone } = exercise.handover.value
  return { magic: station, magicPreset: `Uniform ${uhf.magic}`, fieldPreset: `Victor ${vhf.field}`, flightAtField: `Uniform ${uhf.flight}`, flightWithMagic: `Victor ${vhf.flight}`, level, zone, ...nextFrequency({ exercise, airfield: field }, back) }
}
/** What changes with the way: who is next, and the two frequencies of the flight. `back`: to the airfield. */
export function nextFrequency({ exercise: { handover }, airfield }: { exercise: Exercise; airfield: Pick<Airfield, 'station'> }, back: boolean): Record<string, string> {
  const { station, uhf, vhf } = handover!.value
  const [atField, withMagic] = [`Uniform ${uhf.flight}`, `Victor ${vhf.flight}`]
  return back
    ? { next: airfield.station, nextPreset: `Victor ${vhf.field}`, flightBefore: withMagic, flightAfter: atField, flightRadio: 'UHF' }
    : { next: station, nextPreset: `Uniform ${uhf.magic}`, flightBefore: atField, flightAfter: withMagic, flightRadio: 'VHF' }
}
/** Does the leader take this flight to the AWACS, or back from it? */
const handsOver = (exercise: Exercise, flight: Flight, wingmen: Wingmen) =>
  Boolean(flight.handover && exercise.handover && !exercise.follows && wingmen && (flight.start === 'parking' || comesFromMission(exercise, flight)))

/** Back from a mission, the wingmen say that they are there just before the first call to the airfield: a leader may answer them first, as on the parking. */
const afterCheckIn = (texts: ExerciseTexts, { steps }: Exercise): ExerciseTexts => ({
  ...texts,
  steps: Object.fromEntries(Object.entries(texts.steps).map(([id, step]) => {
    const calls = steps.find((x) => x.id === id)?.decideAt === 'inbound'
    const first = calls && step.radio?.findIndex((x) => x.who === 'pilot')
    return [id, calls && step.radio ? { ...step, radio: step.radio.map((x, i) => (x.who === 'pilot' && i === first ? { ...x, checkedIn: true as const } : x)) } : step]
  })),
})

/** The same flight, but an arrival is an ordinary one: for the other aircraft. */
const ordinary = (flight?: Flight): Flight | undefined => (flight?.mission ? { ...flight, mission: undefined } : flight)

/** Does this flight come back from a mission? Only a pilot alone or a leader, and only from where no mountain is in the way. */
const comesFromMission = ({ mission, follows }: Exercise, { start, from, mission: wanted }: Flight) =>
  Boolean(wanted && mission && !follows && start === 'arrival' && from && mission.value.from.includes(from))

/** What `places` needs to know about a runway. */
export type Strip = Pick<Scenario, 'runway' | 'otherRunway' | 'world' | 'runwayLengthM' | 'apronSign' | 'apronAt'>

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing data: ${what}`)
  return value
}

/** The flights of aeroplanes, and the ones of helicopters, which do not fly the circuit. */
const namesOf = (kind: 'plane' | 'helicopter') => callsigns.value.names.filter((x) => (x.kind ?? 'plane') === kind)
/** What the pilot may choose. */
export const planeNames = namesOf('plane').filter((x) => !x.invented)
/** Who else may be there: each one always flies the same type. */
export const otherNames = namesOf('plane').filter((x) => x.aircraft)
export const helicopterNames = namesOf('helicopter')
/** What the flight of this name usually flies, if the exercise has it. */
const typeOf = (name: string, types: readonly string[]): string | undefined => types.find((x) => x === otherNames.find((y) => y.short === name)?.aircraft)
/** Another aircraft, that is not the pilot. Absent: the first of the list. A flight of before may have a name that is no longer given to the others. */
export const otherThan = (mine: string, name?: string): Callsign => {
  const free = namesOf('plane').filter((x) => x.short !== mine)
  return callsignOf({ name: name ?? '' }, [...otherNames.filter((x) => x.short !== mine).slice(0, 1), ...free])
}

/** The callsign of an aeroplane as it is written and said. An unknown one gives the first of the list. */
export function callsignOf(chosen?: ChosenCallsign, names = planeNames): Callsign {
  const { short, spoken } = names.find((x) => x.short === chosen?.name) ?? names[0]!
  return { short, spoken }
}

/** How many wingmen the pilot may take. */
export const wingmenOf = (exercise: Exercise, plane: Aircraft): Wingmen[] =>
  exercise.breakEveryS && canBreak(plane) ? (exercise.flights?.value.wingmen ?? []) : []

/** A break needs all of this, and wingmen: it is what spaces them. */
const canBreak = (x: Aircraft) => Boolean(x.breakTurn && x.initialHeightFt && x.landingGapFt)

/** 3 G. The break of an aircraft stays below. */
const STEEPEST_DEG = 70
/** The bank that brings an aircraft from the runway to its downwind leg in half a turn. */
export function breakBankDeg({ id, breakTurn, phases }: Aircraft): number {
  if (!breakTurn || !phases.arrival) throw new Error(`No break for ${id}`)
  return Math.min(bankFor(phases.arrival.value.speedKt, breakTurn.value.spacingM / 2), STEEPEST_DEG)
}

/** The pilot leads a flight from the parking: it takes off, gathers, and leaves the zone. The exercise ends there. */
export const isDeparting = ({ start, wingmen }: Pick<Scenario, 'start' | 'wingmen'>): boolean => start === 'parking' && wingmen > 0

/** Between its break and its last turn, this aircraft is on its downwind leg, or on its way there. */
export const isBreaking = (s: Scenario, { bankDeg }: Orders): boolean => bankDeg !== undefined && s.aircraft.breakTurn !== undefined && bankDeg === breakBankDeg(s.aircraft)

/** Below that, nobody counts the altitude of the airfield. */
const LOW_FT = 100
/** Above, to the closest fifty feet. */
const ROUND_FT = 50
/** A height above the airfield as the altitude that a pilot flies: MSL, in round figures. */
const roundMsl = ({ elevationFt: { value } }: Airfield, heightFt: number): number =>
  value < LOW_FT ? heightFt : Math.round((value + heightFt) / ROUND_FT) * ROUND_FT

export const initialFt = (s: Pick<Scenario, 'aircraft' | 'airfield'>): number => {
  if (!s.aircraft.initialHeightFt) throw new Error(`No initial point for ${s.aircraft.id}`)
  // Nobody flies higher than that in the control zone.
  return Math.min(roundMsl(s.airfield, (s.airfield.initialHeightFt ?? s.aircraft.initialHeightFt).value), s.airfield.transitMaxFt?.value ?? Infinity)
}

/** One aircraft of a flight, from the leader, who is the first one: « Archer leader », « Archer 2 ». The name alone is the whole flight. */
export const memberOf = (flight: string, n: number): string => `${flight} ${callsigns.value.members[n - 1]!.short}`

/** The aircraft of a flight: the one the pilot chose, if the exercise accepts it. */
export const aircraftFor = ({ aircraft: accepted }: Exercise, chosen?: string): string =>
  accepted.find((x) => x === chosen) ?? accepted[0]!

/** French typography: no line break inside a number, before its unit, or next to « » : ? ! */
const noBreak = (text: string) =>
  text.replace(/(\d) (?=\d{3}\b|ft\b|kt\b)/g, '$1\u00a0').replace(/ (?=[»:;?!])/g, '\u00a0').replace(/« /g, '«\u00a0')

/** What the texts and the options may depend on: see `traits` in `schema.ts`. */
export function traitsOf({ flapLimits, automaticFlaps, phases: { takeoff, climb, downwind, approach, final }, speedBrakes, afterburner, noAirfieldIls }: Aircraft): Record<Trait, boolean> {
  const flaps = flapLimits !== undefined && !automaticFlaps
  const fullKt = flapLimits?.value.at(-1)!.maxKt ?? Infinity
  const takeoffFlaps = flaps && takeoff.value.flapsDeg !== final.value.flapsDeg
  return {
    flaps, takeoffFlaps,
    finalFlaps: flaps && approach.value.flapsDeg !== final.value.flapsDeg,
    fullFlapsLimit: takeoffFlaps && climb.value.speedKt > fullKt,
    downwindFlapsLimit: flaps && downwind.value.speedKt > fullKt,
    brakes: (speedBrakes?.final.value ?? 0) > 0,
    afterburner: afterburner !== undefined,
    ils: noAirfieldIls === undefined,
  }
}
const has = (all: Record<string, boolean>, name: string) => (name.startsWith('!') ? !all[name.slice(1) as Trait] : all[name as Trait])
/** Without what is only for other aircraft. */
const exerciseFrom = (exercise: Exercise, all: Record<Trait, boolean>): Exercise =>
  ({ ...exercise, steps: exercise.steps.map((x) => (x.options.some((o) => o.for) ? { ...x, options: x.options.filter((o) => !o.for || has(all, o.for)) } : x)) })

/** Without the windows of the messages that nobody says in this flight: see `textsFrom`. */
const withWindows = (exercise: Exercise, texts: ExerciseTexts): Exercise => ({
  ...exercise,
  steps: exercise.steps.map((x) => {
    const messages = texts.steps[x.id]?.radio?.filter((line) => line.who === 'pilot').length ?? 0
    return x.calls && x.calls.length > messages ? { ...x, calls: x.calls.slice(0, messages) } : x
  }),
})

/** The same options for the texts. */
/** For the last wingman of four aircraft. */
const textsOfFour = (texts: ExerciseTexts): ExerciseTexts =>
  ({ ...texts, steps: { ...texts.steps, ...Object.fromEntries(Object.entries(texts.ofFour ?? {}).map(([id, own]) => [id, { ...texts.steps[id]!, ...own }])) } })

/** `third`: two aircraft may land before the pilot. Otherwise nobody is number 3: neither the sentence of the tower, nor its answer. */
const textsFrom = (texts: ExerciseTexts, { steps }: Exercise, oneWay: boolean, third: boolean): ExerciseTexts => ({
  ...texts,
  steps: Object.fromEntries(Object.entries(texts.steps).map(([id, step]) => {
    const there = steps.find((x) => x.id === id)?.options
    // Behind an aircraft that lands towards them, nobody lines up.
    const isThird = (x?: RadioLine) => x?.who === 'tower' && x.turn === 'third'
    const radio = step.radio?.filter((x, i, all) => (oneWay || x.who !== 'tower' || !x.whileComes) && (third || !(isThird(x) || (x.who === 'pilot' && isThird(all[i - 1])))))
    return [id, { ...step, ...(radio && { radio }), ...(there && { options: Object.fromEntries(Object.entries(step.options).filter(([option]) => there.some((o) => o.id === option))) }) }]
  })),
})

/** Miles flown in one minute at this speed, as a pilot counts them. */
function perMinute(speedKt: number): string {
  const nm = speedKt / 60
  const round = Math.round(nm)
  return Math.abs(nm - round) < 0.05 ? `${round} NM` : nm > round ? `un peu plus de ${round} NM` : `un peu moins de ${round} NM`
}

const feet = (ft: number) => ft.toLocaleString('fr-FR').replace(/\s/g, ' ')

/** A half turn must fit between the downwind leg and the runway, with this margin: the fast turns, then the slow ones. */
const TURN_MARGIN = 1.1

const halfTurn = ({ phases: { downwind, approach }, circuitBankDeg, bankDeg }: Aircraft) =>
  2 * Math.max(turnRadius(downwind.value.speedKt, circuitBankDeg.value), turnRadius(approach.value.speedKt, bankDeg.value)) * TURN_MARGIN

/** Below that speed, the gear may go down. Nobody lowers it before the speed of the downwind leg. */
export const gearKt = ({ gear, phases }: Aircraft): number => Math.min(gear.value.type === 'retractable' ? gear.value.maxKt : Infinity, phases.downwind.value.speedKt)
/** The same for the gear and the flaps of the approach together. */
export function outKt(plane: Aircraft): number {
  const { flapsDeg } = plane.phases.approach.value
  const flaps = flapsDeg > 0.5 ? plane.flapLimits?.value.find((x) => flapsDeg <= x.deg + 0.5)?.maxKt : undefined
  return Math.min(gearKt(plane), flaps ?? Infinity)
}

/** Every place of an airfield is measured from the middle of its first runway. */
function placeOn(field: Airfield): (place: { lat: number; lon: number }) => Point {
  const [a, b] = field.runway.value.ends
  return ({ lat, lon }) => project(lat, lon, (a.lat + b.lat) / 2, (a.lon + b.lon) / 2)
}

export interface RunwayEnd {
  name: string
  /** From the threshold, in the direction of the landings. */
  axis: Axis
  lengthM: number
  /** The other end of the same runway. */
  other: string
}

/** The two ends of each runway: thresholds, and true directions. The first runway comes first. */
function runwayEnds(field: Airfield): RunwayEnd[] {
  return [field.runway, field.parallelRunway].flatMap((x) => {
    if (!x) return []
    const { ends } = x.value
    const [a, b] = ends.map(placeOn(field)) as [Point, Point]
    return [[a, b], [b, a]].map(([threshold, far], i) => {
      const dx = far!.x - threshold!.x
      const dy = far!.y - threshold!.y
      const deg = norm360((Math.atan2(dx, dy) * 180) / Math.PI)
      return { name: ends[i]!.name, axis: { ...threshold!, deg }, lengthM: Math.hypot(dx, dy), other: ends[1 - i]!.name }
    })
  })
}

/** The name of a runway without its side: two runways may have the same number. */
export const runwayNumber = (name: string): string => name.split(' ')[0]!
/** As it is painted on the runway: « 05L » for « 05 gauche ». */
export const paintedName = (name: string): string => name.replace(' gauche', 'L').replace(' droite', 'R')

/** What the pilots call this flap setting, for an aircraft that names them. While they move, the next setting. */
export const flapsName = (plane: Aircraft, deg: number): string | undefined =>
  deg < 0.5 ? undefined : plane.flapLimits?.value.find((x) => deg <= x.deg + 0.5)?.name

/** Speed of sound at low altitude. */
const MACH_ONE_KT = 661
/** How far back the wings are at this speed, for an aircraft that moves them. */
export function sweepDeg({ wingSweep }: Aircraft, speedKt: number): number | undefined {
  if (!wingSweep) return undefined
  const mach = speedKt / MACH_ONE_KT
  const points = wingSweep.value
  const next = points.findIndex((x) => x.mach >= mach)
  if (next <= 0) return points.at(next)!.deg
  const [a, b] = [points[next - 1]!, points[next]!]
  return a.deg + ((b.deg - a.deg) * (mach - a.mach)) / (b.mach - a.mach)
}

/** Magnetic direction of each end of the runways. */
export const runwayDirections = (field: Airfield) =>
  runwayEnds(field).map(({ name, axis }) => ({ name, deg: norm360(axis.deg - field.magneticVariationDeg.value) }))

/** The two ways that a wind may give. A second runway beside the first one has the same ones: who uses it is another question. */
export const windRunways = (field: Airfield) => runwayDirections(field).slice(0, 2)

const reported = new Set<string>()
/** A sentence with a hole must not stop a flight: the console says it once, and any test where it happens fails. */
function noWord(key: string, text: string): string {
  if (!reported.has(text)) console.error(`Missing data: placeholder {${key}} in « ${text} »`)
  reported.add(text)
  return '…'
}

/** What is true of a flight. */
export type Holds = Record<Need, boolean>

/** The reporting points of the chart, the usual ones first, for each way. `off`: it serves the other runway. */
type Ways = Record<'entry' | 'exit', Served[]>

/** The message with a choice for each reporting point, where it asks for them. Each one is right: the pilot chooses. */
function withPoints(line: PilotLine, ways: Ways, runwayKnown: boolean): PilotLine {
  const named = (text: string, point: ApproachChart['points'][number]) => text.replaceAll('{point}', point.said).replaceAll('{thePoint}', point.said)
  return {
    ...line,
    elements: line.elements.map((x) =>
      'choices' in x
        ? {
            ...x,
            choices: x.choices.flatMap(({ eachPoint, offChart, ...c }): typeof x.choices => {
              if (!eachPoint) return [c]
              // Nothing gives the runway: nor does the app.
              const blind = eachPoint === 'entry' && !runwayKnown
              return ways[eachPoint].map(({ point, off, serves = '{otherRunway}' }) => ({ ...c, intent: point.name, text: named(c.text, point), point: blind ? 'blind' : eachPoint, ...(offChart && off && !blind && { offChart: named(offChart, point).replaceAll('{otherRunway}', serves) }) }))
            }),
          }
        : x,
    ),
  }
}

/**
 * A message as it is today. A choice that would be wrong, for instance a direct final while somebody is in
 * the circuit, goes with the wrong sentences and the traps, with its explanation: the list always has every
 * choice. `bothEnds`: the pilot has to find the runway, so every other wrong one names its other end.
 */
export function lineToday(line: PilotLine, holds: Holds, bothEnds = false): PilotLine {
  const all = line.elements.flatMap((x) => ('choices' in x ? x.choices : []))
  const whyNot = ({ needs = {} }: (typeof all)[number]) => (Object.entries(needs) as [Need, string][]).find(([need]) => !holds[need])?.[1]
  // How many more times the right end of the runway is there: the wrong choices make up for it.
  let ahead = [...all.filter((x) => !whyNot(x)), ...line.wrong].reduce((n, { text }) => n + Number(text.includes('{runway}')) - Number(text.includes('{otherRunway}')), 0)
  const wrong = all.flatMap((choice) => {
    const why = whyNot(choice)
    const { intent, text } = choice
    const flips = bothEnds && ahead > 0
    if (why && text.includes('{runway}')) ahead += flips ? -1 : 1
    const today = (words: string) => (flips ? words.replaceAll('{runway}', '{otherRunway}').replaceAll('{side}', '{farSide}') : words)
    return why ? [{ intent, text: today(text), said: today(sentence(line, intent)), why }] : []
  })
  if (!wrong.length) return line
  return {
    ...line,
    elements: line.elements.map((x) => ('choices' in x ? { ...x, choices: x.choices.filter((c) => !wrong.some((w) => w.intent === c.intent)) } : x)),
    wrong: [...wrong.map(({ said, why }) => ({ text: said, why, choice: true as const })), ...line.wrong.filter((x) => !wrong.some((w) => w.said === x.text))],
    traps: [...wrong.map(({ text, why }) => ({ text, why })), ...line.traps.filter((x) => !wrong.some((w) => w.text === x.text))],
  }
}

/** The other words of an element, as right as its own. */
export const othersOf = (x: PilotLine['elements'][number]) => ('text' in x && x.or ? [x.or].flat() : [])
/** Does this message have these words of the texts? */
export const hasWords = (s: Scenario, said: string, words: string): boolean => said.toLowerCase().includes(s.interpolate(words).toLowerCase())

/** « Le F-16 », « l'A-10 ». */
const withArticle = (type: string) => (type.startsWith('A') ? `l'${type}` : `le ${type}`)

/**
 * The two ways of the runway of this flight. With one runway, there is nothing to choose. Of two side by side, a departure has the
 * first one, where the apron is, and an arrival the one of the side it comes from: nobody cuts the line of the other one.
 */
function endsOfSide(field: Airfield, { start, from, across }: Flight): RunwayEnd[] {
  const ends = runwayEnds(field)
  const [first, second] = [ends[0]!, ends[2]]
  if (!second) return ends
  const comesFrom = start === 'arrival' && from && fromAxis({ x: 0, y: 0, deg: bearings[from] }, 1, 0)
  const isSecond = comesFrom ? onAxis({ ...first.axis, x: 0, y: 0 }, comesFrom).right > 0 === onAxis(first.axis, second.axis).right > 0 : false
  return isSecond === Boolean(across) ? ends.slice(0, 2) : ends.slice(2)
}

/** For a leader: the name of the flight where their own is due, or the other way round, is one more mistake. */
function withOtherName(line: PilotLine, names: NonNullable<ExerciseTexts['wingmen']>['names']): PilotLine {
  const role = line.elements.find((x) => 'text' in x && (x.text === '{callsign}' || x.text === '{self}'))
  // Between the wingmen, nobody is mistaken about who talks. Elsewhere, these data may already say what the other name means.
  if (line.flight || !role || !('text' in role) || role.or) return line
  if (line.checkedIn) {
    // « Ninja leader, Kutaisi, Ninja, bonjour. »: the leader answers the check-in like the wingmen, then calls for the flight.
    return {
      ...line,
      elements: line.elements.map((x) => (x === role ? { ...x, needed: names.lead.value } : x)),
      wrong: [{ text: sentence(line).replace(role.text, '{self}'), why: names.lead.value }, ...line.wrong],
      extra: [...(line.extra ?? []), { text: '{self}', first: true }],
    }
  }
  const [text, why] = role.text === '{self}' ? ['{callsign}', names.self.value] : ['{self}', names.flight.value]
  return {
    ...line,
    wrong: [{ text: sentence(line).replace(role.text, text), why }, ...line.wrong],
    traps: [{ text, why, instead: role.role }, ...line.traps],
  }
}

/** Where two runways are side by side: the name of the other one, and the number alone, are two more mistakes where the message names the one in use. */
function withParallel(line: PilotLine, { other, bare }: NonNullable<ExerciseTexts['parallel']>): PilotLine {
  const role = line.elements.find((x) => 'text' in x && x.text.includes('{runway}'))
  const choice = line.elements.flatMap((x) => ('choices' in x ? x.choices : [])).find((x) => x.text.includes('{runway}'))
  const words = role && 'text' in role ? role.text : choice?.text
  if (!words) return line
  const mistakes = [{ name: '{parallelRunway}', why: other.value }, { name: '{runwayNumber}', why: bare.value }]
  const all = role ? sentence(line) : sentence(line, choice!.intent)
  const misnamed = (text: string) => mistakes.map(({ name, why }) => ({ text: text.replaceAll('{runway}', name), why }))
  // They come first: the list is cut to its usual length, and these ones are what this airfield is for.
  return {
    ...line,
    wrong: [...misnamed(all), ...line.wrong].slice(0, Math.max(line.wrong.length, 3)),
    traps: [...misnamed(words).map((x) => (role ? { ...x, instead: role.role } : x)), ...line.traps].slice(0, Math.max(line.traps.length, 3)),
  }
}

/** In a flight, the leader talks for everybody: « on roule » instead of « je roule ». `we`: these words, for each of those of a pilot alone. */
export const forAll = (we: Record<string, string>) => (text: string) =>
  Object.entries(we).reduce((all, [alone, together]) => all.replace(new RegExp(alone, 'gi'), (x) => (x.startsWith('J') ? together.charAt(0).toUpperCase() + together.slice(1) : together)), text)

/** The message of a pilot alone, as a leader says it. */
function asLeader(line: PilotLine, say: (text: string) => string): PilotLine {
  const words = <T extends { text: string }>(x: T): T => ({ ...x, text: say(x.text) })
  return {
    ...line,
    elements: line.elements.map((x) => ('choices' in x ? { ...x, choices: x.choices.map(words) } : { ...words(x), ...(x.or && { or: Array.isArray(x.or) ? x.or.map(words) : words(x.or) }) })),
    ...(line.orders && { orders: line.orders.map(say) }),
    ...(line.also && { also: line.also.map(say) }),
    ...(line.waiting && { waiting: { ...line.waiting, elements: line.waiting.elements.map(words), traps: line.waiting.traps.map(words), ...(line.waiting.extra && { extra: line.waiting.extra.map(words) }) } }),
    ...(line.otherWay && { otherWay: { ...line.otherWay, elements: line.otherWay.elements.map(words) } }),
    wrong: line.wrong.map(words),
    traps: line.traps.map(words),
    ...(line.extra && { extra: line.extra.map(words) }),
    ...(line.aside && { aside: { ...line.aside, elements: line.aside.elements.map(say) } }),
  }
}

/** The texts of this flight. */
function textsToday(texts: ExerciseTexts, ways: Ways, holds: Holds, bothEnds: boolean, breaks: boolean, circuit: boolean, ceilingIsRight: boolean): ExerciseTexts {
  const names = holds.alone ? undefined : texts.wingmen?.names
  const beside = (line: PilotLine) => (texts.parallel ? withParallel(line, texts.parallel) : line)
  const say = forAll(holds.alone ? {} : (texts.wingmen?.we ?? {}))
  const breaksToday = (x: { breaks?: true }) => !x.breaks || breaks
  // Where a departure may climb up to the ceiling of the zone, that altitude is no mistake.
  const isWrong = (x: { breaks?: true; text: string }) => breaksToday(x) && !(ceilingIsRight && x.text.includes('{ceiling}'))
  const mine = (line: PilotLine): PilotLine => ({
    ...line,
    wrong: line.wrong.filter(isWrong),
    traps: line.traps.filter(isWrong),
    elements: line.elements.map((x) => {
      if ('choices' in x) return { ...x, choices: x.choices.filter((c) => breaksToday(c) && !(c.alone && names) && (!c.circuit || circuit)) }
      // A pilot alone has only one name. The last wingman has a number too.
      return !names && x.text !== '{number}' && othersOf(x)[0]?.text === '{self}' ? { ...x, or: undefined } : x
    }),
  })
  const steps = Object.entries(texts.steps).map(([id, step]) => {
    const radio = step.radio?.map((line) => {
      if (line.who !== 'pilot') return line
      const today = lineToday(withPoints(mine(asLeader(beside(line), say)), ways, holds.runway), holds, bothEnds)
      return names ? withOtherName(today, names) : today
    })
    return [id, radio ? { ...step, radio } : step] as const
  })
  return { ...texts, steps: Object.fromEntries(steps) }
}

/** The wind, in the words of the tower. */
export const windText = ({ fromDeg, kt }: Wind) => `vent ${String(fromDeg).padStart(3, '0')} degrés ${kt} nœuds`

/** The wind of an exercise where the tower says it. */
function windOf({ wind }: Exercise, field: Airfield, flight: Flight): Wind | undefined {
  if (!wind) return undefined
  if (!('stepDeg' in wind.value)) return wind.value
  return flight.wind ?? steadyWinds(field, wind.value)[0]
}

type Gates = NonNullable<NonNullable<NonNullable<Exercise['arrival']>['value']['points']>['tower']>['gates']
/** Without those of a runway that this wind does not give. A point with its own wind brings it: it is always there. */
const openGates = (gates: Gates, field: Airfield, wind?: Wind): Gates =>
  wind ? gates.filter((x) => !x.runway || x.wind || cosDeg(runwayDirections(field).find((end) => end.name === x.runway)!.deg - wind.fromDeg) > 0) : gates
/** The wind of this flight, where it is drawn: one that the data give does not close a point. */
const drawnWindOf = (exercise: Exercise, field: Airfield, flight: Flight): Wind | undefined =>
  exercise.wind && 'stepDeg' in exercise.wind.value ? windOf(exercise, field, flight) : undefined
/**
 * Nobody takes off from the runway where this flight lands, or where the others land before it: who lands first comes from out of the
 * zone, from one of these directions. Empty: it takes off from there, and flies the circuit.
 */
function comesFrom({ runwayUse }: Exercise, gates: Gates, start: Flight['start'], from: Direction): Direction[] {
  const use = runwayUse?.value
  if (use) return use.takeoff === use.landing ? [] : directions
  const to = (x: Direction) => gatesFor(gates, 'arrival').find((gate) => gate.from.includes(x))?.runway
  const outs = gates.filter((x) => x.way === 'out')
  return start === 'arrival' && outs.length && !outs.some((x) => x.runway === to(from)) ? directions.filter((x) => to(x) === to(from)) : []
}

/** Who may fly on the runway beside the one of this flight: from there, or nothing to take off. Empty: there is no such runway. */
function comesBeside(gates: Gates, start: Flight['start'], from: Direction): (Direction | undefined)[] {
  const out = gates.find((x) => x.way === 'out')?.runway
  const to = (x: Direction) => gatesFor(gates, 'arrival').find((gate) => gate.from.includes(x))?.runway
  const mine = start === 'parking' ? out : to(from)
  if (!out || !mine) return []
  return [...directions.filter((x) => to(x) !== mine), ...(out === mine ? [] : [undefined])]
}

/** The reporting points by which a flight that begins there may go. */
const gatesFor = (gates: Gates, start: Flight['start']): Gates => gates.filter((x) => x.way !== (start === 'arrival' ? 'out' : 'in'))

/** What a sign beside the runway says, read from the apron: the end on the left comes first. `right`: the apron is on the right of `end`. */
const signOf = (end: RunwayEnd, other: RunwayEnd, right: boolean) => (right ? [end, other] : [other, end]).map((x) => paintedName(x.name)).join('\u2011')

/** The words of the texts of an approach by the TACAN. Its DME counts from the beacon, not from the runway. */
function tacanValues({ tacan }: Exercise, field: Airfield, approach: TacanApproach, runway: Axis): Record<string, string> {
  const { arcNm, startRadialDeg, finalFt, stepDownDme, gearNm, minimaFt } = tacan!.value
  const { channel, ident, courseDeg } = field.tacan!.value
  const [degrees, miles] = [(x: number) => String(x).padStart(3, '0'), (x: number) => x.toFixed(1).replace('.', ',')]
  const slopeNm = Array.from({ length: 200 }, (_, i) => i / 10).find((nm) => slopeHeightFt(-nm * NM_TO_M) + field.elevationFt.value >= finalFt)!
  return {
    channel, ident, course: degrees(courseDeg), arcNm: String(arcNm), iafRadial: degrees(startRadialDeg),
    finalAlt: feet(finalFt), minima: feet(minimaFt),
    ...(stepDownDme && { stepDme: miles(stepDownDme) }),
    slopeDme: miles(dmeOnSlope(approach, runway, slopeNm)), gearDme: miles(dmeOnSlope(approach, runway, gearNm)), callDme: miles(dmeOnSlope(approach, runway, 5)),
    beaconSide: approach.turn === 'left' ? 'à gauche' : 'à droite', otherBeaconSide: approach.turn === 'left' ? 'à droite' : 'à gauche',
  }
}

/** `conditions` is the weather of this flight, for an exercise that draws it. */
export function buildScenario(
  whole: Exercise,
  allTexts: ExerciseTexts,
  plane: Aircraft,
  airfield: Airfield,
  map: AirfieldMap,
  conditions?: Conditions,
  given: Flight = QUIET,
): Scenario {
  const ils = ilsApproach(whole, airfield, given.ilsSide)
  // An approach by the instruments has only one beginning.
  const byInstruments = whole.ils?.value ?? whole.tacan?.value
  const flight: Flight = byInstruments ? { ...given, start: 'arrival', from: byInstruments.from } : given
  const traits = traitsOf(plane)
  const exercise = exerciseFrom(whole, traits)
  const wingmen = wingmenOf(exercise, plane).find((x) => x === flight.wingmen) ?? (exercise.follows ? 1 : 0)
  const land = whole.runwayUse?.value
  const all = { ...traits, two: wingmen === 1, circuit: !land || land.takeoff === land.landing }
  const texts = textsFrom(exercise.follows && wingmen === 3 ? textsOfFour(allTexts) : allTexts, exercise, all.circuit, flight.queue?.leads !== undefined)
  const field: Airfield = exercise.station ? { ...airfield, station: exercise.station.value, stationSpoken: undefined, stationHint: undefined } : airfield
  const byTower = exercise.arrival?.value.points?.tower
  const gates = byTower && gatesFor(openGates(byTower.gates, field, drawnWindOf(exercise, field, flight)), flight.start)
  const way = gates?.find((x) => (flight.start === 'arrival' ? flight.from && x.from.includes(flight.from) : x.point === flight.gate)) ?? gates?.[0]
  const wind = must(way?.wind ?? conditions?.wind ?? windOf(exercise, field, flight), `wind of ${exercise.id}`)
  const use = exercise.runwayUse?.value
  const runwayName = way?.runway ?? exercise.runway ?? use?.[flight.start === 'arrival' ? 'landing' : 'takeoff'] ?? runwayIntoWind(endsOfSide(field, flight).map((x) => ({ ...x, deg: norm360(x.axis.deg - field.magneticVariationDeg.value) })), wind.fromDeg).name
  const ends = runwayEnds(field)
  const used = must(ends.find((e) => e.name === runwayName), `runway ${runwayName} at ${field.id}`)
  const otherName = used.other
  const runway = used.axis
  const tacan = tacanApproach(whole, field, runway, placeOn(field))

  const chart = approachChart(field, placeOn(field), ends, flight.start === 'arrival' && wingmen > 0)
  const gate = way && must(chart?.points.find((x) => x.name === way.point), `${way.point} on the chart of ${field.id}`)
  const { side: usualSide, always } = must(field.circuits[runwayName], `circuit of runway ${runwayName}`).value
  // Nobody crosses the runway to join the circuit: from the other side, the tower gives the circuit of that side, where there is one.
  const circuitSide = gate && flight.start === 'arrival' && !always ? (onAxis(runway, gate).right > 0 ? 'right' : 'left') : usualSide
  // The downwind leg begins beyond the other end of the runway: by the point next to it, nobody flies along the circuit first, then back.
  const downwindWay = flight.start === 'arrival' && gate
    ? gates!.filter((x) => [runwayName, otherName].includes(x.runway ?? runwayName)).map((x) => ({ ...x, at: onAxis(runway, chart!.points.find((p) => p.name === x.point)!) })).filter((x) => (x.at.right > 0) === (circuitSide === 'right')).toSorted((a, b) => b.at.along - a.at.along)[0]!
    : way
  const downwindGate = downwindWay && chart!.points.find((x) => x.name === downwindWay.point)!
  const apron = field.apron.value
  // The end of each runway that points like the one that the data take for the side of the apron.
  const alike = (end: RunwayEnd) => cosDeg(end.axis.deg - ends.find((x) => x.name === apron.runway)!.axis.deg) > 0
  const besideFirst = (end: RunwayEnd) => ends.indexOf(end) < 2
  /** The apron is beside the first runway. From the other one, it is on the side of the first one. */
  const apronOf = (end: RunwayEnd): Pick<Scenario, 'apronSign' | 'apronAt'> => {
    if (besideFirst(end)) return { apronSign: (apron.side === 'right') === alike(end) ? 1 : -1 }
    const first = ends[0]!
    const { parkingM } = exercise.ground?.value ?? { parkingM: 0 }
    const at = fromAxis(first.axis, first.lengthM / 2, parkingM * apronOf(first).apronSign)
    return { apronSign: onAxis(end.axis, at).right > 0 ? 1 : -1, apronAt: at }
  }
  const variation = field.magneticVariationDeg.value
  const gear = plane.gear.value
  const patternAltitudeFt = roundMsl(field, field.patternHeightFt.value)

  const spacingM = Math.max(field.downwindSpacingM.value, halfTurn(plane))
  const windDeg = String(wind.fromDeg).padStart(3, '0')

  const from = flight.from ?? directionOf(runway.deg)
  const arrival = exercise.arrival?.value
  const points = Boolean((flight.points || gate || arrival?.points?.always) && chart && arrival?.points)
  const mark = points ? chart!.initials.find((x) => x.runway === runwayName) : undefined
  const initialM = mark ? -onAxis(ends.find((x) => x.name === runwayName)!.axis, mark).along : field.initialNm ? field.initialNm.value * NM_TO_M : INITIAL_M
  // Nobody arrives higher than the chart allows, when the pilot follows it.
  const overheadFt = arrival && (points && field.zoneCeilingFt ? field.zoneCeilingFt.value + arrival.points!.overZoneFt : patternAltitudeFt + arrival.overheadFt)
  const arrivalFt = byInstruments?.altitudeFt ?? (arrival && must(field.zoneCeilingFt, `ceiling of the zone of ${field.id}`).value + arrival.aboveZoneFt)
  const beside = ends.find((x) => x.name !== runwayName && x.name !== otherName && cosDeg(x.axis.deg - runway.deg) > 0)
  // Without a tower, the point that the pilot chooses gives the runway: one that serves the runway beside is as good.
  const waysOf = (kind: 'entries' | 'exits') => (chart ? pointsFor(chart, field, used, kind, kind === 'entries' && !exercise.controlled ? beside?.name : undefined) : [])
  const middle = fromAxis(runway, used.lengthM / 2, 0)
  // A tower only sends the pilot where the chart goes. Without one, they go out where they want.
  const exits = points && !(gate && !field.visualRoutes) ? waysOf('exits').flatMap((x) => (gate && x.off ? [] : [x.point])) : []
  const out = waysOut((exits.length ? exits.map((p) => (Math.atan2(p.x - middle.x, p.y - middle.y) * 180) / Math.PI) : [runway.deg]).map((x) => x - variation))
  const together = Boolean(flight.together) && wingmen === 1 && flight.start === 'parking'
  // Who takes off from here has read the weather. Otherwise the other pilots say the runway.
  const runwayKnown = flight.weatherKnown || flight.others.length > 0 || flight.heardRunway === true || Boolean(texts.replies && flight.slips?.visitor?.far)
  const callsign = exercise.callsign === 'chosen' ? callsignOf(flight.callsign) : exercise.callsign.value

  // Named even in a flight without it, for the list of the sources.
  const first = otherThan(callsign.short, flight.first)
  const firstType = must(aircraft[flight.theirs ?? plane.id], `aircraft of ${first.short}`).radioName?.value.short ?? plane.name
  const qnhHpa = exercise.qnhHpa && (flight.qnhHpa ?? exercise.qnhHpa.value.usual)
  const values: Record<string, string> = {
    first: first.short,
    firstType,
    theFirstType: withArticle(firstType),
    station: field.station,
    callsign: callsign.short,
    // The aircraft of the pilot alone. Without wingmen, it is the same.
    self: wingmen ? memberOf(callsign.short, exercise.follows ? wingmen + 1 : 1) : callsign.short,
    // For the last wingman: the leader, their own number, and who is right before them.
    ...(exercise.follows && { lead: memberOf(callsign.short, 1), number: String(wingmen + 1), before: wingmen === 1 ? 'le leader' : `le ${wingmen}`, Before: wingmen === 1 ? 'Le leader' : `Le ${wingmen}`, common: exercise.controlled ? 'de la tour' : 'du terrain', breakAfter: String(wingmen * exercise.breakEveryS!.value) }),
    runway: runwayName,
    otherRunway: otherName,
    ...(beside && { parallelRunway: beside.name, runwayNumber: runwayNumber(runwayName) }),
    runwayWhy: use ? use.why[flight.start === 'arrival' ? 'landing' : 'takeoff'] : 'face au vent',
    // On a sign, as read from the apron: the end on the left comes first.
    runways: signOf(used, ends.find((x) => x.name === otherName)!, apronOf(used).apronSign === 1),
    windDeg,
    side: circuitSide === 'right' ? 'droite' : 'gauche',
    otherSide: circuitSide === 'right' ? 'gauche' : 'droite',
    // Of the circuit at the other end of the runway: some airfields have both on the same side.
    farSide: must(field.circuits[otherName], `circuit of runway ${otherName}`).value.side === 'right' ? 'droite' : 'gauche',
    wind: windText(wind),
    windKt: String(wind.kt),
    ...(qnhHpa !== undefined && { qnh: String(qnhHpa), otherQnh: String(otherQnh(qnhHpa, exercise.qnhHpa!.value.drawn)) }),
    spacing: (spacingM / 1852).toFixed(1).replace('.', ','),
    pattern: feet(patternAltitudeFt),
    // What a pilot remembers is the height above the ground. The altitude to read changes with the airfield.
    patternAgl: `${feet(field.patternHeightFt.value)} ft AGL`,
    patternFull: `${feet(field.patternHeightFt.value)} ft AGL (${feet(patternAltitudeFt)} ft MSL ici)`,
    rotate: String(plane.rotateKt.value),
    tower: mhzShown(field.towerMhz.value),
    ...missionValues(exercise, field),
    ...handoverValues(exercise, field, comesFromMission(exercise, flight)),
    aircraft: plane.name,
    ...(plane.radioName && { type: plane.radioName.value.short, planes: `${({ 0: 'un', 1: 'deux', 3: 'quatre' } as const)[wingmen]} ${plane.radioName.value.short}` }),
    ...(plane.initialHeightFt && { initial: feet(initialFt({ aircraft: plane, airfield: field })) }),
    ...(plane.speedBrakes && { brakes: String(plane.speedBrakes.final.value * 100) }),
    ...(gear.type === 'retractable' && { 'gear.limit': String(gear.maxKt) }),
    ...(exercise.formationTakeoff && {
      departure: together ? 'ensemble' : `l'un après l'autre, à ${exercise.formationTakeoff.value.everyS} secondes d'écart`,
      departureWhy: together ? 'À deux, on peut décoller en même temps. Chacun garde sa moitié de piste.' : `On laisse ${exercise.formationTakeoff.value.everyS} secondes entre deux décollages. Chacun garde sa moitié de piste.`,
    }),
    ...(exercise.breakEveryS && { breakEvery: String(exercise.breakEveryS.value) }),
    airfield: field.name,
    ...(gate && { gate: gate.said, gateAt: gate.said, gateTo: `à ${gate.said}`, gateThe: gate.said, gatePoint: gate.said, gateBy: way!.by }),
    ...(downwindGate && { joinAt: downwindGate.said, joinTo: `à ${downwindGate.said}`, joinThe: downwindGate.said, joinPoint: downwindGate.said, joinBy: downwindWay.by }),
    ...(field.transitMaxFt && { transit: feet(field.transitMaxFt.value) }),
    // What gives this limit: each airfield has its own.
    transitBy: field.visualRoutes ? 'la carte VAC' : "l'AIP",
    ...(field.zoneCeilingFt && { ceiling: feet(field.zoneCeilingFt.value) }),
    ...(arrival && {
      overhead: feet(overheadFt!),
      initialNm: (initialM / NM_TO_M).toFixed(1).replace('.0', '').replace('.', ','),
    }),
    ...(arrivalFt !== undefined && { cruise: feet(arrivalFt) }),
    ...(ils && {
      vector: String(ils.vectorDeg).padStart(3, '0'),
      vectorSide: ils.side === 'left' ? 'à droite' : 'à gauche',
      otherVectorSide: ils.side === 'left' ? 'à gauche' : 'à droite',
      ilsMhz: field.ils!.value.mhz.toFixed(2).replace('.', ','),
      ilsCourse: String(field.ils!.value.courseDeg).padStart(3, '0'),
    }),
    ...(tacan && tacanValues(whole, field, tacan, runway)),
    ...(byInstruments && { gearNm: String(byInstruments.gearNm), cloudBase: `${feet(byInstruments.ceilingAglFt)} ft` }),
    // Where a departure goes out of the zone: along the runway line, or by the reporting points that it leads to.
    outBy: out.rights[0]!,
    outByAny: out.rights.join(' ou '),
    notOutBy: out.wrong,
    circuitBank: String(plane.circuitBankDeg.value),
    ...(plane.breakTurn && { breakBank: String(Math.round(breakBankDeg(plane))), breakSpacing: (plane.breakTurn.value.spacingM / 1852).toFixed(1).replace('.', ',') }),
  }
  for (const [name, phase] of Object.entries(plane.phases)) {
    if (!phase) continue
    values[`${name}.speed`] = String(phase.value.speedKt)
    values[`${name}.flaps`] = flapsName(plane, phase.value.flapsDeg) ?? String(phase.value.flapsDeg)
  }
  const limits = plane.flapLimits?.value ?? []
  if (limits.length) values['flaps.fullLimit'] = String(limits.at(-1)!.maxKt)
  values['out.limit'] = String(outKt(plane))
  values.bank = String(plane.bankDeg.value)
  if (plane.phases.arrival) values.perMinute = perMinute(plane.phases.arrival.value.speedKt)

  // Outside a quotation, « je » is the pilot thinking, not talking.
  const say = forAll((wingmen && !exercise.follows && texts.wingmen?.we) || {})
  const fill = (text: string, others: Record<string, string>) =>
    noBreak(text.replace(/\[(!?\w+):([^\]]*)\]/g, (_, name: string, part: string) => (has(all, name) ? part : '')).replace(/«[^»]*»/g, say).replace(/\{([\w.]+)\}/g, (_, key: string) => others[key] ?? (key === 'self' ? others.callsign : undefined) ?? values[key] ?? noWord(key, text)))

  const replies = texts.replies && flight.slips
  const comesIn = gate && flight.start === 'arrival'
  const sequence = comesIn && flight.waits ? 'waits' : comesIn && flight.taken && wingmen && byTower?.taken ? 'around' : undefined
  // Alone only: a flight has its own ways.
  const queue = byTower?.queue && !wingmen && !exercise.follows && (sequence ? flight.queue : flight.queue?.departs && !flight.first ? { departs: flight.queue.departs } : undefined)
  const isBehind = exercise.landsFirst && (flight.start === 'parking' ? flight.first : sequence)
  const scenario: Scenario = {
    exercise: withWindows(exercise, texts),
    texts,
    rawTexts: texts,
    aircraft: plane,
    callsign,
    airfield: field,
    map,
    runway: runwayName,
    otherRunway: otherName,
    ...(apronOf(used).apronAt && { apronAt: apronOf(used).apronAt }),
    wind,
    qnhHpa,
    conditions,
    start: flight.start,
    ...(comesFromMission(exercise, flight) && { mission: { startS: exercise.mission!.value.startS } }),
    // With two radios, each one has its presets.
    ...(flight.radio && !exercise.follows && !handsOver(exercise, flight, wingmen) && { radio: true as const }),
    ...(handsOver(exercise, flight, wingmen) && { handover: true as const }),
    from,
    weatherKnown: flight.weatherKnown,
    runwayKnown,
    ...(flight.heardRunway && { heardRunway: true }),
    others: participantsOf({ others: flight.others, slips: replies, helicopter: exercise.helicopter && flight.helicopter, firstSlips: flight.firstSlips, firstFrom: flight.firstFrom, beside: byTower?.beside && flight.beside, queue: queue || undefined, movements: flight.movements, controlled: exercise.controlled }, isBehind ? first : undefined),
    slips: replies && { calls: replies.calls },
    ...(flight.stops && { stops: true }),
    runwayLengthM: used.lengthM,
    zone: field.zone && { corners: field.zone.value.corners.map((x) => ({ ...placeOn(field)(x), ...(x.high && { high: x.high }) })), ceilingFt: must(field.zoneCeilingFt, `ceiling of the zone of ${field.id}`).value },
    transitMaxFt: field.transitMaxFt?.value,
    initialM,
    overheadFt,
    arrivalFt,
    ils,
    tacan,
    ...(byInstruments && { instruments: true as const }),
    chart,
    points,
    gate,
    downwindGate,
    sequence,
    ...(queue && { queued: queue.close ? 'close' as const : 'usual' as const }),
    wingmen,
    together,
    circuitSign: circuitSide === 'right' ? 1 : -1,
    apronSign: apronOf(used).apronSign,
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
        airKtS: plane.airKtS.value,
        takeoffKtS: plane.takeoffKtS.value,
      },
    },
    interpolate: (text) => fill(text, {}),
    fill,
  }
  if (beside) scenario.parallel = { runway: beside.name, otherRunway: beside.other, world: { ...scenario.world, runway: beside.axis }, runwayLengthM: beside.lengthM, ...apronOf(beside) }
  // What the leader has told the wingman. It depends on the wind.
  if (exercise.follows) Object.assign(values, briefingValues(scenario), { rollAt: together ? 'en même temps que le leader' : `${wingmen * exercise.formationTakeoff!.value.everyS} secondes après le leader` })
  if (!arrival) return scenario
  // The side of the base leg depends on where the aircraft is when the pilot talks: see `direction.ts`.
  const holds: Holds = {
    runway: runwayKnown, empty: !(flight.others.length || (!exercise.controlled && flight.movements?.length)) || flight.across === true, pair: wingmen <= 1, alone: !wingmen || exercise.follows !== undefined, baseSide: true,
  }
  const today = (now: Holds, bothEnds: boolean) => textsToday(scenario.mission && wingmen && !scenario.handover ? afterCheckIn(texts, exercise) : texts, { entry: waysOf('entries'), exit: waysOf('exits') }, now, bothEnds, canBreak(plane) && wingmen > 0, all.circuit, field.zoneCeilingFt?.value === field.transitMaxFt?.value)
  return {
    ...scenario,
    texts: today(holds, !flight.weatherKnown),
    ...(!runwayKnown && { textsOnceSeen: today({ ...holds, runway: true }, false) }),
  }
}

/** `conditions`: see `drawConditions`. Without them, an exercise that draws its weather has a light wind on the first runway. */
export function loadScenario(id: string, conditions?: Conditions, flight?: Flight): Scenario {
  const exercise = must(exercises[id], `exercise ${id}`)
  const field = must(airfields[exercise.airfield], `airfield ${exercise.airfield}`)
  const flownIn = (plane: string, given = flight) => buildScenario(
    exercise,
    must(exerciseTexts[id], `texts of ${id}`),
    must(aircraft[plane], `aircraft of ${id}`),
    field,
    must(maps[field.map], `map ${field.map}`),
    conditions ?? (exercise.weather && steadyConditions(field)[0]),
    given,
  )
  const mine = aircraftFor(exercise, flight?.aircraft)
  if (exercise.follows) {
    const own = flownIn(mine)
    const leads: Scenario = { ...loadScenario(exercise.follows, conditions, { ...(ordinary(flight) ?? QUIET), stops: undefined, wingmen: own.wingmen }), seat: own.wingmen + 1 }
    // The other aircraft are in the flight of the leader, who answers them.
    return { ...own, theirs: leads.theirs ?? leads, others: [], slips: undefined, stops: undefined, leads }
  }
  if (flight?.first) {
    // Two flights never have the same name: a lesson has its own, and the pilot may have chosen it.
    const first = exercise.callsign === 'chosen' ? otherThan(callsignOf(flight.callsign).short, flight.first).short : flight.first
    flight = { ...flight, first, theirs: (first === flight.first ? flight.theirs : undefined) ?? typeOf(first, exercise.aircraft) }
  }
  // The one that the tower names: `{firstType}`.
  const departs = flight?.first ? undefined : flight?.queue?.departs
  if (flight && departs) flight = { ...flight, theirs: departs.aircraft }
  const types = exercise.traffic?.value.aircraft ?? (flight?.first || departs ? exercise.aircraft : undefined)
  const theirs = types?.find((x) => x === flight?.theirs) ?? types?.[0] ?? mine
  const own = flownIn(mine)
  const allGates = exercise.arrival?.value.points?.tower?.gates
  const gates = allGates && openGates(allGates, field, drawnWindOf(exercise, field, flight ?? QUIET))
  // Who left by a point comes back from there. Whoever landed before the take-off is down: nobody else comes.
  const out = own.gate && { ...own.gate, from: gates?.find((x) => x.point === own.gate!.name && x.from.length)?.from[0] }
  const landing = own.start !== 'arrival' && exercise.steps.some((x) => x.runway)
    ? loadScenario(id, conditions, { ...(ordinary(flight) ?? QUIET), start: 'arrival', from: out && (out.from ?? directionOf((Math.atan2(out.x, out.y) * 180) / Math.PI)), first: undefined, firstFrom: undefined, beside: undefined, queue: undefined, movements: undefined, waits: false, taken: false })
    : undefined
  /** The whole flight of another aircraft, on its own runway. `from`: where it comes from. Absent: it takes off. */
  const wholeFlight = (type: string, from?: Direction, gate?: string, more?: Partial<Flight>): Scenario =>
    loadScenario(id, conditions, { ...QUIET, ...more, gate, start: from ? 'arrival' : 'parking', from, aircraft: type, callsign: more?.callsign ?? flight?.callsign, wind: own.wind, qnhHpa: own.qnhHpa })
  const alone = ordinary(flight?.movements ? { ...flight, movements: undefined } : flight)
  const itsOwn = (x: Participant): Scenario | undefined => {
    if (x.plan.does === 'beside') return wholeFlight(x.aircraft ?? mine, x.plan.from)
    if (x.plan.does === 'lands' && x.plan.from) return wholeFlight(theirs, x.plan.from)
    if (x.plan.does === 'leads') return wholeFlight(x.aircraft ?? theirs, x.plan.from)
    // From the runway of the pilot, and out by another point than theirs.
    if (x.plan.does === 'departs') return { ...wholeFlight(x.aircraft ?? theirs, undefined, gatesFor(gates!, 'parking').find((gate) => (gate.runway ?? own.runway) === own.runway && gate.point !== own.gate?.name && gate.point !== own.downwindGate?.name)?.point), others: [x] }
    // By another point than the pilot, where there is one.
    if (x.plan.does === 'passes') {
      const { from: way, wingmen, stand } = x.plan
      const outs = way ? [] : gatesFor(gates!, 'parking').filter((gate) => (gate.runway ?? own.runway) === own.runway)
      const out = outs.find((gate) => gate.point !== own.gate?.name && gate.point !== own.downwindGate?.name) ?? outs[0]
      return { ...wholeFlight(x.aircraft ?? mine, way, out?.point, { callsign: { name: x.callsign.short }, wingmen }), callsign: x.callsign, stand }
    }
    if (x.plan.does === 'moves') return { ...wholeFlight(x.aircraft ?? mine, x.plan.from, undefined, { callsign: { name: x.callsign.short }, wingmen: x.plan.wingmen, points: own.points }), callsign: x.callsign, stand: x.plan.stand }
    return x.aircraft && x.aircraft !== theirs ? { ...flownIn(x.aircraft, alone), others: [x] } : undefined
  }
  const mineToday: Scenario = {
    ...own,
    ...(landing && { landing }),
    // Alone in its own flight: where the others are is asked in the one of the pilot.
    others: own.others.map((x) => {
      const flies = itsOwn(x)
      return flies ? { ...x, flies } : x
    }),
    ...(theirs !== mine && { theirs: flownIn(theirs, alone) }),
  }
  if (exercise.arrival?.value.points?.across && !flight?.across) {
    const { theirs: type, others } = mineToday
    const across = loadScenario(id, conditions, { ...(flight ?? QUIET), across: true })
    mineToday.across = { ...across, others, theirs: type ?? own, apart: mineToday }
  }
  return mineToday
}

/**
 * The same place and the same weather, for the other aircraft: they have their own type, whatever the pilot flies. `callsign`:
 * of which one. Absent: of the one that flies laps, or that lands first.
 */
export const theirsOf = (s: Scenario, callsign?: string): Scenario =>
  (callsign !== undefined && whoIs(s, callsign)?.flies) || (s.theirs ?? s)

/** What the pilot asks for. The start, the direction and the traffic: for an exercise that has them. */
export interface Wishes {
  start: Flight['start']
  from: Direction | 'any'
  /** With a tower, nobody is drawn: it makes the pilot wait for somebody, or not. */
  traffic: 'any' | 'none' | 'some'
  /** The others come and go during the whole flight: see `Movement`. Absent, as before: one at most, that flies laps without an end. */
  movements?: boolean
  /** The others may make mistakes. */
  slips?: boolean
  /** See `Flight`. */
  stops?: boolean
  callsign?: ChosenCallsign
  aircraft?: string
  points?: boolean
  wingmen?: Wingmen
  together?: boolean
  /** An arrival begins on the way back from a mission, where the exercise has one. */
  mission?: boolean
}

/** Where this flight comes from: what the pilot asked for, or what was drawn. Back from a mission, only from where it can. */
function wayIn(exercise: Exercise, wishes: Wishes, drawn: Direction): { from: Direction; mission?: true } {
  const from = wishes.from === 'any' ? drawn : wishes.from
  if (!wishes.mission || !exercise.mission || exercise.follows || wishes.start !== 'arrival') return { from }
  const ways = exercise.mission.value.from
  if (ways.includes(from)) return { from, mission: true }
  // No other draw: the rest of the flight is the same as without a mission.
  return wishes.from === 'any' ? { from: ways[directions.indexOf(from) % ways.length]!, mission: true } : { from }
}

/** About the longest time between two calls that name the runway. */
const ANYWHERE_S = 180

/** Who else is there, and what the pilot knows. `random`: see `drawConditions`. */
function drawFlight(exercise: Exercise, wishes: Wishes, random: () => number): Flight {
  const { arrival, traffic, helicopter } = exercise
  const start = arrival ? wishes.start : 'parking'
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const drawn = pick(directions)
  const way = start === 'parking' ? { from: undefined } : wayIn(exercise, wishes, drawn)
  const weatherKnown = random() >= (start === 'arrival' ? arrival!.value.noWeather : 0)
  const somebody = random() < (traffic?.value.share ?? 0)
  const others: Other[] = []
  if (traffic && (wishes.traffic === 'some' || (wishes.traffic === 'any' && somebody))) {
    // Early enough for the pilot to hear which runway they use.
    // Who takes off has the weather. Anywhere in its lap, the other one is also behind the pilot at times: see `turn` in `slips.ts`.
    // An arrival has half a minute to call: the other one talks before that.
    const [first, within] = start === 'arrival' && !wishes.points ? [3, 8] : [8, wishes.slips && start === 'parking' ? ANYWHERE_S : 20]
    const before = { call: Math.floor(random() * 3), s: first + Math.floor(random() * within) }
    // Only one: they never see the pilot, and a second one would leave no room to land between them.
    // Two aircraft never have the same name.
    const mine = callsignOf(wishes.callsign).short
    others.push({ callsign: otherThan(mine, pick(otherNames.filter((x) => x.short !== mine)).short), before })
  }
  const slips = traffic && wishes.slips ? drawSlips(traffic.value, wishes, start, others, random) : undefined
  const lands = helicopter && wishes.traffic !== 'none' ? drawHelicopter(helicopter.value, random) : undefined
  // Who comes alone is the only one there.
  const theirs = traffic && others.map((x) => typeOf(x.callsign.short, traffic.value.aircraft))[0] || slips?.visitor?.aircraft
  return { start, ...way, weatherKnown, others, theirs, callsign: wishes.callsign, aircraft: wishes.aircraft, points: wishes.points, wingmen: wishes.wingmen, together: wishes.together, slips, helicopter: lands }
}

function drawHelicopter({ share, offDeg, withinS }: NonNullable<Exercise['helicopter']>['value'], random: () => number): Helicopter | undefined {
  const comes = random() < share
  const name = helicopterNames[Math.floor(random() * helicopterNames.length)]
  if (!comes || !name) return undefined
  return { callsign: callsignOf({ name: name.short }, helicopterNames), t: Math.floor(random() * withinS), offDeg: Math.round((2 * random() - 1) * offDeg) }
}

/** More calls than in most flights. After that, they start again. */
const DRAWN_CALLS = 40

function drawSlips({ slips: shares, aircraft: types }: NonNullable<Exercise['traffic']>['value'], wishes: Wishes, start: Flight['start'], others: Other[], random: () => number): Slips {
  const calls = Array.from({ length: DRAWN_CALLS }, () => ({ runway: random() < shares.runway, turn: random() < shares.turn }))
  const comes = random() < shares.visitor
  // Nobody comes between the aircraft of a flight.
  if (!comes || wishes.traffic === 'none' || wishes.wingmen) return { calls }
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const taken = [callsignOf(wishes.callsign).short, ...others.map((x) => x.callsign.short)]
  const { short, spoken } = pick(otherNames.filter((x) => !taken.includes(x.short)))
  // After going around it flies the circuit: two aircraft there would leave the pilot no room.
  const when = others.length ? 'holding' : pick(start === 'parking' ? (['takeoff', 'landing'] as const) : (['landing'] as const))
  return { calls, visitor: { callsign: { short, spoken }, when, aircraft: typeOf(short, types), ...(when !== 'holding' && { far: true }) } }
}

/** Its flight began up to that long before the one of the pilot, in seconds. At least the shortest one: its first call is over, and nobody appears on the way. */
const BESIDE_S = { arrival: [30, 400], parking: [30, 90] } as const
/** `ways`: where it may come from, or nothing to take off. `taken`: the names of the others. */
function drawBeside(ways: readonly (Direction | undefined)[], taken: readonly string[], types: readonly string[], random: () => number): Beside {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const from = pick(ways)
  const { short, spoken } = pick(otherNames.filter((x) => !taken.includes(x.short)))
  const [least, most] = BESIDE_S[from ? 'arrival' : 'parking']
  return { callsign: { short, spoken }, t: -(least + Math.floor(random() * (most - least))), ...(from && { from }), aircraft: typeOf(short, types) ?? types[0]! }
}

/** Who comes from there goes in by another point than the pilot, who may be waiting above theirs, and lands on the same runway. */
const otherWays = (gates: Gates, from: Direction): Direction[] => {
  const by = (x: Direction) => gatesFor(gates, 'arrival').find((gate) => gate.from.includes(x))
  return directions.filter((x) => by(x) !== by(from) && by(x)?.runway === by(from)?.runway)
}

/** `first`: who lands before the pilot. Without anybody, somebody may take off instead: never both. */
function drawQueue(shares: { departs: number; leads: number; close: number }, gates: Gates, { start, from, first }: { start: Flight['start']; from: Direction; first?: string }, mine: string, types: readonly string[], random: () => number): Queue | undefined {
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const { short, spoken } = pick(otherNames.filter((x) => x.short !== mine && x.short !== first))
  const it = { callsign: { short, spoken }, aircraft: typeOf(short, types) ?? types[0]! }
  if (!first) return random() < shares.departs ? { departs: it } : undefined
  if (start === 'parking') return undefined
  const ways = otherWays(gates, from)
  const [leads, close] = [random() < shares.leads && ways.length > 0, random() < shares.close]
  return leads || close ? { ...(leads && { leads: { ...it, from: pick(ways) } }), ...(close && { close }) } : undefined
}

/** One mistake at most in each exchange. */
function drawTowerSlips(shares: NonNullable<Exercise['landsFirst']>['value']['slips'], random: () => number): TowerSlips {
  return Object.fromEntries(landerCalls.flatMap((call) => {
    let left = random()
    const kind = towerSlipKinds.find((x) => (left -= shares[x]) < 0)
    return kind ? [[call, kind]] : []
  }))
}

/** The exercise with a new weather and new traffic, when it draws them. `random`: see `drawConditions`. */
export function newFlight(id: string, random: () => number, wishes: Wishes = { start: 'parking', from: 'any', traffic: 'any' }): Scenario {
  const { weather, wind, airfield, arrival, landsFirst, qnhHpa, follows, ils } = must(exercises[id], `exercise ${id}`)
  if (follows && !wishes.wingmen) wishes = { ...wishes, wingmen: 1 }
  const field = must(airfields[airfield], `airfield ${airfield}`)
  const runways = windRunways(field).map((x) => x.deg)
  const byTower = arrival?.value.points?.tower
  const complete = (weatherNow: Conditions | undefined, flight: Flight) => (wishes.movements ? withMovements(id, weatherNow, flight, wishes.traffic, random) : loadScenario(id, weatherNow, flight))
  if (byTower) {
    const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
    // The wind may close some of them, and it is drawn later.
    const nth = random()
    const drawn = { from: pick(directions), waits: random() < (byTower.wait?.share ?? 0) }
    if (wishes.traffic === 'none') drawn.waits = false
    // Four aircraft always come for a break. The others may not: the tower makes them wait before the zone, or they would see nobody.
    if (wishes.traffic === 'some' && byTower.wait) drawn.waits = !byTower.taken || wishes.wingmen !== 3 || random() < 0.5
    const way = wayIn(exercises[id]!, wishes, drawn.from)
    const { from } = way
    // Drawn for a flight only: the others stay as they were.
    const taken = Boolean(byTower.taken && wishes.start === 'arrival' && wishes.wingmen && !drawn.waits && wishes.traffic !== 'none') && (wishes.traffic === 'some' || random() < byTower.taken!.share)
    const blows = wind && 'stepDeg' in wind.value && { wind: drawWind(wind.value, runways, random) }
    const gates = openGates(byTower.gates, field, blows ? blows.wind : undefined)
    const outs = gatesFor(gates, 'parking')
    const gate = outs[Math.floor(nth * outs.length)]!.point
    // Drawn last: the rest of a flight does not depend on it.
    const lands = landsFirst && wishes.start === 'parking' && wishes.traffic !== 'none' && (wishes.traffic === 'some' || random() < landsFirst.value.share)
    const somebody = lands || (wishes.start === 'arrival' && (drawn.waits || taken))
    const first = somebody ? pick(otherNames.filter((x) => x.short !== callsignOf(wishes.callsign).short)).short : undefined
    const theirs = first && typeOf(first, exercises[id]!.aircraft)
    const drawnQnh = qnhHpa && drawWhole(qnhHpa.value.drawn, random)
    const firstSlips = first && wishes.slips && landsFirst ? drawTowerSlips(landsFirst.value.slips, random) : undefined
    const comes = first ? comesFrom(exercises[id]!, gates, wishes.start, from) : []
    const firstFrom = comes.length ? pick(comes) : undefined
    const beside = byTower.beside && wishes.traffic !== 'none' && random() < byTower.beside.share
      ? drawBeside(comesBeside(gates, wishes.start, from), [callsignOf(wishes.callsign).short, ...(first ? [first] : [])], exercises[id]!.aircraft, random)
      : undefined
    const queue = byTower.queue && !wishes.wingmen && !follows && wishes.traffic !== 'none'
      ? drawQueue(byTower.queue, gates, { start: wishes.start, from, first }, callsignOf(wishes.callsign).short, exercises[id]!.aircraft, random)
      : undefined
    const drawnFlight: Flight = { ...QUIET, ...(wishes.stops && { stops: true }), start: wishes.start, callsign: wishes.callsign, aircraft: wishes.aircraft, gate, ...drawn, ...(queue && { queue }), ...(beside && { beside }), ...(firstFrom && { firstFrom }), taken, wingmen: wishes.wingmen, together: wishes.together, ...way, ...blows, first, ...(firstSlips && { firstSlips }), theirs, qnhHpa: drawnQnh }
    return complete(undefined, drawnFlight)
  }
  if (!weather) {
    const ilsSide = ils && ilsSides[Math.floor(random() * ilsSides.length)]
    return loadScenario(id, undefined, { ...QUIET, callsign: wishes.callsign, aircraft: wishes.aircraft, ilsSide, qnhHpa: qnhHpa && drawWhole(qnhHpa.value.drawn, random) })
  }
  const conditions = drawConditions(weather.value, runways, random)
  const flight = { ...drawFlight(exercises[id]!, wishes, random), ...(wishes.stops && { stops: true }) }
  return complete(conditions, flight)
}

/** This flight, with those who come and go. The weather is the one of the flight: they use its runway. */
export const withMovements = (id: string, conditions: Conditions | undefined, flight: Flight, traffic: Wishes['traffic'], random: () => number): Scenario =>
  loadScenario(id, conditions, traffic === 'none' ? flight : conditions ? drawComings(id, conditions, flight, traffic, random) : drawPassings(id, flight, random))

/** The same with a tower. */
function drawPassings(id: string, flight: Flight, random: () => number): Flight {
  const exercise = exercises[id]!
  const { gates: all, comes } = exercise.arrival?.value.points?.tower ?? {}
  if (!all || !comes) return flight
  const gates = openGates(all, must(airfields[exercise.airfield], `airfield ${exercise.airfield}`), flight.wind)
  const { first, beside, queue, start, from } = flight
  const names = [callsignOf(flight.callsign).short, first, beside?.callsign.short, queue?.leads?.callsign.short, queue?.departs?.callsign.short]
  const movements = drawPassing((x) => loadScenario(exercise.follows ?? id, undefined, { ...flight, movements: x }), comes, {
    start,
    busy: Boolean(queue),
    flight: Boolean(flight.wingmen),
    ways: passingWays(exercise, gates, start, from!, flight.gate!),
    free: freeNames(exercise.aircraft, names),
  }, random)
  return movements.length ? { ...flight, movements } : flight
}

/** The names that nobody has, with what they usually fly. */
export const freeNames = (types: readonly string[], taken: readonly (string | undefined)[]) => otherNames.flatMap(({ short, spoken }) => {
  const aircraft = typeOf(short, types)
  return aircraft && !taken.includes(short) ? [{ callsign: { short, spoken }, aircraft }] : []
})

/**
 * With a tower, where the others may come from, or nothing to take off: on the runway of the pilot, and by another point than theirs.
 * Where nobody lands the way they take off, nobody else takes off: see the data of Batumi.
 */
function passingWays({ runwayUse }: Exercise, gates: Gates, start: Flight['start'], from: Direction, gate: string): (Direction | undefined)[] {
  const use = runwayUse?.value
  const faces = use && use.takeoff !== use.landing
  const by = (x: Direction) => gatesFor(gates, 'arrival').find((y) => y.from.includes(x))
  const mine = start === 'parking' ? gatesFor(gates, 'parking').find((x) => x.point === gate)?.runway : by(from)?.runway
  const comes = start === 'arrival' ? otherWays(gates, from) : directions.filter((x) => by(x) && by(x)!.runway === mine && by(x)!.point !== gate)
  const out = gatesFor(gates, 'parking').some((x) => x.runway === mine && (start === 'parking' || x.point !== by(from)?.point))
  return [...comes, ...(out && !faces ? [undefined] : [])]
}

/** The same for a pilot who stays on the parking, by the way out that was drawn for them. */
export function waysAround({ exercise, airfield, start, from }: Scenario, { wind, gate }: Flight): (Direction | undefined)[] {
  const all = must(exercise.arrival?.value.points?.tower, `tower of ${exercise.id}`).gates
  return passingWays(exercise, openGates(all, airfield, wind), start, from, gate!)
}

/** In so many arrivals without the weather, somebody who is there says the runway in use soon enough. */
const HEARD_SHARE = 0.7

/** The flight where the others are: the one of the leader, for a wingman. */
const led = (s: Scenario): Scenario => s.leads ?? s

/** This flight, with those who come and go. */
function drawComings(id: string, conditions: Conditions, flight: Flight, wanted: Wishes['traffic'], random: () => number): Flight {
  const { traffic } = exercises[id]!
  if (!traffic) return flight
  // Nobody flies laps without an end beside them.
  flight = { ...flight, others: [], theirs: flight.slips?.visitor?.aircraft ?? aircraftFor(exercises[id]!, flight.aircraft) }
  const { aircraft: types, movements: shares } = traffic.value
  const visitor = flight.slips?.visitor
  const taken = [callsignOf(flight.callsign).short, visitor?.callsign.short, flight.helicopter?.callsign.short]
  const free = freeNames(types, taken)
  const some = wanted === 'some'
  // As it usually goes: nobody else is on the same way at the same time.
  const pilot: Movement | undefined = flight.start === 'arrival' && flight.from ? { callsign: callsignOf(flight.callsign), aircraft: aircraftFor(exercises[id]!, flight.aircraft), t: 0, from: flight.from, laps: 0, then: 'lands', wingmen: flight.wingmen, stand: 0 } : undefined
  // An arrival has half a minute to call: the other one talks before that.
  const heard = !flight.weatherKnown && (some || random() < HEARD_SHARE)
  const says = heard ? (flight.points ? [8, 28] as const : [3, 11] as const) : undefined
  const { movements, heard: named } = drawMovements((x) => led(loadScenario(id, conditions, { ...flight, movements: x })), shares, { start: flight.start, pilot, flight: Boolean(flight.wingmen), some, says, free }, random)
  if (!movements.length) return flight
  return {
    ...flight,
    movements,
    ...(says && named && { heardRunway: true }),
    // Somebody who comes only for a mistake waits at the holding point: the final is for those who land.
    ...(visitor && { slips: { calls: flight.slips!.calls, visitor: { callsign: visitor.callsign, when: 'holding', aircraft: visitor.aircraft } } }),
  }
}

/** Every wind that the tower may give in this exercise, when it is drawn: each direction and each speed at least once. */
export const everyWindOf = ({ exercise: { wind }, airfield }: Scenario): Wind[] =>
  (wind && 'stepDeg' in wind.value ? everyWind(wind.value, windRunways(airfield).map((x) => x.deg)) : [])

/** Every QNH that the tower may give in this exercise. */
export function everyQnhOf({ exercise: { qnhHpa } }: Scenario): number[] {
  const [min, max] = qnhHpa?.value.drawn ?? [0, -1]
  return Array.from({ length: max - min + 1 }, (_, i) => min + i)
}

const STEADY_KT = 8
/** A light wind along each end of the runway, always the same. `limits`: of an exercise that draws it, which has none stronger. */
const steadyWinds = (field: Airfield, limits?: DrawnWind): Wind[] => {
  const { stepDeg, windKt } = limits ?? { stepDeg: 1, windKt: [0, STEADY_KT] }
  return windRunways(field).map(({ deg }) => ({ fromDeg: norm360(Math.round(deg / stepDeg) * stepDeg) || 360, kt: Math.min(STEADY_KT, windKt[1]) }))
}

/** An ordinary weather for each end of the runway, always the same: for the sounds, the sources and the tests. */
const steadyConditions = (field: Airfield): Conditions[] =>
  steadyWinds(field).map((wind) => ({
    wind, temperatureC: 15, dewPointC: 8, qnhHpa: 1013,
  }))

/** The exercise with each runway it may use. */
export function everyRunway(id: string): Scenario[] {
  const exercise = must(exercises[id], `exercise ${id}`)
  const field = must(airfields[exercise.airfield], `airfield ${exercise.airfield}`)
  if (exercise.weather) return steadyConditions(field).map((x) => loadScenario(id, x))
  if (exercise.wind && 'stepDeg' in exercise.wind.value) return steadyWinds(field, exercise.wind.value).map((wind) => loadScenario(id, undefined, { ...QUIET, wind }))
  return [loadScenario(id)]
}

/** The exercise with each aircraft, each runway and each direction, by the reporting points, and with wingmen: together, they have every sentence a pilot may say. */
export const everyFlight = (id: string): Scenario[] =>
  must(exercises[id], `exercise ${id}`).aircraft.flatMap((plane) =>
    everyRunway(id).flatMap((s): Scenario[] =>
      (s.gate ? towerFlights(s, plane) : s.ils ? ilsSides.map((ilsSide) => ({ ilsSide })) : s.tacan ? [{}] : [
        ...(s.exercise.arrival ? directions : [undefined]).map((from) => ({ from })),
        ...(s.exercise.arrival?.value.points ? [{ points: true }] : []),
        ...wingmenOf(s.exercise, s.aircraft).flatMap((wingmen) => [
          ...[...directions.map((from) => ({ from })), { points: true }].map((x) => ({ ...x, wingmen, start: 'arrival' as const })),
          ...[false, true].map((points) => ({ points, wingmen, start: 'parking' as const })),
        ]),
      ]).filter((x) => !s.leads || ('wingmen' in x && x.wingmen))
        // The briefing that a wingman reads back says how two aircraft take off.
        .flatMap((x: Partial<Flight>) => (s.leads && x.wingmen === 1 && x.start !== 'arrival' ? [x, { ...x, together: true }] : [x])).map((x) => loadScenario(id, s.conditions, { ...QUIET, ...x, aircraft: plane, wind: s.wind })).flatMap((x) => (x.across ? [x, x.across] : [x])),
    ),
  )

/** With a tower: out by each point, and in from each direction. */
const towerFlights = (s: Scenario, theirs: string): Partial<Flight>[] => {
  const { gates: all, wait, taken, beside, queue, comes: passes } = s.exercise.arrival!.value.points!.tower!
  const gates = openGates(all, s.airfield, 'stepDeg' in s.exercise.wind!.value ? s.wind : undefined)
  const names = otherNames.filter((x) => x.short !== callsignOf().short)
  const [first, other] = [names[0]!.short, { callsign: names[1]!, aircraft: theirs }]
  const outs = gatesFor(gates, 'parking')
  // One way out for each runway that the points give.
  const oneEach = outs.filter((x, i) => outs.findIndex((y) => y.runway === x.runway) === i).map((x) => x.point)
  const comes = (start: Flight['start'], from: Direction) => comesFrom(s.exercise, gates, start, from).slice(0, 1).map((firstFrom) => ({ firstFrom }))[0]
  return [
    // Behind another aircraft: of the same type as the pilot, so that each type is there once.
    ...(s.exercise.landsFirst && !s.exercise.only ? oneEach.flatMap((gate) => [0, ...wingmenOf(s.exercise, s.aircraft)].map((wingmen) => ({ gate, wingmen: wingmen as Wingmen, first: otherNames.find((x) => x.short !== callsignOf().short)!.short, theirs, ...comes('parking', 'south') }))) : []),
    ...(s.exercise.only ? [] : outs.flatMap(({ point }) => [0, ...wingmenOf(s.exercise, s.aircraft)].map((wingmen) => ({ gate: point, wingmen: wingmen as Wingmen })))),
    ...([0, ...wingmenOf(s.exercise, s.aircraft)] as const).flatMap((wingmen) => directions.map((from) => ({ start: 'arrival' as const, from, wingmen }))),
    // Somebody uses the runway beside, in each way.
    ...(beside ? (['parking', 'arrival'] as const).flatMap((start) => directions.slice(0, start === 'parking' ? 1 : undefined).flatMap((from) =>
      comesBeside(gates, start, from).map((way) => ({ start, from, beside: { callsign: otherNames.find((x) => x.short !== callsignOf().short)!, t: -30, ...(way && { from: way }), aircraft: theirs } })))) : []),
    // Somebody comes, or goes: alone, two, or four.
    ...(passes && !s.exercise.follows ? [0, ...wingmenOf(s.exercise, s.aircraft)].flatMap((wingmen) => {
      const it = (from?: Direction): Movement => ({ callsign: names[1]!, aircraft: theirs, t: -30, ...(from && { from }), laps: 0, then: from ? 'lands' : 'leaves', ...(wingmen && { wingmen: wingmen as Wingmen }), stand: -4 })
      return [...outs.map(({ point }) => ({ gate: point, movements: [it()] })), ...directions.map((from) => ({ movements: [it(from)] }))]
    }) : []),
    // Several aircraft use the runway before them, all of the same type as the pilot.
    ...(queue && !s.exercise.follows ? [
      ...(s.exercise.only ? [] : oneEach.map((gate) => ({ start: 'parking' as const, gate, queue: { departs: other } }))),
      ...directions.map((from) => ({ start: 'arrival' as const, from, queue: { departs: other } })),
      ...directions.map((from) => ({ start: 'arrival' as const, from, waits: true, first, theirs, queue: { close: true as const, ...otherWays(gates, from).slice(0, 1).reduce((_, way) => ({ leads: { ...other, from: way } }), {}) } })),
    ] : []),
    // Somebody is in the circuit before them.
    ...(wait ? directions : []).flatMap((from) => [{ start: 'arrival' as const, from, waits: true, ...comes('arrival', from) }, ...(taken ? wingmenOf(s.exercise, s.aircraft).slice(0, 1) : []).map((wingmen) => ({ start: 'arrival' as const, from, wingmen, taken: true, ...comes('arrival', from) }))]),
  ]
}

/** The exercises that a pilot may fly, in the order of the list. */
export const exerciseIds = Object.values(exercises).filter((x) => !x.retired).toSorted((a, b) => a.order - b.order).map((x) => x.id)

/** The flight where the others are: for the last wingman, the one of their leader. */
export const worldOf = (s: Scenario): Scenario => s.leads ?? s

/** In a flight, the pilot leads, or flies the last wingman. */
export const roles = ['leader', 'wingman'] as const
export type Role = (typeof roles)[number]

/**
 * The exercise with this beginning, on an airfield with a tower or without one. `manned`: a controller is on duty in the tower
 * of an airfield that usually has nobody there. `role`: whom the pilot flies. `airfield`: this one. Otherwise, the first of the list. Never an approach by the ILS or the TACAN. Absent: there is none yet.
 */
export const exerciseFor = (start: Wishes['start'], controlled: boolean, manned = false, role: Role = 'leader', airfield?: string): string | undefined =>
  exerciseIds.find((id) => {
    const { station, only, arrival, follows, ils, tacan, ...x } = exercises[id]!
    return !ils && !tacan && Boolean(follows) === (role === 'wingman') && (!airfield || x.airfield === airfield) && Boolean(station) === manned && (manned || x.controlled === controlled) && (start === 'parking' ? !only : arrival)
  })

/** Position in the circuit: `along` from the threshold, `out` from the centre line towards the circuit side. */
export function inCircuit(s: Scenario, p: Point): { along: number; out: number } {
  const { along, right } = onAxis(s.world.runway, p)
  return { along, out: right * s.circuitSign }
}

/** What an aircraft looks like in this phase. The speed brakes are open on the final only. */
export const phaseOf = (s: Scenario, name: PhaseName) => ({
  ...must(s.aircraft.phases[name], `${name} of ${s.aircraft.id}`).value,
  speedBrake: name === 'final' ? (s.aircraft.speedBrakes?.final.value ?? 0) : 0,
})

/**
 * How far before the threshold an aircraft turns to the runway, from a downwind leg at this distance: once the threshold is
 * 45° behind. A circuit published on the chart comes first.
 */
export const turnsAtM = (s: Scenario, out: number): number => s.airfield.circuits[s.runway]!.value.turnM ?? out

export const magnetic = (s: Scenario, trueDeg: number) =>
  norm360(trueDeg - s.airfield.magneticVariationDeg.value)

/** Usual place of the initial point, from the threshold. By the reporting points, it is the one of the chart. */
const INITIAL_M = 3 * NM_TO_M
/** Distance between the centre line and the holding point where the exercise starts. */
export const HOLDING_POINT_M = 75
export const HOLDING_ALONG_M = 20
/** Between two aircraft at the parking. */
export const STAND_M = 45
/** The exits cut the runway in that many equal parts. */
const EXITS = 6

/** The places of the ground the aircraft taxis to. A drawing, not a survey: see `ground` in the exercise. */
export function places(s: Strip & Pick<Scenario, 'exercise' | 'stand'>) {
  const { taxiwayM, parkingM } = s.exercise.ground?.value ?? { taxiwayM: 0, parkingM: 0 }
  const at = (along: number, out: number) => fromAxis(s.world.runway, along, out * s.apronSign)
  const middle = s.runwayLengthM / 2
  const asideM = (s.stand ?? 0) * STAND_M
  const parkingAlong = (s.apronAt ? onAxis(s.world.runway, s.apronAt).along : middle) + asideM
  return {
    at,
    /** Where the exits of the runway are, from the threshold: the same ones for both directions. */
    exits: Array.from({ length: EXITS - 1 }, (_, i) => ((i + 1) * s.runwayLengthM) / EXITS),
    parking: s.apronAt ? fromAxis({ ...s.apronAt, deg: s.world.runway.deg }, asideM, 0) : at(parkingAlong, parkingM),
    parkingTurn: at(parkingAlong, taxiwayM),
    /** Beyond the end of a runway that has no apron of its own. */
    parkingAlong,
    holdingPoint: at(HOLDING_ALONG_M, HOLDING_POINT_M),
    holdingTurn: at(HOLDING_ALONG_M, taxiwayM),
    otherEnd: at(s.runwayLengthM - HOLDING_ALONG_M, HOLDING_POINT_M),
    otherTurn: at(s.runwayLengthM - HOLDING_ALONG_M, taxiwayM),
  }
}

/** The second of flight when the exercise begins. */
export const startT = (s: Scenario): number => (s.mission ? -s.mission.startS : 0)

/** Before the beginning of an ordinary arrival: back along its track, so that it is there at the second zero. */
function missionState(s: Scenario): FlightState {
  const there = arrivalState(s)
  const now = { ...there, t: startT(s), headingDeg: headingForTrack(there.headingDeg, there.speedKt, s.world.wind) }
  const v = groundVelocity(now, s.world.wind)
  return { ...now, x: there.x + v.x * now.t, y: there.y + v.y * now.t }
}

export function startState(s: Scenario): FlightState {
  if (s.start === 'arrival') return s.mission ? missionState(s) : arrivalState(s)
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
    speedBrake: 0,
    onGround: true,
  }
}

/**
 * The same call for the runway that somebody may take for this one, with the side of its circuit: the one beside it, or else its other
 * end. Without a tower, both runways side by side are in use: only the other end is a mistake that a pilot can hear.
 */
export const onOtherRunway = (s: Scenario, text: string): string =>
  text.replace(new RegExp(`\\b${s.runway}\\b`), (s.exercise.controlled && s.parallel?.runway) || s.otherRunway).replace(s.interpolate('main {side}'), s.interpolate(s.exercise.controlled && s.parallel ? 'main {otherSide}' : 'main {farSide}'))

/** The labels of a pilot message, in order. With this intention, when the message announces one. `null`: with none, where the data allow it. */
export const wordsOf = (line: PilotLine, intent?: string | null): string[] =>
  line.elements.flatMap((e) => {
    if ('text' in e) return [e.text]
    if ((intent === null && e.optional) || (e.without && intent === e.without)) return []
    const { text, then } = e.choices.find((x) => x.intent === intent) ?? e.choices[0]!
    return [text, ...(then ? [then.text] : [])]
  })

/** The exact words of a pilot message. */
export const sentence = (line: PilotLine, intent?: string | null) => {
  const words = wordsOf(line, intent).join(', ') + '.'
  return words.charAt(0).toUpperCase() + words.slice(1)
}
