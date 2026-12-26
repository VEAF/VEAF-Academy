import type { FlightState } from '../sim/flight'
import { toldToWait, type LiveSession } from './live'
import { flyOn } from './reference'
import { callsignOf, inCircuit, planeNames, type Scenario } from './scenario'
import { startSession } from './session'
import { between, type OtherNow } from './traffic'

/** The end of a circuit, second by second: from the end of the downwind leg to the exit of the runway. */
const laps = new WeakMap<Scenario, FlightState[]>()
function endOfLap(s: Scenario): FlightState[] {
  const known = laps.get(s)
  if (known) return known
  const alone: Scenario = { ...s, start: 'parking', others: [], first: undefined, wingmen: 0 }
  const states: FlightState[] = []
  flyOn(alone, startSession(alone), ({ flight }) => {
    if (flight.t >= (states.at(-1)?.t ?? -1) + 1) states.push(flight)
  })
  const place = states.map((x) => inCircuit(s, x))
  const from = place.findLastIndex(({ along, out }) => along > 0 && out > s.spacingM / 2)
  const to = place.findIndex(({ out }, i) => i > from && states[i]!.onGround && Math.abs(out) > OUT_M)
  const lap = states.slice(from, to < 0 ? undefined : to)
  laps.set(s, lap)
  return lap
}
/** That far from the runway line, the aircraft is out of the runway. */
const OUT_M = 60

/**
 * The aircraft that the pilot waits for out of the zone: when the tower tells them to, it ends its downwind leg. It only shows
 * the reason: it says nothing, and nothing depends on it. It stays there after the clearance, until it has left the runway.
 */
export function aircraftInCircuit(s: Scenario, session: LiveSession): OtherNow | undefined {
  const told = toldToWait(s, session)
  if (!told) return undefined
  const lap = endOfLap(s)
  const at = Math.max(session.flight.t - told.sinceT, 0)
  const flight = at < lap.length - 1 ? between(lap, at) : undefined
  const callsign = callsignOf({ name: planeNames.find((x) => x.short !== s.callsign.short)!.short }).short
  return flight && { callsign, flight: { ...flight, t: session.flight.t }, laps: true }
}
