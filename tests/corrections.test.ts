import { describe, expect, it } from 'vitest'
import { towerSlipKinds, type TowerSlipKind } from '../src/data/schema'
import { legs } from '../src/exercise/lander'
import { flyLiveOn, startLive } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { landerCalls, newFlight, type Flight, type Scenario, type Wishes } from '../src/exercise/scenario'
import { drawnFor, scenarioOf } from '../src/journal/format'
import { flyCase } from './fly'
import { scenarioOf as flightOf } from './fly'

const every = (kind: TowerSlipKind): Flight['firstSlips'] => Object.fromEntries(landerCalls.map((x) => [x, kind]))
const tower = (flight: Partial<Flight>, exercise = 'tour-de-piste', runway: '07' | '25' = '07'): Scenario =>
  flightOf({ name: '', exercise, runway, flight: { first: 'Bengal', ...flight } }, 'a10c')
const ways: [name: string, flight: Partial<Flight>][] = [
  ['a departure', {}],
  ['a departure of two', { wingmen: 1 }],
  ['an arrival that waits', { start: 'arrival', from: 'south', waits: true }],
  ['a flight without its break', { start: 'arrival', from: 'west', wingmen: 1, taken: true }],
]
function numbers(seed: number) {
  let state = seed * 7919
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
const draw = (seed: number, wishes: Partial<Wishes>) => newFlight('tour-de-piste', numbers(seed), { start: 'parking', from: 'any', traffic: 'some', ...wishes })

describe('the tower puts another aircraft right', () => {
  it('in three ways', () => {
    const base = (kind: TowerSlipKind) => legs(tower({ firstSlips: { base: kind } })).base.map((x) => x.text)
    const [call, answer, readBack] = legs(tower({})).base.map((x) => x.text)
    expect(call).toBe('Kutaisi, Bengal, base main gauche piste 07.')
    expect(base('readBack')).toEqual([call, answer, 'Je rappelle finale piste 25, Bengal.', 'Négatif, Bengal, piste 07.', readBack])
    expect(base('silent')).toEqual([call, answer, 'Bengal, collationnez.', readBack])
    expect(base('wrongRunway')).toEqual(['Kutaisi, Bengal, base main gauche piste 25.', 'Négatif, Bengal, piste 07.', 'Correction, Bengal, base main gauche piste 07.', answer, readBack])
  })
  it('and a call without a runway has nothing wrong', () => {
    expect(legs(tower({ firstSlips: { airborne: 'wrongRunway' } })).airborne).toEqual(legs(tower({})).airborne)
  })

  describe.each(['tour-de-piste', 'tour-kobuleti'])('%s', (exercise) => {
    it.each(ways.flatMap(([name, flight]) => (['07', '25'] as const).flatMap((runway) => towerSlipKinds.map((kind) => [name, runway, kind, flight] as const))))('%s, runway %s, %s: the pilot has nothing more to say', (_, runway, kind, flight) => {
      const s = tower({ ...flight, firstSlips: every(kind) }, exercise, runway)
      for (const fly of [(x: Scenario) => flyLiveOn(x, startLive(x)), (x: Scenario) => flyCase(x, {}, undefined, { all: 9 })]) {
        const end = fly(s)
        expect(end.phase).toBe('finished')
        expect(end.faults).toEqual([])
        // Every exchange that has begun goes to its end, in its order, without another message on the frequency of the tower.
        const texts = end.log.filter((x) => !x.flight).map((x) => x.text)
        for (const x of Object.values(legs(s))) {
          const from = texts.indexOf(x[0]!.text)
          if (from >= 0) expect(texts.slice(from, from + x.length)).toEqual(x.map((y) => y.text))
        }
      }
      const steps = flyPerfectly(s)
      expect(steps.phase).toBe('finished')
      expect(steps.log.some((x) => x.text === (kind === 'silent' ? 'Bengal, collationnez.' : `Négatif, Bengal, piste ${s.runway}.`))).toBe(true)
    })
  })

  it('after a silence, in real time', () => {
    const { log } = flyLiveOn(tower({ firstSlips: every('silent') }), startLive(tower({ firstSlips: every('silent') })))
    const i = log.findIndex((x) => x.text === 'Bengal, collationnez.')
    expect(log[i]!.t - log[i - 1]!.t).toBeGreaterThan(5)
  })
})

describe('the mistakes with a tower', () => {
  const some = (wishes: Partial<Wishes>) => Array.from({ length: 200 }, (_, i) => draw(i + 1, wishes))
  it('are drawn when the pilot wants them, and change nothing else', () => {
    const [asked, not] = [some({ slips: true }), some({ slips: false })].map((x) => x.map((s) => drawnFor(s).flight))
    expect(not!.every((x) => x.firstSlips === undefined)).toBe(true)
    expect(asked!.map((x) => ({ ...x, firstSlips: undefined }))).toEqual(not!.map((x) => ({ ...x, firstSlips: undefined })))
    const kinds = asked!.flatMap((x) => Object.values(x.firstSlips ?? {}))
    // One exchange out of ten for each of them.
    for (const kind of towerSlipKinds) {
      const part = kinds.filter((x) => x === kind).length / (asked!.length * landerCalls.length)
      expect(part, kind).toBeGreaterThan(0.05)
      expect(part, kind).toBeLessThan(0.15)
    }
  })
  it('are in the journal', () => {
    const s = some({ slips: true }).find((x) => Object.keys(drawnFor(x).flight.firstSlips ?? {}).length > 1)!
    const again = scenarioOf({ mode: 'steps', ...(JSON.parse(JSON.stringify(drawnFor(s))) as ReturnType<typeof drawnFor>) })
    expect(legs(again)).toEqual(legs(s))
  })
})
