import { describe, expect, it } from 'vitest'
import { createSSRApp, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { allSpokenLines, soundName, soundOf, type SpokenLine } from '../src/audio/lines'
import FaultNote from '../src/components/FaultNote.vue'
import { MOST_CHOICES } from '../src/exercise/direction'
import { compose, lineIdAt, lineNow, lineOver, nextMessage, readyToTalk, results, rightMessage, rightMessages, sentences, speak, startLive, tickLive, type LiveSession, type Message } from '../src/exercise/live'
import { answersToChoose, answerTo, everyQuestion, shortAnswers, tooEarly } from '../src/exercise/questions'
import * as steps from '../src/exercise/session'
import { callsignOf, loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'

const stepOf = (s: Scenario, x: LiveSession) => s.exercise.steps[lineIdAt(s, x, x.lineIndex)!.step]!.id
const onAir = (x: LiveSession) => x.onAir && `${x.onAir.callsign ?? x.onAir.who}: ${x.onAir.text.replaceAll('\u00a0', ' ')}`
const heard = (s: Scenario, x: LiveSession) => {
  for (let i = 0; i < 40; i++) x = tickLive(s, x)
  return lineOver(s, x)
}
/** Flies until the pilot has to pass this message of this step, everything right before it. */
function due(s: Scenario, step: string, nth = 0): LiveSession {
  let x = startLive(s)
  for (;;) {
    if (x.phase !== 'flying') throw new Error(`${step} never comes`)
    if (x.onAir) x = heard(s, x)
    else if (readyToTalk(s, x)) {
      const id = lineIdAt(s, x, x.lineIndex)!
      const before = s.texts.steps[s.exercise.steps[id.step]!.id]!.radio!.slice(0, id.nth).filter((y) => y.who === 'pilot').length
      if (stepOf(s, x) === step && before === nth) return x
      x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x)))
    } else x = tickLive(s, x)
  }
}
/** « un A-10 au sud »: the direction depends on the flight, so this label is found by its part of the message. */
const PLACE = 'Avion et position'
const labelOf = (s: Scenario, x: LiveSession, label: string) => {
  const place = lineNow(s, x).elements.find((y) => y.role === label)
  return s.interpolate(place && 'text' in place ? place.text : label)
}
/** Says these labels, and hears them to their end. */
const say = (s: Scenario, x: LiveSession, ...labels: string[]) => heard(s, speak(s, x, x.lineIndex, compose(s, lineNow(s, x), labels.map((y) => labelOf(s, x, y)))))
const choose = (s: Scenario, x: LiveSession, text: string) => heard(s, speak(s, x, x.lineIndex, sentences(s, lineNow(s, x)).find((y) => y.text === s.interpolate(text))!))
const quiet = (s: Scenario, x: LiveSession, seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) x = tickLive(s, x)
  return x
}
const faults = (x: LiveSession) => x.faults.map((f) => `${f.kind}${f.question ? ` ${f.question.kind}` : ''}${f.quiet ? ' quiet' : ''}`)

const alone = { start: 'parking', weatherKnown: true, others: [] } satisfies Flight
const tower = loadScenario('tour-de-piste', undefined, alone)
const arrival = loadScenario('tour-de-piste', undefined, { ...alone, start: 'arrival', from: 'south' })
const somebody = loadScenario('auto-information', undefined, { ...alone, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 10 } }] })
const nobody = loadScenario('auto-information', undefined, alone)
const downwind = 'vent arrière main {side} piste {runway}'

