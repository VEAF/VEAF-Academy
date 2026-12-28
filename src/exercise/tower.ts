/**
 * What the tower makes of the aircraft that is ahead of the pilot: what it waits for before it speaks, what it does not say any more, and
 * the landing number that it gives. It clears one aircraft at a time to use the runway, in the order of `queue.ts`: see « La file de la
 * tour » in `docs/CONCEPTION.md`. Where that aircraft is and what it says: `lander.ts`.
 */
import type { RadioLine } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { holdsForDeparture } from './departing'
import { hasBegun, hasTurned, isSaid, landerHas, landsS, legs, planOf, spareS, type Log, type TowerLine } from './lander'
import { whoDoes } from './participants'
import { landingLine, numberIn } from './queue'
import type { Scenario } from './scenario'
import { firstHas, landerAt, runwayAheadS, type Detour } from './traffic'

/** Before a departure, the tower speaks of it to the pilot only that long before it is at the runway: they need the time to answer, and to look for it. */
const ENOUGH_S = 25
/** The tower speaks of its base only that long before its last turn: it may say it twice, and it is still true. After that, it waits for the final. */
const STAYS_IN_BASE_S = 20

/** Does the tower still wait for the aircraft that lands first, before it says this? */
export const stillLanding = (s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): boolean =>
  line.who === 'tower' && Boolean(line.onceClear) && ((whoDoes(s, 'lands') !== undefined && !firstHas(s, 'firstClear', t, detours)) || holdsForDeparture(s, t, detours))

/** May the tower tell the pilot that this aircraft keeps the runway busy? `wait`: it is about to land. `gone`: it is not there, or not any more. */
export function runwayBusy(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): 'wait' | 'now' | 'gone' | undefined {
  if (line.who !== 'tower' || !line.while) return undefined
  if (line.while === 'departs') return holdsForDeparture(s, t, detours) ? 'now' : 'gone'
  const lander = landerAt(s, t, detours)
  if (!lander || firstHas(s, 'firstClear', t, detours)) return 'gone'
  return lander.flight.onGround ? 'now' : 'wait'
}

/** May the tower tell the pilot that it is on its base? `wait`: it has not said so. `gone`: it is still on its downwind leg, or about to turn to its final. */
function landerInBase(s: Scenario, t: number, detours: readonly Detour[], log: Log): 'wait' | 'now' | 'gone' {
  const leaves = (at: number) => landerHas(s, 'finalTurn', at, detours) || landerHas(s, 'finalLevel', at, detours)
  // Once it is down, it has no leg any more.
  if (!hasTurned(s, t, detours) || firstHas(s, 'firstPassed', t, detours) || leaves(t) || leaves(t + STAYS_IN_BASE_S)) return 'gone'
  return isSaid(legs(s).base, log) ? 'now' : 'wait'
}

/** Is this the other number in the landing sequence? The tower leaves it out: the number is the place of the pilot in the line. */
export const wrongTurn = (s: Scenario, line: RadioLine, pilot: FlightState, detours: readonly Detour[]): boolean =>
  line.who === 'tower' && line.turn !== undefined && line.turn !== (turns[(numberIn(landingLine(s, pilot, detours), s.callsign.short) ?? 1) - 1] ?? 'third')
const turns = ['first', 'behind', 'third'] as const

/** What the tower says about this aircraft waits for it, so nobody keeps it from talking. */
export const isAboutLander = (line: RadioLine): boolean => line.who === 'tower' && Boolean(line.comes || line.inBase || line.whileComes)

/** May the tower tell the pilot about it? `wait`: it is not on its final yet, or has not said so. `gone`: too late for the pilot to line up behind it. */
export function landerOnFinal(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[], log: Log): 'wait' | 'now' | 'gone' | undefined {
  if (line.who !== 'tower' || !whoDoes(s, 'lands') || !isAboutLander(line)) return undefined
  if (line.inBase) return landerInBase(s, t, detours, log)
  // Said as long as it has not passed.
  if (firstHas(s, 'firstPassed', t, detours)) return line.comes ? 'gone' : undefined
  if (!landerHas(s, 'finalLevel', t, detours)) return 'wait'
  if (line.comes && runwayAheadS(s, t, detours) < ENOUGH_S) return 'gone'
  return isSaid(legs(s).final, log) ? 'now' : 'wait'
}

/**
 * Is the lander in the way of an arrival that goes in now? It is, if it will still be on the final or on the runway when that has to be
 * free for the pilot. The simulated flight of each of them gives the times.
 */
function isInTheWay(s: Scenario, line: TowerLine, t: number, detours: readonly Detour[]): boolean {
  if (hasTurned(s, t, detours) && firstHas(s, 'firstClear', t, detours)) return false
  const { clearT, entersT } = planOf(s)
  if (entersT !== undefined) return t < entersT
  // An aircraft flies over the circuit without its break as long as the runway is not free.
  return clearT === undefined || clearT + spareS(s) > t + landsS(s, line)
}

/** Does the tower still wait for this aircraft, before it says this to the pilot? */
export function towerWaits(s: Scenario, line: RadioLine, t: number, detours: readonly Detour[], log: Log): boolean {
  if (stillLanding(s, line, t, detours) || runwayBusy(s, line, t, detours) === 'wait') return true
  if (line.who !== 'tower' || !line.onceRoom) return false
  if (s.entersT !== undefined) return t < s.entersT
  if (!whoDoes(s, 'lands')) return false
  // Nor in the middle of an exchange with it.
  return isInTheWay(s, line, t, detours) || Object.values(legs(s)).some((x) => hasBegun(x, log) && !isSaid(x, log))
}

/** The tower would say this because of an aircraft that is not in the way any more: the name of the step that takes the place of the present one. */
export const reasonGone = (s: Scenario, line: RadioLine, t: number, detours: readonly Detour[]): string | undefined =>
  line.who === 'tower' && line.whileThere && whoDoes(s, 'lands') && !isInTheWay(s, line, t, detours) ? line.whileThere : undefined
