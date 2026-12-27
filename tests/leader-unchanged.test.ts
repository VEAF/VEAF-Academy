import { describe, expect, it } from 'vitest'
import { flyLiveOn, startLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { cases, flyCase, scenarioOf } from './fly'

function hashOf(text: string): string {
  let h = 0x811c9dc5
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0
  return h.toString(16)
}
/** Where every aircraft of the flight went, and everything that was said, in one word. */
const trace = ({ trail, log, flight, wing }: Pick<LiveSession, 'trail' | 'flight' | 'wing'> & { log: readonly { text: string; t: number; who: string }[] }) =>
  hashOf([
    ...trail.map((p) => [p.x, p.y, p.altitudeFt].map((n) => n.toFixed(1)).join()),
    ...wing.map((w) => [w.phase, w.flight.x.toFixed(1), w.flight.y.toFixed(1)].join()),
    ...log.map((x) => `${x.t.toFixed(1)} ${x.who} ${x.text}`), flight.t.toFixed(1),
  ].join('\n'))

/**
 * The flights of a leader, as they were before a pilot could fly the last wingman. They change with the flight model or the
 * texts of a leader: then, and only then, they are to be written again.
 */
describe('the flight of a leader', () => {
  const some = cases.arrivals.filter((x) => x.flight.wingmen).filter((_, i) => i % 9 === 0)
  it.each([...cases.departures, ...some, ...cases.towerFlights].map((x) => [x.name, x] as const))('is the same as ever: %s', (_, one) => {
    const s = scenarioOf(one, 'a10c')
    const { says } = one
    expect({ live: trace(flyCase(s, says)), app: trace(flyLiveOn(s, startLive(s))), steps: trace(flyPerfectly(s)) }).toMatchSnapshot()
  })
})
