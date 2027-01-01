import { whoIs } from '../exercise/participants'
import { places, theirsOf, type Scenario } from '../exercise/scenario'
import type { OtherNow } from '../exercise/traffic'

/** In a flight that close to its leader, only the leader has a label. In metres. */
const TOGETHER_M = 800
const PARKED_M = 200
/** Who comes and goes, at its place on the parking. Several names would be one on the other there: the close view has them. */
function isParked(s: Scenario, { callsign, flight }: OtherNow): boolean {
  const who = whoIs(s, callsign)
  return who?.flies !== undefined && (who.plan.does === 'moves' || who.plan.does === 'passes') && flight.onGround && flight.speedKt < 1 && Math.hypot(flight.x - places(who.flies).parking.x, flight.y - places(who.flies).parking.y) < PARKED_M
}

/** What the chart writes beside the other aircraft. */
export const withLabels = (s: Scenario, others: readonly OtherNow[]): (OtherNow & { label?: string; n?: number })[] =>
  others.map((x) => {
    if (x.helicopter) return x
    if (isParked(s, x)) return { ...x, label: '', ...(x.member && { callsign: `${x.callsign} ${x.member}`, n: x.member }) }
    if (!x.member) return { ...x, label: `${x.callsign} (${theirsOf(s, x.callsign).aircraft.name})` }
    const leader = others.find((y) => y.callsign === x.callsign && !y.member)!.flight
    return { ...x, callsign: `${x.callsign} ${x.member}`, n: x.member, label: Math.hypot(x.flight.x - leader.x, x.flight.y - leader.y) < TOGETHER_M ? '' : `${x.callsign} ${x.member}` }
  })
