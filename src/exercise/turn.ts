/**
 * Who lands first. A pilot who calls the downwind leg gives their place when somebody is ahead of them in the
 * circuit: « numéro 2 derrière … ». On the base leg, « numéro 2 » is enough. Only who is on the same leg, or on the
 * next one, counts: from the downwind leg, an aircraft on the final is already done. The same rule for the pilot of
 * the exercise and for the others.
 */
import type { PilotLine } from '../data/schema'
import { isTurning, TOUCHDOWN_M, usualRadius, type FlightState } from '../sim/flight'
import { KT_TO_MS, norm360, turnTo } from '../sim/geo'
import { allWho } from './participants'
import { inCircuit, otherNames as names, turnsAtM, type Scenario } from './scenario'

/** An aircraft, as the others name it. */
export interface Seen {
  callsign: string
  flight: FlightState
}

/** Higher than that above the circuit, an aircraft is not in it. */
const ABOVE_FT = 500

/** On the runway line, higher than that above the circuit, an aircraft is not on the final. */
const INITIAL_FT = 250

const CLIMBS_FPM = 300

/** Who flies a 360 keeps their place: the one where it began. */
export const inPlace = (flight: FlightState): FlightState => (flight.turning && isTurning(flight) ? { ...flight, ...flight.turning } : flight)

/** The leg of an aircraft, from its heading: 0 along the runway, then in the order of the circuit. */
const legOf = (s: Scenario, { headingDeg }: FlightState) => Math.round(norm360(turnTo(s.world.runway.deg, headingDeg) * s.circuitSign) / 90) % 4

export type Leg = 'downwind' | 'base' | 'final'
/** Where an aircraft is on its way to the runway. Nothing: nobody follows it. */
export const legNow = (s: Scenario, flight: FlightState): Leg | undefined =>
  toGo(s, flight) === undefined ? undefined : ({ 0: 'final', 2: 'downwind', 3: 'base' } as const)[legOf(s, inPlace(flight)) as 0 | 2 | 3]

/** On its way from the runway line to the downwind leg. Nobody has a place there yet. */
export function onCrosswind(s: Scenario, flight: FlightState): boolean {
  const here = inPlace(flight)
  const { along, out } = inCircuit(s, here)
  return !here.onGround && here.altitudeFt <= s.patternAltitudeFt + ABOVE_FT && legOf(s, here) === 1 && along > 0 && Math.abs(out) < s.spacingM * 1.6
}

/** The base leg begins as far behind the threshold as the downwind leg is from the runway: see `baseTurn`. */
const baseBehind = (s: Scenario, out: number) => turnsAtM(s, Math.max(out, s.spacingM))

/** Metres to fly before the turn to the base leg, from a place on the downwind leg. */
export function beforeBase(s: Scenario, flight: FlightState): number {
  const { along, out } = inCircuit(s, inPlace(flight))
  return Math.max(along + baseBehind(s, out), 0)
}

/** Metres to fly before the runway, from a place on the downwind leg. */
function fromDownwind(s: Scenario, flight: FlightState): number {
  const { out } = inCircuit(s, inPlace(flight))
  return beforeBase(s, flight) + out + baseBehind(s, out)
}

/**
 * Metres to fly before touching the runway, for an aircraft on the downwind leg, the base leg or the final. It
 * only ever goes down, in the turns too: what an aircraft flies past the corner of the circuit does not count.
 * Nothing: it has touched, it is climbing, or it is not in the circuit, so nobody follows it.
 */
export function toGo(s: Scenario, flight: FlightState): number | undefined {
  if (flight.onGround || flight.altitudeFt > s.patternAltitudeFt + ABOVE_FT) return undefined
  const here = inPlace(flight)
  const { along, out } = inCircuit(s, here)
  const { spacingM } = s
  const leg = legOf(s, here)
  if (leg === 2) return out > spacingM / 2 && out < spacingM * 1.6 && along > -2 * spacingM ? fromDownwind(s, flight) : undefined
  // The turn to the base leg goes past the corner by one radius, and the last turn comes back from it.
  const corner = Math.max(spacingM, -along - usualRadius(here.speedKt, s.world.performance))
  const rest = Math.max(out, 0) + Math.min(corner, -along)
  if (leg === 3) return along < 0 && along > -2 * spacingM && out < spacingM * 1.6 ? rest : undefined
  if (leg !== 0 || Math.abs(out) > spacingM / 2 || along < -2 * spacingM) return undefined
  // At the initial point of a break, above the circuit: nobody follows it to the runway.
  if (flight.altitudeFt > s.patternAltitudeFt + INITIAL_FT) return undefined
  // Climbing: it is going around, and will be behind.
  if (along < 0) return flight.verticalFpm > CLIMBS_FPM ? undefined : rest
  return flight.verticalFpm < 0 && along < 2 * TOUCHDOWN_M ? 0 : undefined
}

