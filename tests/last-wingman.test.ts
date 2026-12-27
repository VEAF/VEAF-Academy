import { describe, expect, it } from 'vitest'
import { aircraft } from '../src/data'
import { flyLiveOn, lineOver, results, silentS, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { newFlight, type Scenario } from '../src/exercise/scenario'

/** Always the same numbers, for the flights that the app draws. */
function numbers(seed: number) {
  return () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0
    return seed / 2 ** 32
  }
}
const planes = Object.keys(aircraft)
const flights = ['auto-information-ailier', 'tour-de-piste-ailier'].flatMap((id) => (['parking', 'arrival'] as const).flatMap((start) => ([1, 3] as const).flatMap((wingmen) => [0, 1, 2, 3, 4, 5].map((i) => {
  const plane = planes[i % planes.length]!
  const s = newFlight(id, numbers(1 + i * 7919 + wingmen), { start, from: 'any', traffic: i % 2 ? 'some' : 'any', slips: true, wingmen, aircraft: plane, points: i % 3 === 0, together: i % 2 === 0 })
  return [`${id}, ${start}, ${wingmen + 1} ${plane}, flight ${i}`, s] as const
}))))
const mine = (log: readonly { who: string; text: string }[]) => log.filter((x) => x.who === 'pilot').map((x) => x.text)

/** A pilot who never says a word. */
function silent(s: Scenario): LiveSession {
  let now = startLive(s)
  while (now.phase === 'flying') {
    if (now.flight.t > 3600) throw new Error('The exercise never ends')
    now = now.onAir && now.flight.t - now.onAir.t >= silentS(now.onAir) ? lineOver(s, now) : tickLive(s, now)
  }
  return now
}

describe('the last wingman', () => {
  it.each(flights)('flies and talks without a mistake, in both modes: %s', (_, s) => {
    const live = flyLiveOn(s, startLive(s))
    expect(live.faults).toEqual([])
    expect(results(s, live).map((x) => x.outcome)).toEqual(results(s, live).map(() => 'skipped'))
    expect(live.led!.world.faults, 'of the leader').toEqual([])
    const steps = flyPerfectly(s)
    expect(mine(steps.log)).toEqual(mine(live.log))
    expect(mine(live.log)).toHaveLength(s.start === 'arrival' ? 3 : 5)
    // The app never talks in place of the pilot.
    const self = s.interpolate('{self}')
    expect(live.log.filter((x) => x.who === 'other' && x.callsign === self)).toEqual([])
  })
  it.each(flights.filter((_, i) => i % 5 === 0))('never keeps the leader waiting forever, even without a word: %s', (_, s) => {
    const flown = silent(s)
    expect(flown.phase).toBe('finished')
    expect(flown.faults.map((x) => x.kind)).toEqual(Array(s.start === 'arrival' ? 3 : 5).fill('late'))
  })
})
