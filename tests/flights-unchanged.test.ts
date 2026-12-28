import { describe, expect, it } from 'vitest'
import { flyLiveOn, startLive, type LiveSession } from '../src/exercise/live'
import { flyOn } from '../src/exercise/reference'
import { loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { comeBack, startSession, type Session } from '../src/exercise/session'
import { flyCase } from './fly'

function hashOf(text: string): string {
  let h = 0x811c9dc5
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0
  return h.toString(16)
}
/** How long it lasted, then the way of the pilot, the places of the wingmen at the end, and everything that was said. */
function trace({ flight, trail, wing, log }: Pick<Session | LiveSession, 'flight' | 'trail' | 'wing'> & { log: readonly { who: string; text: string; t: number }[] }): string {
  const way = trail.map((p) => [p.x, p.y, p.altitudeFt].map((n) => n.toFixed(1)).join())
  const last = wing.map((x) => `${x.n} ${[x.flight.x, x.flight.y, x.flight.altitudeFt].map((n) => n.toFixed(1)).join()}`)
  const said = log.map((x) => `${x.t.toFixed(1)} ${x.who} ${x.text}`)
  return [flight.t.toFixed(1), hashOf(way.join('\n')), hashOf(last.join('\n')), log.length, hashOf(said.join('\n'))].join(' ')
}
/** The three ways to fly: every message at once, nine seconds late, and step by step. Who has left the zone comes back. */
const flown = (s: Scenario) => {
  const steps = flyOn(s, startSession(s))
  const back = comeBack(s, steps)
  return {
    live: trace(flyLiveOn(s, startLive(s))),
    late: trace(flyCase(s, {}, undefined, { all: 9 })),
    steps: trace(back === steps ? steps : flyOn(s, back)),
  }
}

type Case = [id: string, flight: Partial<Flight>]
const wings = [undefined, 1, 3] as const
const winds = [{ fromDeg: 120, kt: 5 }, { fromDeg: 300, kt: 5 }]
const batumi: Case[] = winds.flatMap((wind, i) => wings.flatMap((wingmen): Case[] => [
  ...['North', 'South'].map((gate): Case => ['tour-batumi', { start: 'parking', gate, wingmen, wind }]),
  ['tour-batumi', { start: 'arrival', from: i ? 'west' : 'east', wingmen, wind }],
]))
const ils = ['a10c', 'f16c'].flatMap((aircraft) => (['left', 'right'] as const).map((ilsSide): Case => ['approche-ils', { start: 'arrival', aircraft, ilsSide }]))
const before = ['auto-information', 'tour-de-piste', 'tour-kobuleti'].flatMap((id) => (['parking', 'arrival'] as const).flatMap((start) =>
  wings.map((wingmen): Case => [id, { start, wingmen, ...(start === 'arrival' && { from: 'south' }) }])))

/** The way of the pilot, and every word. It changes with the flight model, the data or the texts: then, and only then, it is to be written again. */
describe('the flight of the pilot', () => {
  it.each([...before, ...batumi, ...ils])('is the same as ever: %s, %j', (id, flight) => {
    expect(flown(loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...flight }))).toMatchSnapshot()
  })
})
