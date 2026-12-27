import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOfLabels } from '../src/audio/lines'
import { exercises } from '../src/data'
import type { PilotLine } from '../src/data/schema'
import { compose, labels, sentences, talksAlone } from '../src/exercise/live'
import { reachable } from '../src/exercise/route'
import { composeReply, replyLabels, replySentences } from '../src/exercise/slips'
import { everyFlight, loadScenario, wordsOf, worldOf, type Scenario } from '../src/exercise/scenario'
import { everyWingCall } from '../src/exercise/wingmen'
import { flyCase, scenarioOf } from './fly'

const TOWERS = ['tour-de-piste', 'tour-kobuleti']
const orders = <T>(all: T[]): T[][] => (all.length < 2 ? [all] : all.flatMap((x, i) => orders(all.toSpliced(i, 1)).map((rest) => [x, ...rest])))
const words = (text: string) => text.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean).join(' ')
/** Every answer to the tower with several parts, for one flight of each kind. */
const answers = TOWERS.flatMap((id) => everyFlight(id).flatMap((s) => reachable(s).flatMap((step) => {
  const { radio = [] } = s.texts.steps[step] ?? {}
  return radio.flatMap((x, i) => (x.who === 'pilot' && radio[i - 1]?.who === 'tower' && x.elements.length > 2 && x.elements.at(-1)!.role === 'Indicatif' ? [{ s, step, line: x }] : []))
})))

describe('an answer to the tower', () => {
  it('is right in any order, with the callsign last, and there is a remark when it is first', () => {
    let count = 0
    for (const { s, step, line } of answers) {
      const all = wordsOf(line).map(s.interpolate)
      const name = all.at(-1)!
      for (const x of orders(all)) {
        const message = compose(s, line, x)
        if (x[0] !== name && x.at(-1) !== name) {
          expect(message.problems, `${step}: ${x.join(', ')}`).toMatchObject({ whys: [], missing: [], order: true })
          continue
        }
        expect(message.problems, `${step}: ${x.join(', ')}`).toBeUndefined()
        expect(message.advice).toBe(x[0] === name ? s.texts.answers!.nameFirst : undefined)
        expect(words(message.text)).toBe(words(x.join(' ')))
        const sound = soundOfLabels(s, x)
        for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
        count++
      }
    }
    expect(count).toBeGreaterThan(100)
  })
  it('does not name the tower: at the beginning or at the end, it is only a remark', () => {
    for (const { s, step, line } of answers) {
      const station = s.interpolate('{station}')
      const all = wordsOf(line).map(s.interpolate)
      const why = s.interpolate(s.texts.answers!.station)
      expect(labels(s, line), step).toContain(station)
      for (const said of [[station, ...all], [...all, station]]) {
        expect(compose(s, line, said)).toMatchObject({ text: expect.stringContaining(station), parts: said, advice: why })
        expect(compose(s, line, said).problems).toBeUndefined()
        const sound = soundOfLabels(s, said)
        for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
      }
      expect(compose(s, line, [station, all.at(-1)!, ...all.slice(0, -1)]).advice).toBe(`${s.texts.answers!.nameFirst} ${why}`)
      expect(compose(s, line, [all[0]!, station, ...all.slice(1)]).problems, step).toMatchObject({ order: true })
      expect(compose(s, line, [station, ...all.slice(0, -1)]).problems!.missing, step).toEqual(['Indicatif'])
    }
  })
  it('« reçu » may begin the answer to a circuit above the runway, and comes nowhere else', () => {
    const circuits = answers.filter(({ line }) => line.extra?.some((x) => x.text === 'Reçu'))
    expect(circuits.length).toBeGreaterThan(0)
    for (const { s, line } of circuits) {
      const all = wordsOf(line).map(s.interpolate)
      const said = ['Reçu', ...all]
      expect(labels(s, line)).toContain('Reçu')
      expect(compose(s, line, said)).toMatchObject({ parts: said, text: expect.stringMatching(/^Reçu, circuit blanc/) })
      expect(compose(s, line, said).problems).toBeUndefined()
      expect(compose(s, line, said).advice).toBeUndefined()
      expect(compose(s, line, [...all, 'Reçu']).problems).toMatchObject({ order: true })
      expect(compose(s, line, ['Reçu', all.at(-1)!]).problems!.missing).toHaveLength(all.length - 1)
      const sound = soundOfLabels(s, said)
      for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
    }
  })
  it('« on atterrit piste 25 » is as good as « piste 25, on atterrit »', () => {
    for (const id of TOWERS) {
      const s = scenarioOf({ name: '', exercise: id, runway: '25', flight: { start: 'arrival', from: 'south', wingmen: 3, callsign: { name: 'Ninja' } } }, 'a10c')
      const line = s.texts.steps['tower-last-turn']!.radio!.at(-1) as PilotLine
      expect(compose(s, line, ['on atterrit', `Piste ${s.runway}`, 'Ninja'])).toMatchObject({ text: `On atterrit piste ${s.runway}, Ninja.` })
      expect(compose(s, line, ['on atterrit', 'Ninja', `Piste ${s.runway}`]).problems).toMatchObject({ order: true })
    }
  })
})

