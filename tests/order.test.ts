import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOfLabels } from '../src/audio/lines'
import type { PilotLine } from '../src/data/schema'
import { offeredAt } from '../src/exercise/direction'
import { compose, lineNow, lineOver, rightMessage, silentS, speak, startLive, tickLive } from '../src/exercise/live'
import { intentsOf } from '../src/exercise/route'
import { everyFlight, loadScenario, startState, wordsOf } from '../src/exercise/scenario'

const swapped = (words: string[], i: number) => words.toSpliced(i - 1, 2, words[i]!, words[i - 1]!)
const placeOf = (line: PilotLine) => line.elements.findIndex((x) => 'swaps' in x && x.swaps)
/** Every message with two parts that may change places, alone and with wingmen, with and without a tower. */
const messages = ['auto-information', 'tour-de-piste', 'tour-kobuleti'].flatMap((id) =>
  everyFlight(id).flatMap((s) => Object.entries(s.texts.steps).flatMap(([step, { radio = [] }]) =>
    radio.flatMap((x) => (x.who === 'pilot' && placeOf(x) > 0 && !(id === 'tour-kobuleti' && step.startsWith('lead-')) ? [{ id, s, step, line: offeredAt(s, x, startState(s)) }] : [])),
  )),
)

describe('two parts of a message that may change places', () => {
  it('are the place and the minutes, and the way out and the frequency', () => {
    const steps = (id: string) => [...new Set(messages.filter((x) => x.id === id).map((x) => x.step))].toSorted()
    expect(steps('auto-information')).toEqual(['arrival', 'entry-point', 'lead-to-exit', 'lead-zone-exit', 'to-exit', 'zone-exit'])
    expect(steps('tour-de-piste')).toEqual(['arrival', 'lead-arrival'])
    expect(steps('tour-kobuleti')).toEqual(['arrival'])
  })
  it('are right both ways, in the words of the pilot, with their sounds', () => {
    for (const { s, line } of messages) for (const intent of intentsOf(line).length ? intentsOf(line) : [undefined]) {
      const usual = wordsOf(line, intent).map(s.interpolate)
      const other = swapped(usual, placeOf(line))
      expect(compose(s, line, usual).problems).toBeUndefined()
      // Also without the station, where it may be left out, and with a polite word.
      for (const parts of [other, ...('spare' in line.elements[0]! && line.elements[0].spare ? [other.slice(1)] : []), ...(line.extra ? [other.toSpliced(2, 0, 'bonjour')] : [])]) {
        const said = compose(s, line, parts)
        expect(said, parts.join(', ')).toMatchObject({ parts, ...(intent && { intent }) })
        expect(said.problems, parts.join(', ')).toBeUndefined()
        expect(said.advice).toBeUndefined()
        expect(said.text.toLowerCase()).toBe(`${parts.join(', ')}.`.toLowerCase())
        const sound = soundOfLabels(s, said.parts!)
        for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
      }
    }
  })
  it('are the only ones: any other change of places is wrong', () => {
    for (const { s, line } of messages) {
      const usual = wordsOf(line, intentsOf(line)[0]).map(s.interpolate)
      const place = placeOf(line)
      for (let i = 1; i < usual.length; i++) {
        // The callsign may come first when a tower answers, but only in an answer that ends with it.
        if (i !== place) expect(compose(s, line, swapped(usual, i)).problems, `${i} ${usual.join(', ')}`).toMatchObject({ order: true })
      }
    }
  })
  it('do not hide a wrong word, nor a missing one', () => {
    for (const { s, line } of messages) {
      const usual = wordsOf(line, intentsOf(line)[0]).map(s.interpolate)
      const other = swapped(usual, placeOf(line))
      const me = other.indexOf(s.interpolate('{callsign}'))
      expect(compose(s, line, other.toSpliced(me, 1)).problems!.missing).toHaveLength(1)
      const trap = s.interpolate(line.traps[0]!.text)
      expect(compose(s, line, [...other, trap]).problems!.whys.length).toBeGreaterThan(0)
    }
  })
  it('keep their order in the log of a flight', () => {
    const s = loadScenario('tour-de-piste', undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [] })
    let x = startLive(s)
    const talks = () => !x.onAir && x.openSinceT !== undefined
    while (!talks() || placeOf(lineNow(s, x)) < 1) {
      if (x.flight.t > 120) throw new Error('This message never comes')
      if (x.onAir) x = x.flight.t - x.onAir.t >= silentS(x.onAir) ? lineOver(s, x) : tickLive(s, x)
      else x = talks() ? speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x))) : tickLive(s, x)
    }
    const line = lineNow(s, x)
    const parts = swapped(wordsOf(line, 'point').map(s.interpolate), placeOf(line))
    x = speak(s, x, x.lineIndex, compose(s, line, parts))
    expect(x.faults).toEqual([])
    expect(x.log.at(-1)).toMatchObject({ passed: true, parts })
    expect(x.log.at(-1)!.text).toMatch(/^Archer, à \d minutes de vos installations, un A-10 /)
  })
})
