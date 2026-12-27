import { describe, expect, it } from 'vitest'
import { shownText, compose, labels, lineNow, lineOver, nextMessage, nextWords, pilotLine, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { MOST_CHOICES, offeredAt } from '../src/exercise/direction'
import { stepAt } from '../src/exercise/route'
import { callsignOf, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, currentLine, leaveRadio, messagePassed, skipAhead, startSession } from '../src/exercise/session'
import { runwayTaken } from '../src/exercise/spacing'
import { visitorCalls } from '../src/exercise/slips'
import { waitsForNobody } from '../src/exercise/waiting'
import type { PilotLine } from '../src/data/schema'

const ID = 'auto-information'
const field = loadScenario(ID).airfield
const nitro = (s: number) => ({ callsign: callsignOf({ name: 'Nitro' }), before: { call: 0, s } })
function flight(runway: '07' | '25', other: Partial<Flight> = {}): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario(ID, { wind: { fromDeg: Math.round(deg), kt: 10 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], ...other })
}
const lineOf = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine
const say = (s: Scenario, step: string, ...words: string[]) => compose(s, lineOf(s, step), ['{station}', '{callsign}', ...words].map(s.interpolate))
const plain = (text: string) => text.replace(/\s/g, ' ')
const stepOf = (s: Scenario, x: LiveSession) => stepAt(s, x.route, x.stepIndex).id

/** Flies right to the first moment when this is true. `plan`: what the pilot announces, by step. `null`: nothing. */
function fly(s: Scenario, plan: Record<string, string | null>, until: (x: LiveSession) => boolean, x = startLive(s)): LiveSession {
  while (!until(x)) {
    if (x.phase !== 'flying' || x.flight.t > 1500) throw new Error(`Never seen: ${stepOf(s, x)}`)
    if (x.onAir) x = x.flight.t - x.onAir.t > 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const line = pilotLine(s, x.lineIndex, route)
      const step = Object.keys(s.texts.steps).find((id) => s.texts.steps[id]!.radio?.includes(line))!
      x = speak(s, x, x.lineIndex, step in plan ? rightMessage(s, lineNow(s, x), plan[step]) : nextWords(s, x))
    } else x = tickLive(s, x)
  }
  return x
}

const flights = (['07', '25'] as const).flatMap((runway) => ([0, 1, 3] as const).flatMap((wingmen) => [false, true].map((points) => [runway, wingmen, points] as const)))

