/**
 * Who lands first. A pilot who calls the downwind leg gives their place when somebody is ahead of them in the
 * circuit: « numéro 2 derrière … ». On the base leg, « numéro 2 » is enough. The same rule for the pilot of the exercise and for the others.
 */
import type { PilotLine } from '../data/schema'
import { TOUCHDOWN_M, type FlightState } from '../sim/flight'
import { KT_TO_MS, norm360, turnTo } from '../sim/geo'
import { inCircuit, planeNames as names, type Scenario } from './scenario'

/** An aircraft, as the others name it. */
export interface Seen {
  callsign: string
  flight: FlightState
}

/** Higher than that above the circuit, an aircraft is not in it. */
const ABOVE_FT = 500

const CLIMBS_FPM = 300

/** The leg of an aircraft, from its heading: 0 along the runway, then in the order of the circuit. */
const legOf = (s: Scenario, { headingDeg }: FlightState) => Math.round(norm360(turnTo(s.world.runway.deg, headingDeg) * s.circuitSign) / 90) % 4

export type Leg = 'downwind' | 'base' | 'final'
/** Where an aircraft is on its way to the runway. Nothing: nobody follows it. */
export const legNow = (s: Scenario, flight: FlightState): Leg | undefined =>
  toGo(s, flight) === undefined ? undefined : ({ 0: 'final', 2: 'downwind', 3: 'base' } as const)[legOf(s, flight) as 0 | 2 | 3]

/** Metres to fly before the runway, from a place on the downwind leg. */
function fromDownwind(s: Scenario, flight: FlightState): number {
  const { along, out } = inCircuit(s, flight)
  // The base leg begins as far behind the threshold as the downwind leg is from the runway: see `baseTurn`.
  const base = Math.max(out, s.spacingM)
  return along + base + out + base
}

/**
 * Metres to fly before touching the runway, for an aircraft on the downwind leg, the base leg or the final.
 * Nothing: it has touched, it is climbing, or it is not in the circuit, so nobody follows it.
 */
export function toGo(s: Scenario, flight: FlightState): number | undefined {
  if (flight.onGround || flight.altitudeFt > s.patternAltitudeFt + ABOVE_FT) return undefined
  const { along, out } = inCircuit(s, flight)
  const { spacingM } = s
  const leg = legOf(s, flight)
  if (leg === 2) return out > spacingM / 2 && out < spacingM * 1.6 && along > -2 * spacingM ? fromDownwind(s, flight) : undefined
  if (leg === 3) return along < 0 && along > -2 * spacingM && out < spacingM * 1.6 ? Math.max(out, 0) - along : undefined
  if (leg !== 0 || Math.abs(out) > spacingM / 2 || along < -2 * spacingM) return undefined
  // Climbing: it is going around, and will be behind.
  if (along < 0) return flight.verticalFpm > CLIMBS_FPM ? undefined : -along
  return flight.verticalFpm < 0 && along < 2 * TOUCHDOWN_M ? 0 : undefined
}

export const turnText = (s: Scenario, number: number, ahead?: string): string => {
  const { text, short } = s.texts.turn ?? { text: '', short: '' }
  return s.fill(ahead ? text : short, { number: String(number), ...(ahead && { ahead }) })
}

/**
 * What this pilot adds to their call: every right way to say it, the usual one first. Empty: nobody is ahead.
 * `inS`: that many seconds from now, for them.
 */
export function turnsBehind(s: Scenario, line: Pick<PilotLine, 'turn'>, me: FlightState, others: Seen[], inS = 0): string[] {
  // A pilot who calls the downwind leg is about to be there, even at the end of a wide turn.
  const mine = ((line.turn === 'short' ? toGo(s, me) : undefined) ?? fromDownwind(s, me)) - me.speedKt * KT_TO_MS * inS
  const ahead = others
    .flatMap(({ callsign, flight }) => {
      const m = toGo(s, flight)
      return m !== undefined && m < mine ? [{ callsign, m }] : []
    })
    .toSorted((a, b) => a.m - b.m)
  const last = ahead.at(-1)
  if (!last) return []
  const long = turnText(s, ahead.length + 1, last.callsign)
  return line.turn === 'short' ? [turnText(s, ahead.length + 1), long] : [long]
}

/** Does this message give the place of the pilot? */
export const givesTurn = (s: Scenario, line: PilotLine): boolean => (line.turn === true || line.turn === 'short') && s.texts.turn !== undefined

/**
 * The places offered in the list, always the same ones wherever the aircraft are: the list must not give the
 * answer away. The other aircraft, or somebody who is not there, then somebody else who is not there.
 */
export function offeredTurns(s: Scenario, line: PilotLine): string[] {
  if (!line.turn || !s.texts.turn) return []
  const there = s.others.map((x) => x.callsign.short)
  const first = names.findIndex((x) => s.callsign.short.startsWith(`${x.short} `)) + 1
  const absent = names.map((_, i) => `${names[(first + i) % names.length]!.short} 1`)
    .filter((x) => !there.includes(x) && x.split(' ')[0] !== s.callsign.short.split(' ')[0])
  const long = [...there, ...absent].slice(0, Math.max(there.length, 1) + 1).map((x) => turnText(s, 2, x))
  return line.turn === 'short' ? [turnText(s, 2), ...long] : long
}

/** Adds the place at the end of a sentence. */
export const withTurn = (text: string, turn?: string) => (turn ? text.replace(/\.$/, `, ${turn}.`) : text)