describe('a message that lacks something', () => {
  const cases: [name: string, s: Scenario, step: string, nth: number, said: string[], asked: string, answer: string[]][] = [
    ['a part of the read-back', tower, 'contact', 2, ["Je roule point d'attente piste {runway}", '{callsign}'], 'tower: Archer, collationnez.', ["Je roule point d'attente piste {runway}", 'QNH {qnh}', '{callsign}']],
    ['the whole read-back', tower, 'contact', 2, ['Reçu', '{callsign}'], 'tower: Archer, collationnez.', ["Je roule point d'attente piste {runway}", 'QNH {qnh}', '{callsign}']],
    ['the position', tower, 'downwind', 0, ['{station}', '{callsign}'], 'tower: Archer, indiquez votre position.', [downwind, '{callsign}']],
    ['the altitude', arrival, 'arrival', 1, ['{callsign}', PLACE, 'pour un atterrissage'], 'tower: Archer, indiquez votre altitude.', ['{cruise} pieds', '{callsign}']],
    ['what they want', arrival, 'arrival', 1, ['{callsign}', PLACE, '{cruise} pieds'], 'tower: Archer, quelles sont vos intentions ?', ['pour un atterrissage', '{callsign}']],
    ['the callsign', tower, 'downwind', 0, ['{station}', downwind], 'tower: Station appelant Kutaisi, répétez votre indicatif.', ['{callsign}']],
    ['the position, with another aircraft', somebody, 'downwind', 0, ['{station}', '{callsign}', 'pour un complet'], 'Ninja: Archer, Ninja, quelle est votre position ?', ['{callsign}', downwind]],
    ['what they do, with another aircraft', somebody, 'downwind', 0, ['{station}', '{callsign}', downwind], 'Ninja: Archer, Ninja, quelles sont vos intentions ?', ['{callsign}', 'pour un complet']],
    ['the callsign, with another aircraft', somebody, 'downwind', 0, ['{station}', downwind, 'pour un complet'], 'Ninja: Ninja, qui vient de parler ?', ['{callsign}']],
  ]
  it.each(cases)('is asked for: %s', (_, s, step, nth, said, asked, answer) => {
    const before = due(s, step, nth)
    const x = say(s, before, ...said)
    expect(onAir(x)).toBe(asked)
    expect(faults(x)).toEqual([expect.stringMatching(/^wrong \w+ quiet$/)])
    const y = say(s, heard(s, x), ...answer)
    // The exchange goes on, and it is one mistake.
    expect(y.lineIndex).toBeGreaterThan(before.lineIndex)
    expect(y.question).toBeUndefined()
    expect(y.faults).toHaveLength(1)
    expect(results(s, y).find((r) => r.line === before.lineIndex)!.outcome).toBe('faulty')
  })

  it('may be said again in full', () => {
    const before = due(tower, 'downwind')
    const x = heard(tower, say(tower, before, '{station}', '{callsign}'))
    expect(say(tower, x, '{station}', '{callsign}', downwind).lineIndex).toBe(before.lineIndex + 1)
  })

  it('is asked for after a sentence of the list too', () => {
    expect(onAir(choose(tower, due(tower, 'downwind'), '{station}, vent arrière main {side} piste {runway}.'))).toBe('tower: Station appelant Kutaisi, répétez votre indicatif.')
    expect(onAir(choose(tower, due(tower, 'final', 1), "J'atterris, {callsign}."))).toBe('tower: Archer, collationnez.')
  })

  it('keeps what the pilot had announced', () => {
    const x = heard(somebody, say(somebody, due(somebody, 'downwind'), '{station}', downwind, 'pour un toucher'))
    expect(say(somebody, x, '{callsign}').intent).toBe('touch')
  })

  it('is told at once when the pilot does not answer', () => {
    const x = heard(tower, say(tower, due(tower, 'downwind'), '{station}', '{callsign}'))
    expect(faults(quiet(tower, x, 11))).toEqual(['wrong position quiet'])
    const y = quiet(tower, x, 13)
    expect(faults(y)).toEqual(['wrong position'])
    expect(y.faults[0]!.unanswered).toBe(true)
    // The whole message still passes.
    expect(say(tower, y, '{station}', '{callsign}', downwind).lineIndex).toBe(x.lineIndex + 1)
  })

  it('is told at once when the answer is wrong, and nobody asks again', () => {
    const x = heard(tower, say(tower, due(tower, 'downwind'), '{station}', '{callsign}'))
    const y = say(tower, x, '{station}', '{callsign}')
    expect(onAir(y)).toBeUndefined()
    expect(faults(y)).toEqual(['wrong position quiet', 'wrong'])
    // The silence that follows is no other mistake of that message.
    expect(faults(quiet(tower, y, 14)).slice(0, 2)).toEqual(['wrong position quiet', 'wrong'])
  })
})

describe('nobody asks', () => {
  const screen = (s: Scenario, step: string, nth: number, ...said: string[]) => {
    const x = say(s, due(s, step, nth), ...said)
    expect(x.question).toBeUndefined()
    expect(faults(x)).toEqual(['wrong'])
  }
  it('when something is wrong', () => screen(tower, 'contact', 2, "Je roule point d'attente piste {otherRunway}", '{callsign}'))
  it('for the name of the airfield', () => screen(tower, 'downwind', 0, '{callsign}', downwind))
  it('for two things in a call', () => screen(tower, 'downwind', 0, '{station}'))
  it('when nobody else is there', () => screen(nobody, 'downwind', 0, '{station}', '{callsign}', 'pour un complet'))
})

