import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { soundFile, soundOfLabels } from '../src/audio/lines'
import { compose, finishNow, labels, lineOver, nextMessage, pilotLine, results, rightMessage, SENTENCE_S, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession, type Message } from '../src/exercise/live'
import { loadScenario, wordsOf, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { reachable } from '../src/exercise/route'
import { chooseAction, startSession, tick } from '../src/exercise/session'
import { stillCheckingIn } from '../src/exercise/wingmen'

const flight = (id: string, wingmen: Wingmen = 3) =>
  loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], wingmen, ...(id === 'tour-de-piste' && { gate: 'OQIZO' }) })
const flyFor = (s: Scenario, x: LiveSession, seconds: number) => {
  for (const until = x.flight.t + seconds; x.flight.t < until;) x = x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
  return x
}
const texts = (x: { log: readonly { text: string }[] }) => x.log.map((l) => l.text)
const stepOf = (s: Scenario, { route, stepIndex }: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[route[stepIndex]!]!.id
/** The message about this place of the script, on the frequency of the flight or on the common one. */
const say = (s: Scenario, x: LiveSession, index: number, message: Message, toFlight?: true) => speak(s, x, index, { ...message, flight: toFlight })
const ask = (s: Scenario) => rightMessage(s, pilotLine(s, 0))
const call = (s: Scenario) => rightMessage(s, pilotLine(s, 1))

const FAULTY = { problems: expect.anything() }

describe.each(['auto-information', 'tour-de-piste'])('the check-in of a flight at the parking: %s', (id) => {
  it.each([1, 3] as const)('comes first: the leader asks, and %i wingmen answer on the frequency of the airfield', (wingmen) => {
    const s = flight(id, wingmen)
    let x = flyFor(s, startLive(s), 20)
    expect(x.log).toEqual([])
    x = flyFor(s, say(s, x, 0, ask(s), true), 0.5)
    expect(texts(x)).toEqual(["Flight, on s'annonce."])
    x = flyFor(s, x, 16)
    expect(texts(x)).toEqual(["Flight, on s'annonce.", 'Archer 2.', 'Archer 3.', 'Archer 4.'].slice(0, wingmen + 1))
    expect(x.log.map((l) => l.flight ?? false)).toEqual([true, false, false, false].slice(0, wingmen + 1))
    expect([x.faults, stillCheckingIn(x), nextMessage(s, x)]).toEqual([[], false, 1])
    x = say(s, x, 1, call(s))
    expect(x.faults).toEqual([])
    expect(x.onAir).toMatchObject({ who: 'pilot', passed: true })
    expect(x.onAir!.text).toContain('bonjour')
  })
  it('accepts other words, with « Flight », with the name of the flight, or with nothing', () => {
    const s = flight(id)
    const line = pilotLine(s, 0)
    for (const parts of ['Flight', 'Archer', ''].flatMap((name) => ["on s'annonce", 'annoncez-vous'].map((x) => [name, x].filter(Boolean)))) expect(compose(s, line, parts).problems, parts.join()).toBeUndefined()
    expect(sentences(s, line).find((x) => x.text === 'Flight, check-in.')).toBeDefined()
    expect(sentences(s, line).filter((x) => !x.problems)).toHaveLength(3)
    for (const message of [...sentences(s, line).filter((x) => !x.problems), compose(s, line, ['annoncez-vous'])]) {
      const x = flyFor(s, say(s, startLive(s), 0, message, true), 18)
      expect([x.faults, x.log.length], message.text).toEqual([[], 4])
    }
    expect(compose(s, line, ["on s'annonce", 'annoncez-vous']).problems!.whys).toHaveLength(1)
    expect(compose(s, line, ['Flight', 'Archer', "on s'annonce"]).problems!.whys).toHaveLength(1)
  })
  it('is wrong on the frequency of the airfield, and nobody answers there', () => {
    const s = flight(id)
    const x = flyFor(s, say(s, startLive(s), 0, ask(s)), 12)
    expect(x.faults).toMatchObject([{ kind: 'wrong', message: { problems: { whys: [expect.stringContaining('Ma patrouille')] } } }])
    expect(x.log).toHaveLength(1)
  })
  it('explains to a leader who calls the airfield first that the wingmen may not be on the frequency, and nothing about the frequency', () => {
    const s = flight(id)
    const line = pilotLine(s, 0)
    const first = call(s).text
    const wrong = sentences(s, line).find((x) => x.text === first)!
    expect(wrong, first).toBeDefined()
    const labels = compose(s, line, [s.interpolate('{station}'), 'Archer'])
    for (const [message, toFlight] of [[wrong, undefined], [wrong, true], [labels, undefined]] as const) {
      const x = flyFor(s, say(s, startLive(s), 0, message, toFlight), 12)
      const { whys } = x.faults[0]!.message!.problems!
      expect(whys).toHaveLength(1)
      expect(whys[0]).toContain('vous ne savez pas encore')
      expect(whys[0]).not.toContain('Ma patrouille')
      // The wingmen keep quiet, and the check-in is still to be asked.
      expect([x.faults.length, x.log.length, nextMessage(s, x)]).toEqual([1, 1, 0])
      expect(texts(flyFor(s, say(s, x, 0, ask(s), true), 18))).toContain('Archer 4.')
    }
  })
  it('is not over before the last answer: who is missing', () => {
    const s = flight(id)
    const asked = flyFor(s, say(s, startLive(s), 0, ask(s), true), 2)
    const x = say(s, asked.onAir ? lineOver(s, asked) : asked, 1, call(s))
    expect(x.faults).toMatchObject([{ kind: 'early', waits: expect.stringMatching(/réponses.: (?:3, )?4\./) }])
  })
  it('goes on without it after a while: forgotten, and the wingmen keep quiet unless they are asked late', () => {
    const s = flight(id)
    const x = flyFor(s, startLive(s), 63)
    expect([stepOf(s, x), nextMessage(s, x), x.log]).toEqual([id === 'auto-information' ? 'contact' : 'lead-contact', 1, []])
    expect(x.faults).toMatchObject([{ kind: 'late', line: 0 }])
    expect(results(s, finishNow(s, x))[0]).toMatchObject({ line: 0, outcome: 'faulty' })
    const late = flyFor(s, say(s, x, 0, ask(s), true), 18)
    expect(texts(late)).toEqual(["Flight, on s'annonce.", 'Archer 2.', 'Archer 3.', 'Archer 4.'])
    expect(late.faults).toMatchObject([{ kind: 'late', saidLate: true }])
    expect(wholeRouteOf(s, late)).toEqual(wholeRouteOf(s, x))
  })
  it('step by step, is the first question, and the call to the airfield is the next one', () => {
    const s = flight(id)
    const start = startSession(s)
    expect([start.phase, start.log, stepOf(s, start)]).toEqual(['decision', [], 'lead-check-in'])
    expect(s.texts.steps['lead-check-in']!.options['call']!.explain).toContain('vous ne savez pas encore si vos ailiers sont sur la fréquence')
    let wrong = chooseAction(s, start, 'call')
    while (wrong.phase === 'consequence') wrong = tick(s, wrong)
    expect([wrong.phase, wrong.log]).toEqual(['correction', []])
    expect(chooseAction(s, start, 'ask')).toMatchObject({ phase: 'radio', log: [] })
  })
  it('lets every message of the leader to the flight name the flight, or say « Flight », or neither', () => {
    const seen = new Set<string>()
    for (const start of ['parking', 'arrival'] as const) for (const aircraft of ['a10c', 'f16c'] as const) {
      const s = loadScenario(id, undefined, { start, aircraft, weatherKnown: true, others: [], wingmen: 3, ...(id === 'tour-de-piste' && { gate: 'OQIZO' }) })
      for (const step of reachable(s)) for (const line of s.texts.steps[step]!.radio ?? []) if (line.who === 'pilot' && line.flight) {
        seen.add(step)
        const usual = line.elements.map((x) => ('text' in x ? s.interpolate(x.text) : '')).filter((x) => x !== 'Flight')
        for (const name of [[], ['Flight'], ['Archer']]) expect(compose(s, line, [...name, ...usual]), `${step} ${name}`).not.toMatchObject(FAULTY)
        for (const name of ['Flight', 'Archer']) expect(compose(s, line, [name, ...usual]).advice, `${step} ${name}`).toBeUndefined()
        expect(compose(s, line, ['Flight', 'Archer', ...usual]).problems, step).toBeDefined()
        const rights = sentences(s, line).filter((x) => !x.problems).map((x) => x.text)
        for (const { text, problems } of sentences(s, line)) if (problems) expect(rights).not.toContain(text.replace(/^(?:Flight|Archer), /, '').replace(/^./, (x) => x.toUpperCase()))
      }
    }
    expect([...seen].toSorted()).toEqual(['lead-check-in', 'lead-run-up', id === 'auto-information' ? 'lead-out' : 'tower-out'].toSorted())
  })
  it('has nothing to do with a pilot alone, nor with an arrival', () => {
    const s = flight(id, 0)
    expect(stepOf(s, startLive(s))).toBe('contact')
    expect(startSession(s).phase).toBe('decision')
  })
})

describe.each(['auto-information', 'tour-de-piste'])('the first call after the check-in: %s', (id) => {
  const s = flight(id)
  const line = pilotLine(s, 1)
  const [station, ...rest] = wordsOf(line).map(s.interpolate)
  it('may begin with the name of the leader, before the call itself', () => {
    expect(call(s).text).not.toContain('leader')
    expect(labels(s, line)).toContain('Archer leader')
    for (const parts of [['Archer leader', station!, ...rest], ['Archer leader', station!, 'bonjour', ...rest.filter((x) => x !== 'bonjour')]]) {
      const said = compose(s, line, parts)
      expect([said.problems, said.advice], said.text).toEqual([undefined, undefined])
      expect(said.text).toBe(`${parts.join(', ')}.`)
      let x = flyFor(s, say(s, flyFor(s, startLive(s), 1), 0, ask(s), true), 20)
      x = say(s, x, 1, said)
      expect([x.faults, x.onAir]).toMatchObject([[], { who: 'pilot', passed: true }])
      const sound = soundOfLabels(s, parts)
      for (const part of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(part, true)}`), part.text).toBe(true)
    }
  })
  it('still has the name of the flight, and « leader » nowhere else', () => {
    const without = compose(s, line, ['Archer leader', station!, ...rest.filter((x) => x !== 'Archer')]).problems!
    expect(without.missing).toEqual(['Indicatif'])
    expect(without.whys).toEqual([expect.stringMatching(/^Il manque «\sArcher\s»/)])
    expect(compose(s, line, [station!, 'Archer leader', ...rest]).problems).toMatchObject({ order: true })
    expect(sentences(s, line).find((x) => x.text.startsWith(`${station}, Archer leader`))!.problems!.whys[0]).toContain('Il manque')
  })
  it('is the only one: later, the name of the leader is for one aircraft', () => {
    const next = Object.values(s.texts.steps).flatMap((x) => x.radio ?? []).filter((x) => x.who === 'pilot' && x.elements.some((e) => 'text' in e && e.text === '{callsign}' && !e.or) && !x.checkedIn && !x.flight)
    expect(next.length).toBeGreaterThan(5)
    for (const x of next) if (x.who === 'pilot') expect(x.traps.some((t) => t.text === '{self}' && t.why.includes('désigne votre avion seul')), x.cue).toBe(true)
  })
})
