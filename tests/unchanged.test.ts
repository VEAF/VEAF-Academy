import { describe, expect, it } from 'vitest'
import { newFlight, type Scenario, type Wishes } from '../src/exercise/scenario'
import { flyLiveOn, startLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'

/** Always the same numbers for the same seed. */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
function hashOf(text: string): string {
  let h = 0x811c9dc5
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0
  return h.toString(16)
}
/** Where the aircraft went, and everything that was said, in one word. */
const trace = ({ trail, log, flight }: Pick<LiveSession, 'trail' | 'flight'> & { log: readonly { text: string; t: number }[] }) =>
  hashOf([...trail.map((p) => [p.x, p.y, p.altitudeFt].map((n) => n.toFixed(1)).join()), ...log.map((x) => `${x.t.toFixed(1)} ${x.text}`), flight.t.toFixed(1)].join('\n'))

/** The others in A-10C like the pilot: then, their type was not drawn. */
const drawn = (seed: number, wishes: Partial<Wishes>): Scenario =>
  ({ ...newFlight('auto-information', numbers(seed), { start: 'parking', from: 'any', traffic: 'any', ...wishes }), theirs: undefined })

/**
 * The flights as they were before the reporting points and the wingmen, which are off here. These words change with the
 * flight model, the texts or the draw: then, and only then, they are to be written again.
 */
describe('a flight alone, without the options', () => {
  const FLIGHTS: [string, number, Partial<Wishes>][] = [
    ['from the parking, alone', 1, { traffic: 'none' }],
    ['from the parking, with somebody who makes mistakes', 2, { traffic: 'some', slips: true }],
    ['an arrival, alone', 3, { start: 'arrival', traffic: 'none' }],
    ['an arrival, with somebody', 4, { start: 'arrival', from: 'south', traffic: 'some' }],
    ['an arrival, as drawn', 5, { start: 'arrival', slips: true }],
  ]
  it.each(FLIGHTS)('is the same as ever: %s', (name, seed, wishes) => {
    const s = drawn(seed, wishes)
    expect({ live: trace(flyLiveOn(s, startLive(s))), steps: trace(flyPerfectly(s)) }).toEqual(BEFORE[name])
  })
})

const BEFORE: Record<string, { live: string; steps: string }> = {
  'from the parking, alone': { live: 'fcddd6d6', steps: '8698b0b2' },
  'from the parking, with somebody who makes mistakes': { live: '55ab7b72', steps: '32a8f18d' },
  'an arrival, alone': { live: '7ec1bf62', steps: '1ecb85c' },
  'an arrival, with somebody': { live: '35fa548d', steps: 'ed41178e' },
  'an arrival, as drawn': { live: '7992bfc8', steps: '76edbe73' },
}
