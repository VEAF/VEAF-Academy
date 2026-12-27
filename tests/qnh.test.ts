import { describe, expect, it } from 'vitest'
import { allSpokenLines } from '../src/audio/lines'
import { lessons } from '../src/data'
import type { PilotLine } from '../src/data/schema'
import { compose, labels, rightMessage, sentences } from '../src/exercise/live'
import { lessonScenario } from '../src/exercise/lesson'
import { everyQnhOf, loadScenario, newFlight, wordsOf, type Scenario } from '../src/exercise/scenario'
import { flyCase, scenarioOf } from './fly'

/** The same draw each time. */
function dice(seed: number) {
  let x = seed
  return () => (x = (x * 16807) % 2147483647) / 2147483647
}
const readBacks = (s: Scenario): PilotLine[] =>
  Object.values(s.texts.steps).flatMap((x) => (x?.radio ?? []).filter((line): line is PilotLine => line.who === 'pilot' && line.elements.some((e) => 'text' in e && e.text === 'QNH {qnh}')))

describe.each(['tour-de-piste', 'tour-kobuleti'])('the QNH of the tower, %s', (exercise) => {
  const start = 'arrival'
  it('is drawn for each flight, from 1005 to 1025', () => {
    const seen = new Set(Array.from({ length: 400 }, (_, i) => newFlight(exercise, dice(i * 7919 + 1), { start, from: 'any', traffic: 'any' }).qnhHpa))
    expect([...seen].sort()).toEqual(Array.from({ length: 21 }, (_, i) => 1005 + i))
  })

  it('changes nothing else in the flight', () => {
    const told = (qnhHpa?: number) => flyCase(scenarioOf({ name: '', exercise, runway: '07', flight: { start, from: 'south', qnhHpa } }, 'a10c'))
    const [usual, other] = [told(), told(1021)]
    expect(usual.log.some((x) => x.text.includes('QNH 1013'))).toBe(true)
    expect(other.log.map((x) => x.text.replace('1021', '1013'))).toEqual(usual.log.map((x) => x.text))
    expect(other.flight).toEqual(usual.flight)
  })

  it.each([[1005, 1015], [1013, 1023], [1015, 1025], [1016, 1006], [1025, 1015]])('of %i has a close one among the labels: %i, wrong with its reason', (qnhHpa, close) => {
    for (const wingmen of [undefined, 1] as const) {
      const s = loadScenario(exercise, undefined, { start, from: 'south', weatherKnown: true, others: [], qnhHpa, wingmen })
      expect(readBacks(s).length).toBeGreaterThan(0)
      for (const line of readBacks(s)) {
        const right = wordsOf(line).map(s.interpolate)
        expect(rightMessage(s, line).text).toContain(`QNH ${qnhHpa}`)
        expect(labels(s, line)).toContain(`QNH ${close}`)
        const why = expect.stringContaining(`la tour a donné ${qnhHpa}`)
        expect(compose(s, line, right.map((x) => (x === `QNH ${qnhHpa}` ? `QNH ${close}` : x))).problems!.whys).toContainEqual(why)
        expect(sentences(s, line).find((x) => x.text.includes(`QNH ${close}`))!.problems!.whys).toContainEqual(why)
        expect(compose(s, line, right.filter((x) => x !== `QNH ${qnhHpa}`)).problems!.missing).toEqual(['QNH'])
      }
    }
  })

  it('has one small sound for each number and each voice', () => {
    const s = loadScenario(exercise)
    expect(everyQnhOf(s)).toHaveLength(21)
    for (const who of ['tower', 'pilot'] as const) for (const x of everyQnhOf(s)) {
      const all = allSpokenLines(s).filter((line) => line.who === who && line.text.includes(`QNH ${x}`)).map((line) => line.text)
      expect([...new Set(all)], who).toEqual([`QNH ${x}.`])
    }
  })
})

it('stays the same in a lesson, and is the one of the pilot in a lesson beside their flight', () => {
  for (const lesson of Object.values(lessons).filter((x) => x.group === 'tower')) {
    const s = lessonScenario(lesson)
    expect(s.qnhHpa, lesson.id).toBe(1013)
    expect(lessonScenario(lesson, {}, loadScenario(s.exercise.id, undefined, { start: s.start, weatherKnown: true, others: [], qnhHpa: 1019 })).qnhHpa, lesson.id).toBe(1019)
  }
})
