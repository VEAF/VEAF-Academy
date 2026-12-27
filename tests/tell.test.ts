import { expect, it, vi } from 'vitest'
import { loadScenario } from '../src/exercise/scenario'
import { startSession, type Said } from '../src/exercise/session'
import { drawnFor, FORMAT, lastOf, type Journal } from '../src/journal/format'
import type { Replay } from '../src/journal/replay'
import { linesOf, tell } from '../src/journal/tell'

// A wingman never goes around by itself: the flight that `tell` reads is given.
const given = vi.hoisted(() => ({ again: undefined as unknown }))
vi.mock('../src/journal/replay', () => ({ replay: () => given.again }))

it('tells who talks when the tower answers a wingman that goes around', () => {
  const s = loadScenario('tour-de-piste', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [], wingmen: 1 })
  const start = startSession(s)
  const log: Said[] = [
    { who: 'other', callsign: 'Archer 2', text: 'Remise de gaz.', t: 60 },
    { who: 'tower', to: 'Archer 2', text: 'Rappelez en finale.', t: 60 },
    { who: 'other', callsign: 'Archer 2', text: 'Je rappelle en finale.', t: 60 },
    { who: 'tower', text: 'Archer, au parking.', t: 60 },
  ]
  const end = { ...start, flight: { ...start.flight, t: 60 }, log }
  given.again = { s, start, after: [end], end, same: true } satisfies Replay
  const journal: Journal = { format: FORMAT, id: 'test', version: 'test', date: '', mode: 'steps', exam: false, ...drawnFor(s), settings: {}, entries: [{ do: 'fly', t: 0, at: 0, n: 600 }], last: lastOf(end) }
  const tower = s.interpolate('{station}')
  expect(linesOf(tell(journal)).filter((x) => x.includes('«'))).toEqual([
    ' 1:00  Archer 2 : « Remise de gaz. »',
    ` 1:00  ${tower} : « Rappelez en finale. »`,
    ' 1:00  Archer 2 : « Je rappelle en finale. »',
    ` 1:00  ${tower} : « Archer, au parking. »`,
  ])
})
