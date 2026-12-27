import { describe, expect, it } from 'vitest'
import { airfields } from '../src/data'
import { allSpokenLines } from '../src/audio/lines'
import { unplaced } from '../src/exercise/direction'
import { compose, labels, rightMessages, script } from '../src/exercise/live'
import { loadScenario, type Flight } from '../src/exercise/scenario'

const flying = (exercise: string, flight: Partial<Flight>) => loadScenario(exercise, undefined, { start: 'arrival', weatherKnown: true, others: [], ...flight })
const DIRECTION = /^(nord|sud|est|ouest)(-(est|ouest))?$/i

describe('a reporting point with the name of a direction', () => {
  it('is known as such, in any airfield', () => {
    for (const { id, reportingPoints } of Object.values(airfields)) {
      for (const { name, radio = name, likeDirection = false } of reportingPoints?.value ?? []) expect(likeDirection, `${id}, ${name}`).toBe(DIRECTION.test(radio))
    }
  })

  const ways = (['north', 'east', 'south'] as const).flatMap((from) => ([0, 1, 3] as const).flatMap((wingmen) => [true, false].map((waits) => ({ from, wingmen, waits }))))
  it.each(ways)('is said with « point », and never twice: $from, $wingmen wingmen, waits: $waits', (way) => {
    const s = flying('tour-kobuleti', { ...way, callsign: { name: 'Nitro' }, aircraft: 'm2000c' })
    const { said } = s.gate!
    const all = allSpokenLines(s).map((x) => x.text).filter((x) => new RegExp(`(^|[^-])\\b${said}\\b(?!-)`).test(x))
    expect(all.length).toBeGreaterThan(5)
    for (const text of all) expect(text).toMatch(new RegExp(`([Pp]oint|d'entrée) ${said}`))
    expect(all.join(' ')).not.toMatch(/point point|au le point|à au|par au/)
  })

  it('has the words that the tower and the pilot say', () => {
    // From the west in 07, the downwind leg begins near the North-East point.
    const s = flying('tour-kobuleti', { from: 'west', waits: true, callsign: { name: 'Nitro' }, aircraft: 'm2000c' })
    const all = script(s).map((x) => (x.who === 'pilot' ? rightMessages(s, unplaced(x.line))[0]!.text : s.interpolate(x.line.text)))
    expect(all).toContain('Piste 07, QNH 1013, je rappelle au point Nord-Est, Nitro.')
    expect(all).toContain('Kobuleti, Nitro, au point Nord-Est.')
    expect(all).toContain('Nitro, attendez à vue verticale point Nord-Est, je vous rappelle.')
    expect(all).toContain("J'attends verticale point Nord-Est, Nitro.")
  })

  it('is right without « point » too', () => {
    const s = flying('tour-kobuleti', { from: 'north', callsign: { name: 'Nitro' }, aircraft: 'm2000c' })
    for (const x of script(s)) {
      if (x.who !== 'pilot' || x.line.direction) continue
      const words = labels(s, x.line)
      const place = words.find((y) => y.endsWith('au point Nord-Est'))
      if (!place || x.line.traps.some((y) => s.interpolate(y.text) === place)) continue
      const parts = rightMessages(s, x.line)[0]!.text.replace(/\.$/, '').split(', ').map((y) => words.find((z) => z.toLowerCase() === y.toLowerCase())!)
      expect(parts, String(parts)).toContain(place)
      expect(compose(s, x.line, parts).problems).toBeUndefined()
      expect(compose(s, x.line, parts.map((y) => y.replace('au point Nord-Est', 'Nord-Est'))).problems).toBeUndefined()
    }
  })

  it('changes nothing for the other names', () => {
    const s = flying('tour-de-piste', { from: 'west' })
    const all = script(s).map((x) => (x.who === 'pilot' ? rightMessages(s, unplaced(x.line))[0]!.text : s.interpolate(x.line.text))).join(' ')
    expect(all).toContain(`rappelez ${s.downwindGate!.said}.`)
    expect(all).not.toMatch(/au point|le point/)
  })
})