describe('what the pilot will do, when they taxi', () => {
  it.each(flights)('may be left out, or said without the altitude: runway %s, %i wingmen, by the points: %s', (runway, wingmen, points) => {
    const s = flight(runway, { wingmen, points })
    const [taxi, out] = [`${wingmen ? 'on' : 'je'} roule pour la {runway}`, 'pour une sortie {outBy}']
    for (const words of [[taxi], [taxi, out], [taxi, out, '{transit} ft'], ...(wingmen ? [] : [[taxi, 'pour un tour de piste']])]) {
      const message = say(s, 'taxi', ...words)
      expect(message.problems, words.join()).toBeUndefined()
      expect(message.advice, words.join()).toBeUndefined()
      expect(message.text).toBe(`${['Kobuleti', 'Archer', ...words.map(s.interpolate)].join(', ')}.`)
    }
    expect(say(s, 'taxi', taxi).intent).toBeNull()
    expect(say(s, 'taxi', taxi, out).intent).toBe('leave')
  })
  it('names a direction that the runway leads to, and the altitude of the chart', () => {
    const words = (runway: '07' | '25', points: boolean) => plain(rightMessage(flight(runway, { points }), lineOf(flight(runway, { points }), 'taxi'), 'leave').text)
    expect(words('07', false)).toBe("Kobuleti, Archer, je roule pour la 07, pour une sortie par l'est, 2 000 ft.")
    expect(words('25', false)).toBe("Kobuleti, Archer, je roule pour la 25, pour une sortie par l'ouest, 2 000 ft.")
    expect(words('07', true)).toContain('pour une sortie par le nord-est,')
    expect(words('25', true)).toContain('pour une sortie par le nord-ouest,')
  })
  it.each(flights)('explains a direction or an altitude that is not possible: runway %s, %i wingmen, by the points: %s', (runway, wingmen, points) => {
    const s = flight(runway, { wingmen, points })
    const taxi = `${wingmen ? 'on' : 'je'} roule pour la {runway}`
    expect(say(s, 'taxi', taxi, 'pour une sortie {notOutBy}', '{transit} ft').problems!.whys[0]).toContain(s.interpolate('la sortie se fait {outBy} ou par'))
    expect(plain(say(s, 'taxi', taxi, 'pour une sortie {outBy}', '{ceiling} ft').problems!.whys[0]!)).toContain('à 2 000 ft MSL')
    // Both are in the list, with no more labels than digits.
    const offered = labels(s, offeredAt(s, lineOf(s, 'taxi'), startState(s)))
    expect(offered).toEqual(expect.arrayContaining(['pour une sortie {notOutBy}', '{ceiling} ft', '{transit} ft'].map(s.interpolate)))
    expect(offered.length).toBeLessThanOrEqual(MOST_CHOICES)
  })
  it('has one intention, and the altitude goes with the way out', () => {
    const s = flight('07')
    const [taxi, lap, out, ft] = ['je roule pour la {runway}', 'pour un tour de piste', 'pour une sortie {outBy}', '{transit} ft']
    expect(say(s, 'taxi', taxi, lap, out).problems!.whys.map(plain)).toEqual(['Annoncez une seule intention : le tour de piste, ou la sortie.'])
    for (const words of [[taxi, ft], [taxi, lap, ft]]) expect(say(s, 'taxi', ...words).problems!.whys, words.join()).toEqual([expect.stringContaining("C'est l'altitude d'une sortie de zone.")])
  })
  it('does not offer a circuit to a flight that leaves', () => {
    for (const wingmen of [1, 3] as const) expect(sentences(flight('07', { wingmen }), lineOf(flight('07', { wingmen }), 'taxi')).some((x) => x.text.includes('tour de piste'))).toBe(false)
  })
  it('stays short for another aircraft', () => {
    expect(visitorCalls.taxi(flight('07'), 'Nitro')).toBe('Kobuleti, Nitro, je roule pour la 07.')
  })

  const goes = (s: Scenario, x: LiveSession) => fly(s, {}, (y) => ['crosswind', 'leave'].includes(stepOf(s, y)), x)
  it.each([
    // Said at the taxi, then with « airborne », and where the aircraft goes.
    ['leave', null, 'leave'], ['stay', null, 'crosswind'], [null, null, 'crosswind'], ['leave', 'stay', 'crosswind'], ['stay', 'leave', 'leave'], [null, 'leave', 'leave'],
  ] as const)('does not bind the pilot: %s, then %s', (taxi, airborne, then) => {
    const s = flight('07')
    const x = goes(s, fly(s, { taxi, airborne }, (y) => stepOf(s, y) === 'airborne' && y.log.some((z) => z.passed && z.text.includes('airborne'))))
    expect(stepOf(s, x)).toBe(then)
    expect(x.faults).toEqual([])
    // Step by step, the same thing.
    let y = startSession(s)
    while (!['crosswind', 'leave'].includes(stepAt(s, y.route, y.stepIndex).id)) {
      const id = stepAt(s, y.route, y.stepIndex).id
      if (y.phase === 'decision') y = chooseAction(s, y, stepAt(s, y.route, y.stepIndex).options.find((o) => o.correct)!.id)
      else if (currentLine(s, y)) y = messagePassed(s, y, id === 'taxi' ? taxi : id === 'airborne' ? airborne : undefined)
      else y = y.phase === 'radioDone' ? leaveRadio(s, y) : skipAhead(s, y)
    }
    expect(stepAt(s, y.route, y.stepIndex).id).toBe(then)
  })
  it('leaves the time to change after « airborne » alone', () => {
    const s = flight('07')
    const x = fly(s, { taxi: 'stay', airborne: null }, (y) => !y.onAir && y.openSinceT !== undefined && lineNow(s, y).optional === true)
    const said = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'leave'))
    expect(said.log.at(-1)).toMatchObject({ passed: true })
    expect(stepOf(s, goes(s, said))).toBe('leave')
  })
})

