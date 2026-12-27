import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOfLabels } from '../src/audio/lines'
import { rightWords } from '../src/components/titles'
import { exercises } from '../src/data'
import { blocks, slipKinds, type Block, type PilotLine } from '../src/data/schema'
import { minutesAway, offeredAt } from '../src/exercise/direction'
import { compose, isAnswer, judged, labels, lineNow, lineOver, rightMessage, rightMessages, silentS, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { intentsOf, reachable } from '../src/exercise/route'
import { everyFlight, loadScenario, startState, wordsOf, type Flight, type Scenario } from '../src/exercise/scenario'

const permutations = <T>(all: T[]): T[][] => (all.length < 2 ? [all] : all.flatMap((x, i) => permutations(all.toSpliced(i, 1)).map((rest) => [x, ...rest])))
/** Every message of every exercise: a new one follows the rule without a change here. */
const pilotLines = Object.keys(exercises).flatMap((id) =>
  everyFlight(id).flatMap((s) => reachable(s).flatMap((step) =>
    (s.texts.steps[step]!.radio ?? []).flatMap((x) => (x.who === 'pilot' ? [{ id, s, step, raw: x, line: offeredAt(s, x, startState(s)) }] : [])),
  )),
)
const calls = pilotLines.filter((x) => x.line.elements.some((e) => e.block))
/** The words of a call, by part, for each thing that the pilot may announce. */
const inParts = (s: Scenario, line: PilotLine) =>
  (intentsOf(line).length ? intentsOf(line) : [undefined]).map((intent) => {
    const words = wordsOf(line, intent).map(s.interpolate)
    const blockOf = (word: string) => line.elements.find((x) => ('text' in x ? [x] : x.choices.flatMap((c) => [c, ...(c.then ? [c.then] : [])])).some((y) => s.interpolate(y.text) === word))!.block
    return { intent, words, parts: blocks.map((b) => words.filter((x) => blockOf(x) === b)) }
  })
const situation = blocks.indexOf('situation')

describe('the four parts of a call', () => {
  it('are in the data for each call, in their order, and an answer to the tower has its own list', () => {
    for (const { s, step, raw } of pilotLines) {
      const asked = raw.elements.filter((x) => !('anywhere' in x && x.anywhere))
      const mine = asked.map((x) => x.block)
      const first = asked[0]!
      const isCall = 'text' in first && ['{station}', '{airfield}'].includes(first.text)
      if (isCall) expect(mine, step).not.toContain(undefined)
      expect(new Set(mine.map((x) => x === undefined)).size, step).toBe(1)
      // Without parts, it is an answer to the tower, and nothing else.
      expect(mine[0] === undefined, step).toBe(isAnswer(s, raw))
      if (mine[0] === undefined) continue
      expect(raw.orders, step).toBeUndefined()
      const places = mine.map((x) => blocks.indexOf(x as Block))
      expect(places, step).toEqual(places.toSorted((a, b) => a - b))
    }
    expect(calls.length).toBeGreaterThan(100)
  })
  it('are free inside: every order is right, in the words of the pilot, with its sounds', () => {
    let several = 0
    for (const { s, line, step } of calls) for (const { intent, words, parts } of inParts(s, line)) {
      const orders = parts.reduce<string[][]>((all, part) => all.flatMap((before) => permutations(part).map((x) => [...before, ...x])), [[]])
      if (parts[situation]!.length > 2) several++
      for (const order of orders) {
        const spare = 'spare' in line.elements[0]! && line.elements[0].spare
        for (const said of [order, ...(spare ? [order.slice(1)] : [])]) {
          const message = compose(s, line, said)
          expect(message.problems, `${step}: ${said.join(', ')}`).toBeUndefined()
          expect(message.advice).toBeUndefined()
          if (intent) expect(message.intent).toBe(intent)
          if (said.join() !== words.join()) expect(message.text.toLowerCase()).toBe(`${said.join(', ')}.`.toLowerCase())
          const sound = soundOfLabels(s, said)
          for (const x of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(x, true)}`), x.text).toBe(true)
        }
      }
    }
    // The type, the minutes and the altitude, with a tower.
    expect(several).toBeGreaterThan(20)
  })
  it('keep their order: the mistake tells which one comes too late', () => {
    for (const { s, line, step } of calls) for (const { parts } of inParts(s, line)) {
      const there = blocks.flatMap((block, i) => (parts[i]!.length ? [{ block, words: parts[i]! }] : []))
      for (let i = 1; i < there.length; i++) {
        const said = there.toSpliced(i - 1, 2, there[i]!, there[i - 1]!).flatMap((x) => x.words)
        expect(compose(s, line, said).problems, `${step}: ${said.join(', ')}`).toEqual({ whys: [], missing: [], order: true, misplaced: { first: there[i - 1]!.block, then: there[i]!.block } })
      }
    }
  })
  it('are the same for an answer to another aircraft', () => {
    for (const s of pilotLines.map((x) => x.s).filter((x, i, all) => x.texts.replies && all.indexOf(x) === i)) for (const kind of slipKinds) {
      const { labels: pieces } = s.texts.replies!.right[kind]
      const places = pieces.flatMap((x) => (x.block ? [blocks.indexOf(x.block)] : []))
      expect(places, kind).toEqual(places.toSorted((a, b) => a - b))
      expect(pieces.filter((x) => !x.block).every((x) => x.text === 'négatif'), kind).toBe(true)
    }
  })
  it('may say what is true too early, or once more: neither a mistake nor a remark', () => {
    let several = 0
    for (const { s, line, step } of calls) {
      const said = [...line.elements.map((x) => ({ block: x.block, word: 'text' in x ? x.text : x.choices[0]!.text }))]
      for (const more of (line.extra ?? []).flatMap((x) => ('block' in x ? [x] : []))) {
        several++
        const parts = blocks.flatMap((block) => [...said.filter((x) => x.block === block).map((x) => x.word), ...(more.block === block ? [more.text] : [])]).map(s.interpolate)
        const message = compose(s, line, parts)
        expect(message.problems, `${step}: ${parts.join(', ')}`).toBeUndefined()
        expect(message.advice, step).toBeUndefined()
        // The rest is still due. « Run up » has no callsign.
        const first = said.find((x) => x.block === 'self') ?? said[0]!
        expect(compose(s, line, parts.filter((x) => x !== s.interpolate(first.word))).problems, step).toBeDefined()
      }
      const [one, two] = (line.extra ?? []).flatMap((x) => ('one' in x && x.one ? [x] : []))
      if (one && two) expect(compose(s, line, [...said.map((x) => x.word), one.text, two.text].map(s.interpolate)).problems?.whys, step).toEqual([s.interpolate(one.one!)])
    }
    expect(several).toBeGreaterThan(8)
  })
  it('do not hide a wrong word, nor a missing one', () => {
    for (const { s, line, step } of calls) for (const { words } of inParts(s, line).slice(0, 1)) {
      const said = words.toReversed()
      const me = s.interpolate(line.elements.flatMap((x) => (x.block === 'self' && 'text' in x && !x.spare ? [x.text] : []))[0] ?? '')
      if (me && words.length > 1) expect(compose(s, line, said.filter((x) => x !== me)).problems!.missing.length, step).toBeGreaterThan(0)
      expect(compose(s, line, [...said, s.interpolate(line.traps[0]!.text)]).problems!.whys.length, step).toBeGreaterThan(0)
    }
  })
})

const arrival = (exercise: string, flight: Partial<Flight> = {}) =>
  loadScenario(exercise, undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [], ...flight })
/** Until the pilot has to say where they are. */
function atArrivalCall(s: Scenario): LiveSession {
  let x = startLive(s)
  const talks = () => !x.onAir && x.openSinceT !== undefined
  while (!talks() || !lineNow(s, x).elements.some((e) => 'block' in e && e.block === 'situation')) {
    if (x.flight.t > 120) throw new Error('This message never comes')
    if (x.onAir) x = x.flight.t - x.onAir.t >= silentS(x.onAir) ? lineOver(s, x) : tickLive(s, x)
    else x = talks() ? speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x))) : tickLive(s, x)
  }
  return x
}

describe('the first message of an arrival with a tower', () => {
  it('is right with the altitude before the minutes, and the log keeps that order', () => {
    const s = arrival('tour-de-piste', { wingmen: 1 })
    const x = atArrivalCall(s)
    const line = lineNow(s, x)
    const [me, planes, minutes, altitude, wish] = wordsOf(line, 'land').map(s.interpolate)
    const parts = [me!, planes!, altitude!, minutes!, wish!]
    const after = speak(s, x, x.lineIndex, compose(s, line, parts))
    expect(after.faults).toEqual([])
    expect(after.log.at(-1)).toMatchObject({ passed: true, parts })
    const early = speak(s, x, x.lineIndex, compose(s, line, [me!, planes!, wish!, altitude!, minutes!]))
    expect(early.faults[0]!.message!.problems).toMatchObject({ order: true, misplaced: { first: 'situation', then: 'intentions' } })
  })
  it('is right with the name of the airfield, that the tower does not need any more, but only in first place', () => {
    for (const exercise of ['tour-de-piste', 'tour-kobuleti']) for (const wingmen of [undefined, 1] as const) {
      const s = arrival(exercise, { ...(wingmen && { wingmen }) })
      const x = atArrivalCall(s)
      const line = lineNow(s, x)
      const station = s.interpolate('{station}')
      const words = wordsOf(line, intentsOf(line)[0]).map(s.interpolate)
      expect(labels(s, line)).toContain(station)
      expect(words).not.toContain(station)
      expect(compose(s, line, [station, ...words]).problems).toBeUndefined()
      expect(speak(s, x, x.lineIndex, compose(s, line, [station, ...words])).faults).toEqual([])
      expect(compose(s, line, [words[0]!, station, ...words.slice(1)]).problems).toMatchObject({ misplaced: { first: 'station', then: 'self' } })
    }
  })
})

describe('what was right when the pilot began to prepare the message', () => {
  it('still is when they send it: the minutes, but not any number', () => {
    const s = arrival('tour-de-piste')
    const x = atArrivalCall(s)
    const begun = x.flight
    const n = minutesAway(s, begun)
    expect(n).toBeGreaterThanOrEqual(3)
    // Much closer now: that number would be wrong.
    const flight = { ...begun, x: begun.x / 4, y: begun.y / 4 }
    expect(minutesAway(s, flight)).toBeLessThan(n - 1)
    const raw = s.texts.steps.arrival!.radio![2] as PilotLine
    const message = compose(s, offeredAt(s, raw, begun), wordsOf(offeredAt(s, raw, begun)).map(s.interpolate))
    expect(judged(s, raw, flight, message).problems!.whys[0]).toMatch(/^Vous êtes à \d minutes? environ/)
    expect(judged(s, raw, flight, { ...message, begun }).problems).toBeUndefined()
    const far = message.text.replace(`${n} minutes`, `${n + 4} minutes`)
    const wrong = judged(s, raw, flight, { text: far, begun, parts: wordsOf(offeredAt(s, raw, begun)).map((w) => s.interpolate(w).replace(`${n} minutes`, `${n + 4} minutes`)) })
    expect(wrong.problems).toMatchObject({ order: false })
    expect(wrong.problems!.whys[0]).toMatch(/^Vous êtes à/)
  })
})

describe('the right sentence after a mistake', () => {
  it('is only one: with the choice of the pilot, or the closest to what they said', () => {
    const s = arrival('tour-de-piste', { wingmen: 1 })
    const line = lineNow(s, atArrivalCall(s))
    const rights = rightMessages(s, line)
    expect(rights.length).toBe(2)
    for (const right of rights) {
      expect(rightWords(s, line, rights, { intent: right.intent })).toBe(right.text)
      expect(rightWords(s, line, rights, { text: right.text.replace(/à \d minutes de vos installations, /, '') })).toBe(right.text)
    }
    expect(rightWords(s, line, rights)).toBe(rights[0]!.text)
  })
})
