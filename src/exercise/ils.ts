/**
 * The approach by the ILS, as an exercise in procedure and radio. The flight begins beside the line of the runway, far from
 * it. The controller gives a heading that meets that line, then the pilot follows it. Everything is measured `along` the
 * runway from its threshold, and `right` of its line. The end of an approach by the TACAN is the same, from the turn to that line on.
 */
import type { Airfield, Exercise } from '../data/schema'
import { arcM, groundVelocity, heightFt, turnRadius, usualBank, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, KT_TO_MS, NM_TO_M, norm360, onAxis, turnTo } from '../sim/geo'
import { fromField } from './arrival'
import { SLOPE_DEG, slopeHeightFt, slopeSeenDeg } from './slope'
import type { Scenario } from './scenario'
import { reachedTacan, slantNm } from './tacan'

/** Which side of the line the flight comes from, as seen by an aircraft that lands. */
export const ilsSides = ['left', 'right'] as const
export type IlsSide = (typeof ilsSides)[number]

export interface IlsApproach {
  side: IlsSide
  /** The heading that the controller gives: magnetic. */
  vectorDeg: number
}

/** A controller gives headings in tens of degrees. */
const VECTOR_STEP_DEG = 10
export function ilsApproach({ ils }: Exercise, field: Airfield, side: IlsSide = 'left'): IlsApproach | undefined {
  if (!ils) return undefined
  if (!field.ils) throw new Error(`${field.id} has no ILS`)
  const { courseDeg } = field.ils.value
  const wanted = courseDeg + (side === 'left' ? 1 : -1) * ils.value.interceptDeg
  return { side, vectorDeg: norm360(Math.round(wanted / VECTOR_STEP_DEG) * VECTOR_STEP_DEG) || 360 }
}

function valuesOf(s: Scenario) {
  const { ils } = s.exercise
  if (!ils || !s.ils) throw new Error(`${s.exercise.id} has no ILS approach`)
  return { ...ils.value, ...s.ils }
}

/** The heading of the controller, true. */
export const vectorTrue = (s: Scenario): number => norm360(valuesOf(s).vectorDeg + s.airfield.magneticVariationDeg.value)

/** That far before the threshold, an aircraft beside the line takes the heading to meet it at the right place. */
function vectorAlong(s: Scenario, rightM: number, speedKt: number): number {
  const angle = (Math.abs(turnTo(s.world.runway.deg, vectorTrue(s))) * Math.PI) / 180
  const turnM = turnRadius(speedKt, usualBank(speedKt, s.world.performance)) * Math.tan(angle / 2)
  return -(valuesOf(s).meetsNm * NM_TO_M + Math.abs(rightM) / Math.tan(angle) + turnM)
}

/** The speed that `startNm` is for. A faster aircraft begins further: the pilot has as much time to talk. */
const USUAL_KT = 250
/** Along the runway line, beside it. */
export function ilsPlace(s: Scenario, speedKt: number) {
  const { side, besideNm, startNm } = valuesOf(s)
  const right = (side === 'left' ? -1 : 1) * besideNm * NM_TO_M
  const vector = vectorAlong(s, right, speedKt)
  const along = vector - (startNm * NM_TO_M + vectorAlong(s, right, USUAL_KT)) * Math.max(speedKt / USUAL_KT, 1)
  return { ...fromAxis(s.world.runway, along, right), headingDeg: s.world.runway.deg }
}

/** The turn to the runway line begins that far from it, for the angle that is left to turn. */
const joinM = (s: Scenario, state: FlightState): number => {
  const v = groundVelocity(state, s.world.wind)
  const track = (Math.atan2(v.x, v.y) * 180) / Math.PI
  return ilsArcM(s, state) * (1 - Math.cos((turnTo(track, s.world.runway.deg) * Math.PI) / 180))
}
export const ilsArcM = (s: Scenario, { speedKt }: FlightState) => arcM(speedKt, usualBank(speedKt, s.world.performance), s.world.wind)

/** Beyond that, the aircraft is not on its way along the line. */
const TOWARDS_DEG = 90
/** On the line: that close to it, and to its direction. */
const ON_LINE = { m: 100, deg: 5 }
/** The pilot gets ready this long before the slope. */
const NEAR_GLIDE_S = 25