describe('« je m\'aligne et j\'attends »', () => {
  /** At the holding point, with somebody still on the runway, or nobody. */
  function held(taken: boolean, wingmen: Flight['wingmen'] = 0): { s: Scenario; x: LiveSession; line: PilotLine } {
    for (let before = 0; before < 150; before += 10) {
      const s = flight('07', { wingmen, others: [nitro(before)] })
      const due = (y: LiveSession) => !y.onAir && y.openSinceT !== undefined && nextMessage(s, y) === y.lineIndex && lineNow(s, y).waiting !== undefined
      const x = fly(s, {}, (y) => due(y) && readyToTalk(s, y))
      if (runwayTaken(s, x.flight, x.detours) === taken) return { s, x, line: lineNow(s, x) }
    }
    throw new Error('Never seen')
  }
  it.each([[0, "je m'aligne et j'attends"], [1, "on s'aligne et on attend"], [3, "on s'aligne et on attend"]] as const)('is right, and lines up: %i wingmen', (wingmen, words) => {
    for (const taken of [true, false]) {
      const { s, x, line } = held(taken, wingmen)
      const message = compose(s, line, ['Kobuleti', 'Archer', "point d'attente 07", words])
      expect(message.problems).toBeUndefined()
      expect(message.waits).toBeUndefined()
      expect(shownText(s, line, message.text)).toContain(words)
      const said = speak(s, x, x.lineIndex, message)
      expect(said.faults).toEqual([])
      expect(said.log.at(-1)).toMatchObject({ passed: true, text: `Kobuleti, Archer, point d'attente 07, ${words}.` })
      // Useful behind somebody who is still on the runway. Otherwise a remark, and never one for the usual words.
      const remark = waitsForNobody(s, line, message.text, x.detours, x.flight)
      if (taken) expect(remark).toBeUndefined()
      else expect(remark).toContain('la piste est libre')
      expect(waitsForNobody(s, line, rightMessage(s, line).text, x.detours, x.flight)).toBeUndefined()
      expect(sentences(s, line).some((y) => !y.problems && y.text === message.text)).toBe(true)
    }
  })
  it('has no remark when the runway was taken as the pilot prepared it', () => {
    const { s, x, line } = held(true)
    const text = "Kobuleti, Archer, point d'attente 07, je m'aligne et j'attends."
    let later = x
    while (runwayTaken(s, later.flight, later.detours)) later = later.onAir ? lineOver(s, later) : tickLive(s, later)
    expect(waitsForNobody(s, line, text, later.detours, later.flight)).toBeDefined()
    expect(waitsForNobody(s, line, text, later.detours, later.flight, x.flight)).toBeUndefined()
  })
  it('is neither said twice, nor with « je maintiens point d\'attente »', () => {
    const { s, line } = held(false)
    const with_ = (...words: string[]) => compose(s, line, ['Kobuleti', 'Archer', "point d'attente 07", ...words]).problems?.whys
    expect(with_("je m'aligne", "je m'aligne et j'attends")).toEqual([expect.stringContaining('Une fois suffit')])
    expect(with_("j'ai visuel sur un appareil en base", "je maintiens point d'attente 07", "je m'aligne et j'attends")).toEqual([expect.stringContaining("au point d'attente, ou sur la piste")])
  })
  it('does not go before an aircraft on its base leg or its final', () => {
    for (let before = 0; before < 150; before += 10) {
      const s = flight('07', { others: [nitro(before)] })
      const x = fly(s, {}, (y) => !y.onAir && y.openSinceT !== undefined && nextMessage(s, y) === y.lineIndex && lineNow(s, y).waiting !== undefined)
      if (readyToTalk(s, x)) continue
      const said = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), ['Kobuleti', 'Archer', "point d'attente 07", "je m'aligne et j'attends"]))
      expect(said.faults).toMatchObject([{ kind: 'busy' }])
      return
    }
    throw new Error('Never seen')
  })
})
