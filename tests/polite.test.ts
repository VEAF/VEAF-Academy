import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOfLabels } from '../src/audio/lines'
import type { PilotLine } from '../src/data/schema'
import { offeredAt, politeExtras } from '../src/exercise/direction'
import { compose, labels, lineNow, lineOver, readyToTalk, rightMessage, speak, startLive, tickLive } from '../src/exercise/live'
import { everyRunway, loadScenario, startState, wordsOf, type Flight, type Scenario } from '../src/exercise/scenario'

const HELLO = 'bonjour'
const [weather] = everyRunway('auto-information')
const flight = (other: Partial<Flight>) => loadScenario('auto-information', weather!.conditions, { start: 'parking', weatherKnown: true, others: [], ...other })
/** Every first message, on the ground and in the air, alone or with wingmen, and with the tower. */
const first: [string, Scenario, string][] = [
  ...([0, 1, 3] as const).flatMap((wingmen): [string, Scenario, string][] => [
    [`parking, ${wingmen} wingmen`, flight({ wingmen }), 'contact'],
    [`arrival, ${wingmen} wingmen`, flight({ wingmen, start: 'arrival', from: 'south' }), 'arrival'],
    [`arrival by the points, ${wingmen} wingmen`, flight({ wingmen, start: 'arrival', from: 'south', points: true }), 'entry-point'],
  ]),
  ['tower', loadScenario('tour-de-piste'), 'contact'],
  ['tower, arrival', loadScenario('tour-de-piste', undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [] }), 'arrival'],
  ['a controller on duty at Kobuleti', loadScenario('tour-kobuleti', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [] }), 'arrival'],
]
const raw = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine

describe('a polite word', () => {
  it.each(first)('%s: is right at any place but the first one, and right without it', (_, s, step) => {
    const line = offeredAt(s, raw(s, step), startState(s))
    expect(labels(s, line)).toContain(HELLO)
    const rest = wordsOf(line).map(s.interpolate).filter((x) => x !== HELLO)
    expect(compose(s, line, rest).problems).toBeUndefined()
    for (let i = 1; i <= rest.length; i++) {
      const parts = rest.toSpliced(i, 0, HELLO)
      const said = compose(s, line, parts)
      expect(said.problems, parts.join(', ')).toBeUndefined()
      expect(said.advice).toBeUndefined()
      // In the order of the pilot, to read and to hear.
      expect(said.text.toLowerCase()).toBe(`${parts.join(', ')}.`.toLowerCase())
      if (!said.parts) continue
      expect(said.parts).toEqual(parts)
      const sound = soundOfLabels(s, said.parts)
      for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
    }
    expect(compose(s, line, [HELLO, ...rest]).problems).toMatchObject({ missing: [], order: true })
  })
  it.each(first)('%s: changes nothing to the order of the rest, nor to what is missing', (_, s, step) => {
    const line = offeredAt(s, raw(s, step), startState(s))
    const [station, me, ...rest] = wordsOf(line).map(s.interpolate).filter((x) => x !== HELLO)
    if (rest.length) expect(compose(s, line, [me!, station!, HELLO, ...rest]).problems).toMatchObject({ whys: [], missing: [], order: true })
    expect(compose(s, line, [station!, HELLO, ...rest]).problems!.missing).toEqual([line.elements[1]!.role])
  })
  it('comes last in a list that has it only for the pilot, and never in the sentence of the app', () => {
    const s = flight({ start: 'arrival', from: 'south' })
    const line = offeredAt(s, raw(s, 'arrival'), startState(s))
    expect(politeExtras(line)).toEqual([HELLO])
    expect(rightMessage(s, line, 'downwind').text).not.toContain(HELLO)
  })
  it('passes in flight, and the log keeps the order of the pilot', () => {
    const s = flight({ wingmen: 3 })
    let x = startLive(s)
    // The wingmen first.
    x = speak(s, x, 0, rightMessage(s, lineNow(s, x)))
    while (!readyToTalk(s, x)) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
    x = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), [...labels(s, lineNow(s, x)).slice(0, 2), HELLO, 'quatre A-10 au parking']))
    expect(x.faults).toEqual([])
    expect(x.log.at(-1)).toMatchObject({ passed: true, text: 'Kobuleti, Archer, bonjour, quatre A-10 au parking.' })
    expect(x.log.at(-1)!.parts).toHaveLength(4)
  })
})
