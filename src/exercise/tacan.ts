/**
 * The approach by the TACAN: an arc around the beacon, then the line of the runway. The pilot flies it without a heading from the
 * controller. What it shares with the approach by the ILS, once near the line of the runway, is in `ils.ts`.
 */
import type { Airfield, Exercise } from '../data/schema'
import { groundVelocity, headingForTrack, heightFt, turnRadius, usualBank, type FlightState, type Orbit } from '../sim/flight'
import { FT_TO_M, fromAxis, KT_TO_MS, NM_TO_M, norm360, onAxis, turnTo, type Axis, type Point } from '../sim/geo'
import { slopeHeightFt } from './slope'
import type { Scenario } from './scenario'

export interface TacanApproach {
  beacon: Point
  /** True bearing of the aircraft from the beacon, at the beginning of the arc. */
  startDeg: number
  /** The way of the turn along the arc: the beacon is on that side of the aircraft. */
  turn: 'left' | 'right'
  /** The side of the runway line where the aircraft comes from, as seen by an aircraft that lands. */
  side: 'left' | 'right'
}

export function tacanApproach({ tacan }: Exercise, field: Airfield, runway: Axis, place: (at: { lat: number; lon: number }) => Point): TacanApproach | undefined {
  if (!tacan) return undefined
  if (!field.tacan) throw new Error(`${field.id} has no TACAN`)
  const { arcNm, startRadialDeg } = tacan.value
  const beacon = place(field.tacan.value)
  const startDeg = norm360(startRadialDeg + field.magneticVariationDeg.value)
  return {
    beacon, startDeg,
    turn: turnTo(startDeg, runway.deg + 180) < 0 ? 'left' : 'right',
    side: onAxis(runway, fromAxis({ ...beacon, deg: startDeg }, arcNm * NM_TO_M, 0)).right > 0 ? 'right' : 'left',
  }
}

function valuesOf(s: Scenario) {
  const { tacan } = s.exercise
  if (!tacan || !s.tacan) throw new Error(`${s.exercise.id} has no TACAN approach`)
  return { ...tacan.value, ...s.tacan }
}

const metresTo = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
/** What the DME of a beacon on the ground shows, in miles: straight to it, so the height counts. */
export const slantNm = (beacon: Point, p: Point, heightFt: number): number => Math.hypot(metresTo(p, beacon), heightFt * FT_TO_M) / NM_TO_M
/** The same for an aircraft on the slope to the runway, that far from its threshold. For the texts. */
export const dmeOnSlope = ({ beacon }: TacanApproach, runway: Axis, toThresholdNm: number): number =>
  slantNm(beacon, fromAxis(runway, -toThresholdNm * NM_TO_M, 0), slopeHeightFt(-toThresholdNm * NM_TO_M))

/** The turn onto the arc begins that far before it: a quarter turn. */
const turnInM = (s: Scenario, speedKt: number) => turnRadius(speedKt, usualBank(speedKt, s.world.performance))

/** Far out on the radial where the arc begins, towards the beacon: this long before the turn, at this speed. */
export function tacanPlace(s: Scenario, speedKt: number) {
  const { beacon, startDeg, arcNm, startS } = valuesOf(s)
  const away = arcNm * NM_TO_M + turnInM(s, speedKt) + startS * speedKt * KT_TO_MS
  return { ...fromAxis({ ...beacon, deg: startDeg }, away, 0), headingDeg: headingForTrack(norm360(startDeg + 180), speedKt, s.world.wind) }
}

/** Along the arc. The aircraft comes from outside, so it first turns the other way. */
export function arcOrder(s: Scenario): Orbit {
  const { beacon, arcNm, turn } = valuesOf(s)
  return { mode: 'orbit', centre: beacon, radius: arcNm * NM_TO_M, turn, join: turn === 'left' ? 'right' : 'left' }
}

/** Below the altitude of the arc by that much: the aircraft has left it. */
const LEFT_FT = 100

/** Has the aircraft reached this place, before the last descent? `onLine`: established on the line of the runway. */
export function reachedTacan(s: Scenario, state: FlightState, event: 'nearIaf' | 'arcTurn' | 'stepDown' | 'leavingLevel', onLine: boolean): boolean {
  const { beacon, arcNm, callS, altitudeFt, stepDownDme } = valuesOf(s)
  if (state.onGround) return false
  const v = groundVelocity(state, s.world.wind)
  const toTurnM = metresTo(state, beacon) - arcNm * NM_TO_M - turnInM(s, state.speedKt)
  switch (event) {
    case 'nearIaf':
      return toTurnM <= callS * Math.hypot(v.x, v.y)
    case 'arcTurn':
      return toTurnM <= 0
    case 'stepDown':
      return onLine && stepDownDme !== undefined && slantNm(beacon, state, heightFt(state, s.world)) <= stepDownDme
    case 'leavingLevel':
      return state.altitudeFt < altitudeFt - LEFT_FT
  }
}

/** The needle of the course is at the edge of the dial from this angle on: usual value. */
const FULL_COURSE_DEG = 10

/**
 * What the instrument shows. `bearingDeg`: true, towards the beacon. `course`, from -1 to 1: where the line of the approach is, 1
 * on the right. That line goes to the beacon, which is a little beside the runway. Nothing on the ground: not received.
 */
export function tacanNeedles(s: Scenario, state: FlightState): { bearingDeg?: number; course?: number } {
  if (state.onGround) return {}
  const { beacon } = valuesOf(s)
  const { along, right } = onAxis({ ...beacon, deg: courseTrue(s) }, state)
  const offDeg = (Math.atan2(-right, Math.abs(along)) * 180) / Math.PI
  return {
    bearingDeg: norm360((Math.atan2(beacon.x - state.x, beacon.y - state.y) * 180) / Math.PI),
    course: Math.max(-1, Math.min(1, offDeg / FULL_COURSE_DEG)),
  }
}
export const courseTrue = (s: Scenario): number => norm360(s.airfield.tacan!.value.courseDeg + s.airfield.magneticVariationDeg.value)

const ARC_STEP_DEG = 3
/** The run before the arc, on the chart. */
const RUN_IN_NM = 3
/** Where the line of the runway meets the arc. */
export const arcEnd = (s: Scenario): Point => {
  const { beacon, arcNm } = valuesOf(s)
  const { along, right } = onAxis(s.world.runway, beacon)
  return fromAxis(s.world.runway, along - Math.sqrt((arcNm * NM_TO_M) ** 2 - right ** 2), 0)
}
/** The whole way, for the chart: towards the beacon, along the arc, then to the runway. A picture: no aircraft follows it. */
export function tacanWay(s: Scenario): Point[] {
  const { beacon, startDeg, arcNm } = valuesOf(s)
  const at = (deg: number, nm: number) => fromAxis({ ...beacon, deg }, nm * NM_TO_M, 0)
  const total = turnTo(startDeg, s.world.runway.deg + 180)
  const steps = Math.ceil(Math.abs(total) / ARC_STEP_DEG)
  return [at(startDeg, arcNm + RUN_IN_NM), ...Array.from({ length: steps }, (_, i) => at(startDeg + (total * i) / steps, arcNm)), arcEnd(s), s.world.runway]
}