export const turnText = (s: Scenario, number: number, ahead?: string): string => {
  const { text, short } = s.texts.turn ?? { text: '', short: '' }
  return s.fill(ahead ? text : short, { number: String(number), ...(ahead && { ahead }) })
}

/**
 * What this pilot adds to their call: every right way to say it, the usual one first. Empty: nobody is ahead.
 * `inS`: that many seconds from now, for them. `loose`: from the downwind leg, who is on the final counts too.
 * Nobody has to say it, and it is not a mistake.
 */
export function turnsBehind(s: Scenario, line: Pick<PilotLine, 'turn'>, me: FlightState, others: Seen[], inS = 0, loose = false): string[] {
  const legs: (Leg | undefined)[] = line.turn === 'short' ? ['base', 'final'] : ['downwind', 'base', ...(loose ? ['final' as const] : [])]
  // A pilot who calls the downwind leg is about to be there, even at the end of a wide turn.
  const mine = ((line.turn === 'short' ? toGo(s, me) : undefined) ?? fromDownwind(s, me)) - me.speedKt * KT_TO_MS * inS
  const ahead = others
    .flatMap(({ callsign, flight }) => {
      const m = toGo(s, flight)
      return m !== undefined && m < mine && legs.includes(legNow(s, flight)) ? [{ callsign, m }] : []
    })
    .toSorted((a, b) => a.m - b.m)
  const last = ahead.at(-1)
  if (!last) return []
  // A flight counts as one.
  const number = new Set(ahead.map((x) => x.callsign)).size + 1
  const long = turnText(s, number, last.callsign)
  return line.turn === 'short' ? [turnText(s, number), long] : [long]
}

/** Does this message give the place of the pilot? */
export const givesTurn = (s: Scenario, line: PilotLine): boolean => (line.turn === true || line.turn === 'short') && s.texts.turn !== undefined

/** A message, with the places that the list offers when others come and go: see `placesAt`. Without them, any place that somebody could have. */
export type Placed = PilotLine & { places?: string[] }

/** Nobody is further than that in the landing sequence: one aircraft on each leg. */
export const turnNumbers = [2, 3, 4] as const

const isShort = ({ turn }: PilotLine) => (typeof turn === 'object' ? turn.short : turn === 'short')

/**
 * When others come and go, the list cannot name all of them: it would tell who comes. Always a number 2 and a number 3, each one behind
 * somebody else: the list does not tell which one is right, nor if there is one. `right`: the place of the pilot now.
 */
export function placesAt(s: Scenario, line: PilotLine, right?: string): string[] | undefined {
  if (!line.turn || !s.texts.turn || !allWho(s, 'moves').length) return undefined
  const short = isShort(line)
  const called = names.map((x) => x.short).filter((x) => x !== s.callsign.short && !right?.includes(x))
  // Not always the same two, and always the same ones in this message of this flight.
  const first = (line.elements.length + s.runway.length + allWho(s, 'moves').reduce((sum, x) => sum + x.callsign.short.length, 0)) % called.length
  const others = called.map((_, i) => called[(first + i) % called.length]!)
  const all = [2, 3].map((n, i) => turnText(s, n, others[i]))
  const mine = right && [2, 3].findIndex((n) => right.startsWith(turnText(s, n)))
  const placed = right === undefined ? all : mine === undefined || mine === '' || mine < 0 ? [all[0]!, right] : all.map((x, i) => (i === mine ? right : x))
  if (!short) return placed
  return [turnText(s, 2), turnText(s, 3), ...placed.filter((x) => ![turnText(s, 2), turnText(s, 3)].includes(x)).slice(0, 1)]
}

/**
 * The places offered in the list, always the same ones wherever the aircraft are: the list must not give the
 * answer away. The other aircraft, or somebody who is not there, then somebody else who is not there.
 */
export function offeredTurns(s: Scenario, line: Placed): string[] {
  if (!line.turn || !s.texts.turn) return []
  if (line.places) return line.places
  const moving = allWho(s, 'moves').map((x) => x.callsign.short)
  if (moving.length) return turnNumbers.flatMap((n) => [...(isShort(line) ? [turnText(s, n)] : []), ...moving.map((x) => turnText(s, n, x))])
  const there = allWho(s, 'laps').map((x) => x.callsign.short)
  const first = names.findIndex((x) => x.short === s.callsign.short) + 1
  const absent = names.map((_, i) => names[(first + i) % names.length]!.short).filter((x) => !there.includes(x) && x !== s.callsign.short)
  const long = [...there, ...absent].slice(0, Math.max(there.length, 1) + 1).map((x) => turnText(s, 2, x))
  return isShort(line) ? [turnText(s, 2), ...long] : long
}

/** Adds the place at the end of a sentence. */
export const withTurn = (text: string, turn?: string) => (turn ? text.replace(/\.$/, `, ${turn}.`) : text)