describe('the short answer', () => {
  it('is only what was missing', () => {
    const x = say(arrival, due(arrival, 'arrival', 1), '{callsign}', PLACE, '{cruise} pieds')
    expect(shortAnswers(arrival, lineNow(arrival, x), x.question!).map((y: Message) => y.text)).toEqual(['Pour un atterrissage, Archer.'])
    expect(nextMessage(arrival, x)).toBe(x.lineIndex)
  })
  it('is in a list with wrong ones, and the whole message', () => {
    const x = say(arrival, due(arrival, 'arrival', 1), '{callsign}', PLACE, '{cruise} pieds')
    const line = lineNow(arrival, x)
    const list = answersToChoose(arrival, line, x.question!, rightMessages(arrival, line))!
    expect(list.length).toBeLessThanOrEqual(MOST_CHOICES)
    expect(new Set(list.map((y) => y.text)).size).toBe(list.length)
    expect(list.some((y) => y.problems)).toBe(true)
    for (const y of list) expect(speak(arrival, heard(arrival, x), x.lineIndex, y).onAir!.passed, y.text).toBe(!y.problems)
  })
})

describe('step by step', () => {
  /** Goes to the message of this step, everything right before it. */
  function to(s: Scenario, step: string, nth = 0): steps.Session {
    let x = steps.startSession(s)
    for (let i = 0; i < 5000; i++) {
      const id = s.exercise.steps[x.route[x.stepIndex]!]!.id
      if (x.phase === 'radio') {
        if (id === step && s.texts.steps[id]!.radio!.slice(0, x.lineIndex).filter((y) => y.who === 'pilot').length === nth) return x
        x = steps.messagePassed(s, x)
      } else if (x.phase === 'decision') x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
      else if (x.phase === 'heard') x = steps.keepQuiet(s, x)
      else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
      else x = steps.skipAhead(s, x)
    }
    throw new Error(`${step} never comes`)
  }
  const lacks = { text: tower.interpolate('{station}, vent arrière main {side} piste {runway}.'), problems: { whys: [], missing: [], order: false } }

  it('stops on the question, and goes on with the answer', () => {
    const x = to(tower, 'downwind')
    const y = steps.messageAsked(tower, x, lacks, 0)
    expect(y.log.slice(x.log.length).map((z) => z.text)).toEqual([lacks.text, 'Station appelant Kutaisi, répétez votre indicatif.'])
    expect([y.phase, y.lineIndex, y.flight.t]).toEqual(['radio', x.lineIndex, x.flight.t])
    expect(y.scores.at(-1)!.radioErrors).toBe(1)
    expect(steps.questionFor(tower, y, lacks)).toBeUndefined()
    const answer = answerTo(tower, steps.currentLine(tower, y)!, y.question!, y, { text: 'Archer.' })!
    const z = steps.messagePassed(tower, y, answer.intent, answer.text)
    expect(z.question).toBeUndefined()
    expect(z.lineIndex).toBeGreaterThan(x.lineIndex)
    expect(z.scores).toEqual(y.scores)
  })
  it('asks nothing when something is wrong', () => {
    const x = to(tower, 'downwind')
    expect(steps.questionFor(tower, x, { ...lacks, text: tower.interpolate('{station}, vent arrière main {side} piste {otherRunway}.') })).toBeUndefined()
  })
})

describe('what is shown', () => {
  const show = async (component: Component, props: Record<string, unknown>) => (await renderToString(createSSRApp(component, props))).replaceAll('&#39;', "'").replaceAll('\u00a0', ' ')
  it('says « Incomplet » in the results, what was asked, and the whole message', async () => {
    const x = say(tower, heard(tower, say(tower, due(tower, 'downwind'), '{station}', '{callsign}')), downwind, '{callsign}')
    const page = await show(FaultNote, { scenario: tower, fault: x.faults[0], answer: true })
    expect(page).toContain('Incomplet')
    expect(page).toContain('Il manque : position')
    expect(page).toContain('Archer, indiquez votre position.')
    expect(page).toContain(tower.interpolate('{callsign}, vent arrière main {side} piste {runway}'))
    expect(page).not.toContain("pas répondu")
  })
})

// Once out of the flight for a break, the pilot has another name.
it('has a sound for the name of a leader alone, for any callsign', () => {
  for (const [id, who] of [['tour-de-piste', 'tower'], ['auto-information', 'other']] as const) {
    const known = new Set(allSpokenLines(loadScenario(id, undefined, { ...alone, callsign: { name: 'Archer' } })).map(soundName))
    const sound = soundOf(loadScenario(id, undefined, alone), { who, text: 'Bengal leader, indiquez votre position.' })
    expect(known.has(soundName((sound as { parts: SpokenLine[] }).parts[0]!)), id).toBe(true)
  }
})

