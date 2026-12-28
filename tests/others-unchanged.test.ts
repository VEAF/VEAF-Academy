import { describe, expect, it } from 'vitest'
import { allSpokenLines } from '../src/audio/lines'
import { flyLiveOn, startLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { everyFlight, newFlight, wingmenCounts, type Scenario, type Wishes } from '../src/exercise/scenario'
import { othersAt } from '../src/exercise/traffic'
import { drawnFor } from '../src/journal/format'
import { flyCase } from './fly'

/** Always the same numbers for the same seed. */
function numbers(seed: number) {
  let state = seed * 7919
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
type Flown = Pick<LiveSession, 'flight' | 'detours'> & { log: readonly { text: string; t: number; who: string }[] }
/** Where each of the others was every ten seconds, and everything that was said, in one word. */
function trace(s: Scenario, { flight, log, detours }: Flown): string {
  const places = Array.from({ length: Math.ceil(flight.t / 10) }, (_, i) =>
    othersAt(s, i * 10, detours).map((x) => `${i} ${x.callsign} ${[x.flight.x, x.flight.y, x.flight.altitudeFt].map((n) => n.toFixed(1)).join()} ${x.detour ?? ''}`).toSorted().join('\n'))
  return `${flight.t.toFixed(1)} ${log.length} ${hashOf(places.join('\n'))} ${hashOf(log.map((x) => `${x.t.toFixed(1)} ${x.who} ${x.text}`).join('\n'))}`
}

const draw = (id: string, seed: number, wishes: Partial<Wishes>) => newFlight(id, numbers(seed), { start: 'parking', from: 'any', traffic: 'any', ...wishes })
const starts = ['parking', 'arrival'] as const

/**
 * Whoever else is there: those who fly the circuit, who make mistakes, who land before the pilot, and the helicopter. They change
 * with the flight model, the texts or the draw: then, and only then, they are to be written again.
 */
describe('the other aircraft', () => {
  it.each(['auto-information', 'tour-de-piste', 'tour-kobuleti', 'auto-information-ailier', 'tour-de-piste-ailier'])('are drawn the same as ever: %s', (id) => {
    const all = starts.flatMap((start) => (['any', 'some', 'none'] as const).flatMap((traffic) => [false, true].flatMap((slips) => wingmenCounts.map((wingmen) =>
      [`${start}, ${traffic}, ${slips}, ${wingmen}`, hashOf(Array.from({ length: 30 }, (_, i) => JSON.stringify(drawnFor(draw(id, i + 1, { start, traffic, slips, wingmen })))).join('\n'))]))))
    expect(Object.fromEntries(all)).toMatchSnapshot()
  })

  const alone = starts.flatMap((start) => [1, 2, 3, 4, 5, 6, 7, 8].map((seed): [string, number, Partial<Wishes>] => ['auto-information', seed, { start, traffic: seed % 2 ? 'any' : 'some', slips: true, points: seed % 3 === 0 }]))
  const flights = starts.flatMap((start) => ([1, 3] as const).flatMap((wingmen) => [1, 2].map((seed): [string, number, Partial<Wishes>] => ['auto-information', seed, { start, traffic: 'some', slips: seed === 1, wingmen }])))
  const towers = ['tour-de-piste', 'tour-kobuleti'].flatMap((id) => starts.flatMap((start) => wingmenCounts.map((wingmen, i): [string, number, Partial<Wishes>] => [id, i + 1, { start, traffic: 'some', wingmen }])))
  const seats = ['auto-information-ailier', 'tour-de-piste-ailier'].flatMap((id) => starts.map((start, i): [string, number, Partial<Wishes>] => [id, i + 1, { start, traffic: 'some', slips: true, wingmen: 1 }]))
  it.each([...alone, ...flights, ...towers, ...seats])('fly and talk the same as ever: %s, seed %s, %j', (id, seed, wishes) => {
    const s = draw(id, seed, wishes)
    const late = flyCase(s, {}, undefined, { all: 9 })
    expect({ live: trace(s, flyLiveOn(s, startLive(s))), late: trace(s, late), steps: trace(s, flyPerfectly(s)) }).toMatchSnapshot()
  })

  it.each(['auto-information', 'tour-de-piste', 'tour-kobuleti', 'auto-information-ailier', 'tour-de-piste-ailier'])('may say the same as ever: %s', (id) => {
    const said = new Set(everyFlight(id).filter((x) => x.aircraft.id === 'a10c').flatMap(allSpokenLines).map((x) => `${x.who}|${x.part ?? ''}|${x.spoken}`))
    expect(`${said.size} ${hashOf([...said].toSorted().join('\n'))}`).toMatchSnapshot()
  })
})
