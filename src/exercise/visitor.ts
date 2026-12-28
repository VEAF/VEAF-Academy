/**
 * The visitor who comes from far away, straight to the runway. It is on its way from the first second, and says so. Its flight does
 * not depend on the pilot: when it is there is chosen for the meeting to be likely, from the flight of a pilot alone. After that it
 * follows the rules of everybody: a 360 before the final while somebody lands ahead of it, and it goes around if the runway is taken.
 * Its mistake: it calls its final while the pilot is on the runway. See `slips.ts`.
 */
import { isTurning, type FlightState } from '../sim/flight'
import { KT_TO_MS, NM_TO_M, turnTo } from '../sim/geo'
import { reached } from './events'
import { flyLiveOn, startLive } from './live'
import { startOrders } from './orders'
import { flyOn } from './reference'
import { inCircuit, phaseOf, theirsOf, type Scenario } from './scenario'
import { startSession } from './session'
import type { Participant, PlanFor } from './participants'
import { CALLS_FINAL_M, ON_AXIS_M, othersAt, type Detour } from './traffic'
import { legNow, toGo } from './turn'

/** Its first message, in seconds: the pilot has just taken the frequency. */
const FIRST_CALL_S = 3
/** It is where it looks at the final that long before a pilot alone is on the runway. In real time, people talk and think: more room after that. */
const BEFORE_RUNWAY_S = { steps: 20, live: 8 }
/** Who lands that long before the visitor has left the runway when it gets there. Who comes that long after it lands second. */
const LANDS_S = 75
const ROOM_S = 30
/** Higher than that above the circuit, nobody is about to land. */
const LOW_FT = 1000

type Visitor = Participant<PlanFor<'visits'>>
type FromFar = Visitor & { plan: { far: true } }
export const comesFromFar = (x?: Visitor): x is FromFar => x?.plan.far === true

const onRunway = (s: Scenario, flight: FlightState) => reached(s, flight, startOrders(s), 'onRunway')

const known = { live: new WeakMap<Scenario, number>(), steps: new WeakMap<Scenario, number>() }
/** The second when it looks at the final: 6 NM from the runway. */
function arrivesAt(s: Scenario, visitor: Visitor, live: boolean): number {
  const times = known[live ? 'live' : 'steps']
  const before = times.get(s)
  if (before !== undefined) return before
  const alone: Scenario = { ...s, stops: undefined, others: s.others.filter((x) => x !== visitor) }
  /** When the pilot gets on the runway: the first time to take off, the last one to land. */
  let t: number | undefined
  let was = false
  const visit = ({ flight }: { flight: FlightState }) => {
    const is = onRunway(alone, flight)
    if (is && !was && (visitor.plan.when === 'landing' || t === undefined)) ({ t } = flight)
    was = is
  }
  if (live) flyLiveOn(alone, startLive(alone), visit)
  else flyOn(alone, startSession(alone), visit)
  if (t === undefined) throw new Error(`${s.exercise.id}: the pilot is never on the runway`)
  const at = Math.max(Math.round(t - BEFORE_RUNWAY_S[live ? 'live' : 'steps']), FIRST_CALL_S)
  times.set(s, at)
  return at
}

export const visitorStart = (s: Scenario, visitor: Visitor, live: boolean): Detour =>
  ({ callsign: visitor.callsign.short, t: 0, path: 'inbound', arrivesT: arrivesAt(s, visitor, live) })

/** Would they land too close to each other, if it went on? Whoever is well ahead has left the runway by then, and whoever is well behind lands second. */
function isInTheWay(s: Scenario, callsign: string, it: FlightState, pilot: FlightState): boolean {
  if (pilot.onGround) return false
  const { along, out } = inCircuit(s, pilot)
  // On a longer final than those of the circuit, an aircraft has no leg yet.
  const onLongFinal = along < 0 && Math.abs(out) < 2 * ON_AXIS_M && Math.abs(turnTo(s.world.runway.deg, pilot.headingDeg)) < 45 && pilot.altitudeFt < s.patternAltitudeFt + LOW_FT
  const left = legNow(s, pilot) ? toGo(s, pilot) : onLongFinal ? -along : undefined
  if (left === undefined) return false
  const mineS = -inCircuit(s, it).along / (phaseOf(theirsOf(s, callsign), 'final').speedKt * KT_TO_MS)
  const theirsS = left / (pilot.speedKt * KT_TO_MS)
  return theirsS > mineS - LANDS_S && theirsS < mineS + ROOM_S
}

/**
 * Does the pilot go to the same long final? They have said so, or are there: the visitor leaves them the way, until they are well ahead.
 * `goes`: the pilot is on their way there.
 */
function joinsToo(s: Scenario, it: FlightState, pilot: FlightState, goes: boolean): boolean {
  const [mine, theirs] = [inCircuit(s, it).along, inCircuit(s, pilot)]
  if (pilot.onGround || mine < -HEEDS_M || theirs.along - mine > CLOSE_M) return false
  return goes || (theirs.along < -JOINS_M && Math.abs(theirs.out) < 2 * ON_AXIS_M && Math.abs(turnTo(s.world.runway.deg, pilot.headingDeg)) < 90)
}
/** Further than that, it has time. */
const HEEDS_M = 10 * NM_TO_M
/** Further from the threshold than the base leg. */
const JOINS_M = 2 * NM_TO_M
const CLOSE_M = 3 * NM_TO_M

/** What it does now, if it does anything new, and what it says. `called`: it has already made its mistake. `goes`: see `joinsToo`. */
export function visitorMoves(s: Scenario, { callsign: { short: callsign } }: Visitor, detours: readonly Detour[], pilot: FlightState, called: boolean, goes: boolean): { detour: Detour; says?: 'fromFar' | 'straightIn' | 'goAround' } | undefined {
  const { t } = pilot
  const last = detours.findLast((x) => x.callsign === callsign)
  const it = othersAt(s, t, detours).find((x) => x.callsign === callsign)?.flight
  if (!last || !it) return undefined
  const { along } = inCircuit(s, it)
  const now = (path: Detour['path']): Detour => ({ callsign, t, path })
  // One turn at a time, silent: it is out of the circuit.
  const look = () => ({ detour: now(joinsToo(s, it, pilot, goes) || isInTheWay(s, callsign, it, pilot) ? 'hold' : 'straightIn') })
  switch (last.path) {
    case 'inbound':
      if (last.t === 0) return t >= FIRST_CALL_S ? { detour: { ...last, t }, says: 'fromFar' } : undefined
      return t >= last.arrivesT! || joinsToo(s, it, pilot, goes) ? look() : undefined
    case 'hold':
      return it.turning && !isTurning(it) ? look() : undefined
    case 'straightIn':
      if (!called && joinsToo(s, it, pilot, goes)) return look()
      return !called && along >= -CALLS_FINAL_M ? { detour: now('final'), says: 'straightIn' } : undefined
    case 'final': {
      const taken = onRunway(s, pilot) || (legNow(s, pilot) === 'final' && inCircuit(s, pilot).along > along)
      return taken && !it.onGround && along < 0 && along >= -GOES_AROUND_M ? { detour: now('goAround'), says: 'goAround' } : undefined
    }
    default:
      return undefined
  }
}
/** It does not go closer to a runway that is taken. */
const GOES_AROUND_M = 1.5 * NM_TO_M