describe.each(TOWERS)('after the break, at %s', (id) => {
  const s = scenarioOf({ name: '', exercise: id, runway: '07', flight: { start: 'arrival', from: 'south', wingmen: 3, callsign: { name: 'Ninja' } } }, 'a10c')
  const [call, , answer] = s.texts.steps['tower-last-turn']!.radio as [PilotLine, unknown, PilotLine]
  const field = s.airfield.name
  it('the leader calls for their own aircraft', () => {
    expect(flyCase(s).log.map((x) => x.text)).toContain(`${field}, Ninja leader, dernier virage.`)
    const flight = sentences(s, call).find((x) => x.text === `${field}, Ninja, dernier virage.`)!
    expect(flight.problems!.whys[0]).toContain('vous parlez pour votre avion seul')
    expect(compose(s, call, [field, 'Ninja', 'dernier virage']).problems!.whys[0]).toContain('vous parlez pour votre avion seul')
    expect(compose(s, call, [s.airfield.station, 'Ninja leader', 'dernier virage']).problems).toBeUndefined()
  })
  it('the clearance is for the whole flight, and « leader » there is only a remark', () => {
    expect(flyCase(s).log.map((x) => x.text)).toContain('Piste ' + s.runway + ', on atterrit, Ninja.')
    const said = compose(s, answer, [`Piste ${s.runway}`, 'on atterrit', 'Ninja leader'])
    expect(said.problems).toBeUndefined()
    expect(said.advice).toContain('toute la patrouille')
    expect(compose(s, answer, ['Ninja leader', 'on atterrit', `Piste ${s.runway}`]).problems).toBeUndefined()
  })
  it('on the frequency of the flight, « Ninja leader » is only a remark', () => {
    const out = s.texts.steps['tower-out']!.radio![0] as PilotLine
    expect(compose(s, out, ['Leader', 'sorti'])).toMatchObject({ text: 'Leader, sorti.' })
    const said = compose(s, out, ['Ninja leader', 'sorti'])
    expect(said.problems).toBeUndefined()
    expect(said.advice).toMatch(/«\sLeader\s» suffit/)
    expect(compose(s, out, ['Ninja', 'sorti']).problems!.whys[0]).toContain('désigne toute la patrouille')
  })
})

it('nobody says the name of the flight on its own frequency', () => {
  const hasName = (s: Scenario, text: string) => text.includes(s.callsign.short)
  // One flight of each kind.
  const kinds = new Map(Object.keys(exercises).flatMap(everyFlight).filter((x) => x.wingmen).map((x) => [[x.exercise.id, x.start, x.wingmen, x.together].join(), x]))
  for (const s of kinds.values()) {
    const said = flyCase(s).log.filter((x) => x.flight).map((x) => x.text)
    expect(said.filter((x) => hasName(s, x))).toEqual([])
    if (s.exercise.controlled && s.start === 'arrival' && said.length > 1) expect(said).toEqual(['Leader, sorti.', ...[2, 3, 4].slice(0, s.wingmen).map((n) => `${n}, sorti.`)])
    for (const { radio = [] } of Object.values(s.texts.steps)) for (const line of radio) if (line.who === 'pilot' && line.flight) expect(hasName(s, s.interpolate(wordsOf(line).join(', ')))).toBe(false)
    if (s.exercise.controlled) expect(everyWingCall(worldOf(s)).some((x) => x.text === `${s.callsign.short} 2, sorti.`)).toBe(false)
  }
})

it('a leader who has broken answers another aircraft for themselves', () => {
  const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'west', weatherKnown: true, others: [], wingmen: 3, slips: { calls: [] } })
  const seen: Record<string, boolean> = {}
  flyCase(s, { arrival: 'break', overhead: 'break' }, (x) => { seen[s.exercise.steps[x.route[x.stepIndex]!]!.id] = talksAlone(s, x) })
  expect(seen).toMatchObject({ 'lead-initial': false, 'last-turn': true, 'lead-out': true })
  expect(replySentences(s, 'Bengal', true)[0]!.text).toBe('Négatif Bengal, Archer leader sur la piste.')
  expect(replySentences(s, 'Bengal')[0]!.text).toBe('Négatif Bengal, Archer sur la piste.')
  const parts = ['négatif', 'Bengal', 'Archer leader', 'sur la piste']
  expect(replyLabels(s, 'Bengal', true)).toEqual(expect.arrayContaining(parts))
  expect(composeReply(s, parts, 'Bengal', true)).toMatchObject({ text: 'Négatif Bengal, Archer leader sur la piste.', says: { kind: 'runway' } })
})

it('a pilot alone is never offered the same label twice', () => {
  for (const { s, line } of answers.filter((x) => !x.s.wingmen)) expect(new Set(labels(s, line)).size).toBe(labels(s, line).length)
})
