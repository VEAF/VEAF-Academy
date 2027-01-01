import { whoDoes } from '../src/exercise/participants'
import { describe, expect, it } from 'vitest'
import { exercises, exerciseTexts } from '../src/data'
import { runwayClue, withClue } from '../src/exercise/clue'
import { rightMessages, startLive, tickLive, lineOver, SENTENCE_S } from '../src/exercise/live'
import { lessonScenario, everyLesson, startLesson } from '../src/exercise/lesson'
import { newFlight, wingmenCounts, type Scenario } from '../src/exercise/scenario'
import { chooseAction, currentLine, listensForRunway, skipAhead, startSession, tick } from '../src/exercise/session'
import { lineAt } from '../src/exercise/direction'
import { stepAt } from '../src/exercise/route'

/** The same numbers for the same seed. */
function numbers(seed: number) {
  let x = seed + 1
  return () => (x = (x * 48271) % 2147483647) / 2147483647
}
const flights = (id: string, count = 60): Scenario[] => Array.from({ length: count }, (_, i) =>
  newFlight(id, numbers(i * 7919), { start: i % 4 ? 'arrival' : 'parking', from: 'any', traffic: i % 2 ? 'some' : 'any', slips: i % 2 === 0, points: i % 3 === 0, wingmen: wingmenCounts[i % 3] }))
const noWeather = flights('auto-information', 480).filter((s) => !s.weatherKnown)
const withOthers = noWeather.filter((s) => whoDoes(s, 'laps'))

describe('the pilot has just taken the frequency', () => {
  it.each(Object.keys(exercises))('and has heard nobody yet: %s', (id) => {
    for (const s of flights(id)) {
      expect(startSession(s).log).toEqual([])
      expect(startLive(s).log).toEqual([])
    }
  })
  it('nor in a lesson', () => {
    // A short lesson begins later: the pilot has been there for some minutes.
    for (const lesson of everyLesson.filter((x) => !x.startsLate)) expect(startLesson(lesson, lessonScenario(lesson)).log).toEqual([])
  })
})

describe('without the weather', () => {
  it('somebody says the runway in time for the first call, in real time and in an exam', () => {
    expect(withOthers.length).toBeGreaterThan(30)
    for (const s of withOthers) {
      let x = startLive(s)
      while (!runwayClue(s, x.log)) x = x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      // It is heard to its end, and there is still time for a call.
      const ends = x.flight.t + SENTENCE_S
      while (x.flight.t < ends + 10) x = x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      expect(x.late, `${s.from} ${s.points}`).toBe(false)
      expect(x.faults).toEqual([])
    }
  })
  it('step by step, the first question comes after that message, and not before', () => {
    for (const s of withOthers) {
      let x = startSession(s)
      expect(listensForRunway(s, x)).toBe(true)
      while (x.phase === 'flying') {
        expect(runwayClue(s, x.log)).toBeUndefined()
        x = tick(s, x)
      }
      expect(x.phase).toBe('decision')
      expect(runwayClue(s, x.log)).toBeDefined()
      expect(x.flight.t).toBeLessThan(30)
    }
  })
  it('with nobody, the right answer needs no runway: over the airfield', () => {
    const alone = noWeather.filter((s) => !whoDoes(s, 'laps'))
    expect(alone.length).toBeGreaterThan(5)
    for (const s of alone) {
      let x = startSession(s)
      expect(listensForRunway(s, x)).toBe(false)
      x = skipAhead(s, chooseAction(s, skipAhead(s, x), stepAt(s, x.route, 0).options.find((o) => o.correct)!.id))
      for (const { text } of rightMessages(s, lineAt(s, currentLine(s, x)!, x.flight))) expect(text).not.toMatch(/\b(07|25)\b/)
    }
  })
  it('an explanation quotes the message that gave the runway, once it was heard', () => {
    const s = withOthers.find((x) => x.runway === '25')!
    const { instead } = exerciseTexts['auto-information']!.runwayClue!
    const all = JSON.stringify(exerciseTexts['auto-information'])
    for (const x of instead) expect(all.split(x).length, x).toBeGreaterThan(2)
    const heard = [{ who: 'other', callsign: 'Bengal', text: 'Kobuleti, Bengal, vent arrière main gauche piste 25, pour un toucher.' }]
    const why = `Sur la carte VAC, Sierra mène à la piste 07. La piste en service est la ${s.runway}. Entrez par November Echo ou Echo.`
    const clue = withClue(s, why, heard).replace(/\s/g, ' ')
    expect(clue).toContain('Bengal a annoncé « vent arrière main gauche piste 25 »')
    expect(clue).toMatch(/Entrez par November Echo ou Echo\.$/)
    expect(withClue(s, why, [])).toBe(why)
    expect(withClue(s, why, [{ who: 'other', callsign: 'Bengal', text: 'Kobuleti, Bengal, airborne.' }])).toBe(why)
    expect(withClue({ ...s, weatherKnown: true }, why, heard)).toBe(why)
  })
})
