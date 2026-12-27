/**
 * A helicopter that comes straight to the parking, low and slow, without the circuit or the runway. It keeps
 * to the side of the apron, below the circuit. Its place is only a function of the time.
 */
import type { FlightState } from '../sim/flight'
import { fromAxis, KT_TO_MS, NM_TO_M, norm360, type Point } from '../sim/geo'
import { placeFrom } from './direction'
import type { Participant, PlanFor } from './participants'
import { places, type Scenario } from './scenario'

/** Its place on the apron, from the place of the pilot: along the runway, and away from it. */
const PAD = { along: 300, out: 150 }
/** How it slows down before landing, in m/s²: gently. */
const SLOWS = 0.9

type ToParking = PlanFor<'toParking'>
/** Its own way: where it lands, and the way it comes from. */
function wayOf(s: Scenario, { offDeg }: ToParking) {
  if (!s.exercise.helicopter) throw new Error(`${s.exercise.id} has no helicopter`)
  const { speedKt, heightFt, fromNm } = s.exercise.helicopter.value
  const { at } = places(s)
  const pad = at(s.runwayLengthM / 2 + PAD.along, (s.exercise.ground?.value.parkingM ?? 0) + PAD.out)
  const fromDeg = norm360(s.world.runway.deg + 90 * s.apronSign + offDeg)
  const v = speedKt * KT_TO_MS
  const slowM = (v * v) / (2 * SLOWS)
  const cruiseS = (fromNm * NM_TO_M - slowM) / v
  const place = (m: number): Point => fromAxis({ ...pad, deg: fromDeg }, m, 0)
  return { v, heightFt, fromM: fromNm * NM_TO_M, slowM, cruiseS, landS: cruiseS + v / SLOWS, headingDeg: norm360(fromDeg + 180), place }
}

/** Where it is at this second. Before its first call, it is further away on the same way. After its landing, it stays on the parking. */
export function helicopterAt(s: Scenario, plan: ToParking, t: number): FlightState {
  const way = wayOf(s, plan)
  const since = t - plan.t
  const { v, slowM, cruiseS, landS, headingDeg } = way
  const left = Math.max(landS - since, 0)
  const m = since < cruiseS ? way.fromM - v * since : (SLOWS * left * left) / 2
  const height = way.heightFt * Math.min(m / slowM, 1)
  const speed = Math.min(v, SLOWS * left)
  return {
    ...way.place(m), t, headingDeg, altitudeFt: s.world.elevationFt + height, speedKt: speed / KT_TO_MS,
    verticalFpm: since < cruiseS ? 0 : -(way.heightFt * speed * 60) / slowM, flapsDeg: 0, gearDown: true, speedBrake: 0, onGround: left === 0,
  }
}

const textOf = (s: Scenario, which: 'arriving' | 'landed', callsign: string, from: Point) => {
  const texts = s.texts.helicopter
  if (!texts) throw new Error(`${s.exercise.id} has no words for a helicopter`)
  return s.fill(texts[which].value, { callsign, from: placeFrom(s, from) })
}

/** What it says, and when. */
export function helicopterCalls(s: Scenario, { callsign, plan }: Participant<ToParking>): { t: number; text: string }[] {
  const way = wayOf(s, plan)
  const { t } = plan
  const from = way.place(way.fromM)
  return [
    { t: t + 1, text: textOf(s, 'arriving', callsign.short, from) },
    { t: t + way.landS + 1, text: textOf(s, 'landed', callsign.short, from) },
  ]
}

/** Everything that a helicopter may say, with this callsign, for the sounds. */
export function everyHelicopterCall(s: Scenario, callsign: string): string[] {
  const { helicopter } = s.exercise
  if (!helicopter) return []
  const { offDeg } = helicopter.value
  const ways = Array.from({ length: 2 * offDeg + 1 }, (_, i) => i - offDeg)
  return [...new Set(ways.flatMap((off) => helicopterCalls(s, { callsign: { short: callsign, spoken: callsign }, plan: { does: 'toParking', t: 0, offDeg: off } }).map((x) => x.text)))]
}
