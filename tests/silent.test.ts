import { describe, expect, it } from 'vitest'
import { lineOver, SENTENCE_S, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { loadScenario, newFlight, wingmenCounts, type Flight, type Scenario } from '../src/exercise/scenario'

/** Longer than any of these flights, in seconds. */
const TOO_LONG_S = 1800

/** The pilot never talks. `busyAt`: somebody else talks from that second on, for a while. `intent`: what they do all the same. */
function flySilently(s: Scenario, busyAt = Infinity, intent?: string): LiveSession {
  let x: LiveSession = { ...startLive(s), intent }
  let busy = false
  while (x.phase === 'flying' && x.flight.t < TOO_LONG_S) {
    if (!busy && x.flight.t >= busyAt && !x.onAir) {
      busy = true
      x = { ...x, onAir: { who: 'other', callsign: 'Bengal', text: 'Bengal, airborne.', line: -1, passed: false, t: x.flight.t } }
    }
    x = x.onAir && x.flight.t - x.onAir.t >= 2 * SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
  }
  return x
}
const forgotten = ({ faults }: LiveSession) => faults.map((x) => `${x.kind} ${x.id?.step}`)

/** The same numbers for the same seed. */
function numbers(seed: number) {
  let x = seed + 1
  return () => (x = (x * 48271) % 2147483647) / 2147483647
}

describe('a pilot who never talks', () => {
  const flights: [string, Partial<Flight>, string?][] = [
    ['the circuit, from the parking', { start: 'parking' }],
    ['an arrival', { from: 'south' }],
    ['a break, alone', { from: 'south' }, 'break'],
    ['a break of two aircraft, by the reporting points', { from: 'south', wingmen: 1, points: true }, 'break'],
    ['a break of four aircraft', { from: 'west', wingmen: 3 }, 'break'],
  ]
  it.each(flights)('gets to the end, whoever talks when the time of a message ends: %s', (_, flight, intent) => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', weatherKnown: true, others: [], ...flight })
    const alone = flySilently(s, undefined, intent)
    expect(alone.phase).toBe('finished')
    expect(alone.route.some((x) => s.exercise.steps[x]!.id === 'break')).toBe(intent === 'break')
    for (const { flight: { t } } of alone.faults) {
      const x = flySilently(s, t - 1, intent)
      expect(x.phase, `somebody talks at ${t.toFixed(0)} s`).toBe('finished')
      // Nobody is cut: the mistake comes later, once they have finished, and it is the same one. The next message may
      // then get a time of its own, where it was skipped.
      expect(forgotten(x)).toEqual(expect.arrayContaining(forgotten(alone)))
      expect(x.faults.length).toBeLessThanOrEqual(alone.faults.length + 1)
    }
  })

  it('gets to the end, whatever the weather, the others and the wingmen', () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = newFlight('auto-information', numbers(seed), {
        start: seed % 4 ? 'arrival' : 'parking', from: 'any', traffic: 'any', slips: seed % 2 === 0, points: seed % 3 === 0, wingmen: wingmenCounts[seed % 3],
      })
      expect(flySilently(s).phase, `flight ${seed}`).toBe('finished')
    }
  })
})