it('has a sound for each question, and for each short answer', () => {
  const names = (s: Scenario) => new Set(allSpokenLines(s).map(soundName))
  for (const s of [tower, arrival, somebody]) {
    const known = names(s)
    const said = [...everyQuestion(s, ['Ninja']), ...['Archer.', 'Pour un atterrissage, Archer.'].filter(() => s === arrival).map((text) => ({ who: 'pilot' as const, text }))]
    expect(said.length).toBeGreaterThan(3)
    for (const x of said) {
      const sound = soundOf(s, x)
      for (const part of 'parts' in sound ? sound.parts : [sound]) expect(known.has(soundName(part)), `${x.text}: ${part.text}`).toBe(true)
    }
  }
})

describe('a wrong message in a mock exam', () => {
  const ils = loadScenario('approche-ils', undefined, { start: 'arrival', weatherKnown: true, others: [], aircraft: 'f16c' })
  const wrongAt = (x: LiveSession) => sentences(ils, lineNow(ils, x)).find((y) => y.problems && y.text.includes('minutes'))!

  it('is said again, as often as it is wrong, and then the approach goes on', () => {
    let x = due(ils, 'arrival', 1)
    for (let i = 1; i <= 2; i++) {
      x = heard(ils, speak(ils, x, x.lineIndex, { ...wrongAt(x), exam: true }))
      expect(onAir(x)).toBe('tower: Archer, répétez.')
      expect(faults(x)).toEqual(Array(i).fill('wrong'))
      x = heard(ils, x)
    }
    const line = x.lineIndex
    x = heard(ils, speak(ils, x, line, { ...rightMessage(ils, lineNow(ils, x)), exam: true }))
    expect(x.log.findLast((y) => y.who === 'pilot')!.passed).toBe(true)
    expect(onAir(x)).toMatch(/^tower: Archer/)
    expect(onAir(x)).not.toContain('répétez')
  })
  it('gives its own message again after a wrong read-back, as often as it is wrong', () => {
    let x = due(ils, 'vector', 0)
    const said = x.log.findLast((y) => y.who === 'tower')!.text
    expect(said).toContain('interceptez ILS')
    for (let i = 1; i <= 2; i++) {
      const wrong = sentences(ils, lineNow(ils, x)).find((y) => y.text.includes('Autorisé approche'))!
      x = heard(ils, speak(ils, x, x.lineIndex, { ...wrong, exam: true }))
      expect(onAir(x)).toBe(`tower: Négatif, ${said}`)
      x = heard(ils, x)
    }
    x = heard(ils, speak(ils, x, x.lineIndex, { ...rightMessage(ils, lineNow(ils, x)), exam: true }))
    expect(x.log.findLast((y) => y.who === 'pilot')!.passed).toBe(true)
    expect(faults(x)).toEqual(['wrong', 'wrong'])
  })
  it('comes too early: the tower says where to call again, and the call is right later', () => {
    let x = due(ils, 'localizer', 1)
    x = heard(ils, speak(ils, x, x.lineIndex, { ...rightMessage(ils, lineNow(ils, x)), exam: true }))
    const call = rightMessage(ils, lineNow(ils, x))
    expect(call.text).toContain('longue finale')
    x = heard(ils, speak(ils, x, x.lineIndex, { ...call, exam: true }))
    expect(onAir(x)).toBe('tower: Archer, rappelez longue finale.')
    expect(faults(x)).toEqual(['early'])
    x = heard(ils, x)
    while (!x.flight.gearDown) x = tickLive(ils, x)
    x = heard(ils, speak(ils, x, x.lineIndex, { ...call, exam: true }))
    expect(onAir(x)).toContain('autorisé atterrissage')
    expect(faults(x)).toEqual(['early'])
  })
  it('comes too early and is wrong: the tower does not tell the next message', () => {
    let x = due(ils, 'localizer', 1)
    x = heard(ils, speak(ils, x, x.lineIndex, { ...rightMessage(ils, lineNow(ils, x)), exam: true }))
    x = heard(ils, speak(ils, x, x.lineIndex, { ...sentences(ils, lineNow(ils, x)).find((y) => y.problems)!, exam: true }))
    expect(onAir(x)).toBe('tower: Archer, répétez.')
  })
  it('reads back an order that was not given yet: the tower does not ask for the last call again', () => {
    expect(tooEarly(ils, 'long-final', 0, true)).toBe('Archer, rappelez longue finale.')
    const nth = ils.texts.steps['long-final']!.radio!.findLastIndex((y) => y.who === 'pilot')
    expect(nth).toBeGreaterThan(0)
    expect(tooEarly(ils, 'long-final', nth, true)).toBe('Archer, répétez.')
  })
  it('has no answer in the other modes: the mistake is explained at once', () => {
    let x = due(ils, 'arrival', 1)
    x = heard(ils, speak(ils, x, x.lineIndex, wrongAt(x)))
    expect(onAir(x)).toBeUndefined()
  })
})
