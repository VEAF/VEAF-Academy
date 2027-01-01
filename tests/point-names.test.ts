import { describe, expect, it } from 'vitest'
import { airfields } from '../src/data'
import { allSpokenLines } from '../src/audio/lines'
import { unplaced } from '../src/exercise/direction'
import { rightMessages, script } from '../src/exercise/live'
import { loadScenario, type Flight } from '../src/exercise/scenario'

const flying = (exercise: string, flight: Partial<Flight>) => loadScenario(exercise, undefined, { start: 'arrival', weatherKnown: true, others: [], ...flight })
const LETTERS: Record<string, string> = { North: 'November', South: 'Sierra', East: 'Echo', West: 'Whiskey' }

describe('a reporting point with the name of a cardinal point', () => {
  it('is said with the radio alphabet, at any airfield', () => {
    for (const { id, reportingPoints } of Object.values(airfields)) {
      for (const { name, radio = name } of reportingPoints?.value ?? []) expect(radio, `${id}, ${name}`).toBe(name.split('-').every((x) => x in LETTERS) ? name.split('-').map((x) => LETTERS[x]).join(' ') : name)
    }
  })

  const ways = ['tour-kobuleti', 'tour-batumi', 'tour-krasnodar', 'auto-information', 'auto-information-batumi', 'auto-information-krasnodar'].flatMap((exercise) => (['north', 'east', 'south', 'west'] as const).map((from) => ({ exercise, from })))
  it.each(ways)('is never said like a direction: $exercise, from the $from', ({ exercise, from }) => {
    for (const { text } of allSpokenLines(flying(exercise, { from, points: true }))) expect(text).not.toMatch(/point (d'entrée |de sortie )?(nord|sud|est|ouest)\b(?! )/i)
  })

  it('has the words that the tower and the pilot say', () => {
    // From the west in 07, the downwind leg begins near the North-East point.
    const s = flying('tour-kobuleti', { from: 'west', waits: true, callsign: { name: 'Nitro' }, aircraft: 'm2000c' })
    const all = script(s).map((x) => (x.who === 'pilot' ? rightMessages(s, unplaced(x.line))[0]!.text : s.interpolate(x.line.text)))
    expect(all).toContain('Piste 07, QNH 1013, je rappelle November Echo, Nitro.')
    expect(all).toContain('Kobuleti, Nitro, November Echo.')
    expect(all).toContain('Nitro, attendez à vue verticale November Echo, je vous rappelle.')
    expect(all).toContain("J'attends verticale November Echo, Nitro.")
  })
})