/** What both kinds of approach say. `slopeFt`: nobody gets ready for the slope above that altitude. */
function lastPartOf(s: Scenario): { side: IlsSide; gearNm: number; slopeFt: number } {
  const { tacan } = s.exercise
  if (tacan && s.tacan) return { side: s.tacan.side, gearNm: tacan.value.gearNm, slopeFt: tacan.value.finalFt + LEVEL_FT }
  return { ...valuesOf(s), slopeFt: Infinity }
}
const LEVEL_FT = 50

export const approachEvents = ['vectorPlace', 'nearIaf', 'arcTurn', 'nearLocalizer', 'onLocalizer', 'stepDown', 'leavingLevel', 'nearGlide', 'gearPoint'] as const
type ApproachEvent = (typeof approachEvents)[number]

/** Has the aircraft reached this place of the approach? */
export function reachedApproach(s: Scenario, state: FlightState, orders: Orders, event: ApproachEvent): boolean {
  const { along, right } = onAxis(s.world.runway, state)
  if (state.onGround || along >= 0) return false
  const v = groundVelocity(state, s.world.wind)
  const offDeg = Math.abs(turnTo((Math.atan2(v.x, v.y) * 180) / Math.PI, s.world.runway.deg))
  const onLine = Math.abs(right) < ON_LINE.m && offDeg < ON_LINE.deg
  switch (event) {
    case 'vectorPlace':
      return along >= vectorAlong(s, right, state.speedKt)
    case 'nearLocalizer':
      // On the heading of the controller or on the arc, or past the line already. An arc ends a little beyond the perpendicular of the line.
      return (orders.lateral.mode === 'orbit' || (orders.lateral.mode === 'heading' && offDeg < TOWARDS_DEG)) && (Math.abs(right) <= joinM(s, state) || right > 0 !== (lastPartOf(s).side === 'right'))
    case 'onLocalizer':
      return onLine
    case 'nearGlide':
      return onLine && state.altitudeFt <= lastPartOf(s).slopeFt && heightFt(state, s.world) >= slopeHeightFt(along + state.speedKt * KT_TO_MS * NEAR_GLIDE_S)
    case 'gearPoint':
      return onLine && along >= -lastPartOf(s).gearNm * NM_TO_M
    case 'nearIaf':
    case 'arcTurn':
    case 'stepDown':
    case 'leavingLevel':
      return reachedTacan(s, state, event, onLine)
  }
}

/** What the DME shows, in miles: to the threshold on an ILS approach, as the calls are given from there. To its beacon on a TACAN approach. Otherwise to the airfield, like the minutes of a first call. */
export const dmeNm = (s: Scenario, state: FlightState): number =>
  s.tacan ? slantNm(s.tacan.beacon, state, heightFt(state, s.world)) : (s.ils ? Math.hypot(onAxis(s.world.runway, state).along, onAxis(s.world.runway, state).right) : fromField(s, state).m) / NM_TO_M

/** The needles are at the edge of the dial from this angle on: usual values, for a localizer and for a glide. */
const FULL_SCALE_DEG = { localizer: 2.5, glide: 0.7 }
const needle = (deg: number, fullDeg: number) => Math.max(-1, Math.min(1, deg / fullDeg))

/**
 * What the instrument shows, from -1 to 1: the pilot flies towards the needles. `localizer`: 1, the line is on the right.
 * `glide`: 1, the slope is above the aircraft. Nothing: not received, on the ground or past the beacon.
 */
export function ilsNeedles(s: Scenario, state: FlightState): { localizer?: number; glide?: number } {
  const { along, right } = onAxis(s.world.runway, state)
  // The localizer is at the far end of the runway.
  const toBeaconM = s.runwayLengthM - along
  if (state.onGround || toBeaconM <= 0) return {}
  const seenDeg = slopeSeenDeg(along, heightFt(state, s.world))
  return {
    localizer: needle((Math.atan2(-right, toBeaconM) * 180) / Math.PI, FULL_SCALE_DEG.localizer),
    ...(seenDeg !== undefined && { glide: needle(SLOPE_DEG - seenDeg, FULL_SCALE_DEG.glide) }),
  }
}
