/**
 * The line of the tower: who uses the runway, one after the other. It is not kept anywhere: it comes from the time, the places of the
 * others and the one of the pilot, so a moment seen again gives the same line. See « La file de la tour » in `docs/CONCEPTION.md`.
 *
 * Who lands goes by its place in the circuit: the final, the base, the downwind leg, then who is still on the way there. Who takes off
 * lines up when nobody is on the final, on the base, or on the runway before the holding point. An aircraft leaves the line once it has passed the holding point
 * on its landing roll, or has taken off to leave.
 */
import type { FlightState } from '../sim/flight'
import { inCircuit, type Scenario } from './scenario'
import { hasPassed, othersAt, type Detour } from './traffic'
import { legNow, toGo, type Leg } from './turn'

/** `runway`: on it, or about to touch it. `coming`: it will land, and has no leg yet. `ready`: at the holding point, or on the way there. */
export type Place = 'runway' | Leg | 'coming' | 'ready'
export interface InLine {
  callsign: string
  place: Place
  /** Metres to fly before the runway, for who is on a leg. */
  m?: number
}

/** An aircraft of the line, and what it came for. */
export interface Moving {
  callsign: string
  flight: FlightState
  wants: 'land' | 'takeOff'
}

const places: readonly Place[] = ['runway', 'final', 'base', 'downwind', 'coming', 'ready']

function placeOf(s: Scenario, { flight, wants }: Moving): Omit<InLine, 'callsign'> | undefined {
  const onRunway = flight.onGround && Math.abs(inCircuit(s, flight).out) < s.airfield.runway.value.widthM / 2
  if (wants === 'takeOff') return flight.onGround ? { place: onRunway ? 'runway' : 'ready' } : undefined
  // Down, and past the place where the others enter the runway: they may line up behind it.
  if (hasPassed(s, flight) && (flight.onGround || flight.verticalFpm < 0)) return undefined
  if (flight.onGround) return onRunway ? { place: 'runway' } : undefined
  const place = legNow(s, flight)
  return place ? { place, m: toGo(s, flight) } : { place: 'coming' }
}

/** The first one is the next to use the runway. Those of the same place keep the order of this list. */
export function lineUp(s: Scenario, all: readonly Moving[]): readonly InLine[] {
  return all.flatMap((x) => {
    const at = placeOf(s, x)
    return at ? [{ callsign: x.callsign, ...at }] : []
  }).sort((a, b) => places.indexOf(a.place) - places.indexOf(b.place) || (a.m ?? 0) - (b.m ?? 0))
}

/** The number of this aircraft: 1 for the next one. Nothing: it is not in the line. */
export function numberIn(line: readonly InLine[], callsign: string): number | undefined {
  const i = line.findIndex((x) => x.callsign === callsign)
  return i < 0 ? undefined : i + 1
}
/** The one that this aircraft follows. */
export const aheadIn = (line: readonly InLine[], callsign: string): InLine | undefined => line[line.findIndex((x) => x.callsign === callsign) - 1]

/** May this aircraft line up? Who is on the downwind leg, or further, comes after it. It takes off once the runway is clear. */
export const mayGo = (line: readonly InLine[], callsign: string): boolean =>
  line.find((x) => x.place === 'ready')?.callsign === callsign && !line.some((x) => x.place === 'runway' || x.place === 'final' || x.place === 'base')

/** Those who land, and the pilot, who lands too. */
export function landingLine(s: Scenario, pilot: FlightState, detours: readonly Detour[]): readonly InLine[] {
  const landing = othersAt(s, pilot.t, detours).filter((x) => s.others.some((o) => o.callsign.short === x.callsign && (o.plan.does === 'lands' || o.plan.does === 'leads')))
  return lineUp(s, [...landing.map((x): Moving => ({ ...x, wants: 'land' })), { callsign: s.callsign.short, flight: pilot, wants: 'land' }])
}
