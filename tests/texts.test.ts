import { describe, expect, it } from 'vitest'
import { createSSRApp, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import AfterFlight from '../src/components/AfterFlight.vue'
import LiveReport from '../src/components/LiveReport.vue'
import RadioPanel from '../src/components/RadioPanel.vue'
import { announcedText, liveTitle } from '../src/components/titles'
import WeatherMessage from '../src/components/WeatherMessage.vue'
import { exerciseTexts, lessons } from '../src/data'
import type { PilotLine } from '../src/data/schema'
import { offeredAt } from '../src/exercise/direction'
import { alsoRight, labels, lineNow, lineOver, readyToTalk, results, rightMessage, rightMessages, script, sentences, shownSentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { choicesOf } from '../src/exercise/route'
import { everyFlight, exerciseIds, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { format, ui } from '../src/ui'

const HOLE = /\{\w+\}/
const show = async (component: Component, props: Record<string, unknown>) => (await renderToString(createSSRApp(component, props))).replaceAll('&#39;', "'")
const pilotLines = (s: Scenario) => Object.values(s.texts.steps).flatMap((x) => x.radio ?? []).filter((x): x is PilotLine => x.who === 'pilot')
const player = { play: () => undefined, autoPlay: () => undefined, stop: () => undefined }
/** One flight in seven is enough to see every step of every exercise. */
const flights = exerciseIds.flatMap((id) => everyFlight(id).filter((_, i) => i % 7 === 0))

describe('no name between braces is left in what the pilot reads', () => {
  it('in the messages, and the buttons of what they announced', async () => {
    for (const s of flights) for (const line of pilotLines(s)) {
      for (const { intent } of choicesOf(line)) expect(announcedText(s, line, intent), s.exercise.id).not.toMatch(HOLE)
      if (line.direction) continue
      const page = await show(RadioPanel, { scenario: s, line, flight: startState(s), detours: [], log: [], seed: 1, mode: 'choose', player })
      expect(page).not.toMatch(HOLE)
    }
  })
  it('in the steps', () => {
    for (const s of flights) for (const [id, x] of Object.entries(s.texts.steps)) {
      // {other} and {where} are for the aircraft of the moment.
      const said = [x.title, x.next ?? '', x.situation, x.question, x.silence ?? '', x.noClearance ?? '', ...Object.values(x.options).flatMap((o) => [o.text, o.explain])]
      expect(said.map(s.interpolate).join(' '), id).not.toMatch(HOLE)
    }
  })
  it('in the weather, in full or on one line', async () => {
    for (const s of flights) {
      const page = await show(WeatherMessage, { scenario: s, onGround: true, told: true, brief: true })
      expect(page).not.toMatch(HOLE)
      if (!s.weatherKnown && s.conditions) expect(page).not.toMatch(new RegExp(`QNH|\\b${s.runway}\\b`))
    }
  })
})

describe('the altitude of the circuit', () => {
  /** Every text of the data, but the words of a radio message. */
  const shown = (x: unknown, inRadio = false): string[] => {
    if (typeof x === 'string') return [x]
    if (!x || typeof x !== 'object') return []
    return Object.entries(x).flatMap(([key, y]) => (inRadio && key === 'text' ? [] : shown(y, inRadio || key === 'radio')))
  }
  it('is never given above the sea alone: the pilot remembers the height above the ground', () => {
    const all = shown([lessons, exerciseTexts])
    expect(all.filter((x) => x.includes('{patternFull}')).length).toBeGreaterThan(20)
    expect(all.filter((x) => x.includes('{pattern}'))).toEqual([])
  })
  it('comes from the airfield', () => {
    const at = (id: string) => loadScenario(id).interpolate('{patternFull}, {patternAgl}').replace(/\s/g, ' ')
    expect(at('auto-information')).toBe('1 000 ft AGL (1 000 ft MSL ici), 1 000 ft AGL')
    expect(at('tour-de-piste')).toBe('1 000 ft AGL (1 150 ft MSL ici), 1 000 ft AGL')
  })
})

/** The manual keeps the word for the controller for a take-off and a landing only: the pilot reads back an approach with it. */
it('« autorisé » is a word of the controller: the pilot only says it to read back an approach', () => {
  for (const s of flights) for (const raw of pilotLines(s)) {
    const line = offeredAt(s, raw, startState(s))
    const right = [...rightMessages(s, line), ...alsoRight(s, line)].map((x) => x.text)
    const wrong = [...line.traps, ...line.wrong].map((x) => s.interpolate(x.text))
    for (const text of [...right, ...labels(s, line).filter((x) => !wrong.includes(x))]) expect(text.replace(/autorisé approche (ILS|TACAN)/i, '')).not.toMatch(/autoris/i)
  }
})

function flight(other: Partial<Flight> = {}, id = 'auto-information'): Scenario {
  const { deg } = runwayDirections(loadScenario(id).airfield).find((x) => x.name === '07')!
  return loadScenario(id, { wind: { fromDeg: Math.round(deg), kt: 10 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], ...other })
}

describe('the report', () => {
  /** Two wrong messages for the first one that is due, then nothing. */
  function badly(s: Scenario): LiveSession {
    let x = startLive(s)
    while (!readyToTalk(s, x)) x = tickLive(s, x)
    const wrong = sentences(s, lineNow(s, x)).find((m) => m.problems)!
    for (let i = 0; i < 2; i++) x = { ...speak(s, x, x.lineIndex, wrong), onAir: undefined }
    return { ...x, phase: 'finished' }
  }
  it('has one card for an expected message, with every attempt and the right words once', async () => {
    const s = flight()
    const x = badly(s)
    expect(results(s, x)[0]!.faults).toHaveLength(2)
    const page = await show(LiveReport, { scenario: s, session: x, canRetry: false })
    const parts = page.split('border-l-4 border-bad bg-bad-pale')[1]!.split('</li>')[0]!
    expect(parts.split(ui.faults.wrong)).toHaveLength(3)
    expect(parts.split('Il fallait dire')).toHaveLength(2)
    expect(page).not.toMatch(HOLE)
  })
  it('speaks of the flight only to a leader', async () => {
    const at = (s: Scenario) => {
      const step = s.exercise.steps.findIndex((x) => x.id === 'parked')
      const x = startLive(s)
      return { ...x, faults: [{ kind: 'late', id: { step, lap: 1, nth: 0 }, line: 0, backToT: 0, flight: x.flight }] } as unknown as LiveSession
    }
    const said = async (s: Scenario) => show(LiveReport, { scenario: s, session: at(s), canRetry: false })
    expect(await said(flight())).not.toContain('En patrouille')
    expect(await said(flight({ start: 'arrival', from: 'south', wingmen: 1 }))).toContain('En patrouille')
  })
  it('of an exam is not the one of an exercise', async () => {
    expect(await show(AfterFlight, { canComeBack: false, hasLesson: false, exam: true })).toContain(ui.examAgain)
    expect(await show(AfterFlight, { canComeBack: false, hasLesson: false })).toContain(ui.again)
  })
})

it('of two right sentences that are nearly the same, only one is shown, and both pass', () => {
  const s = flight({}, 'tour-de-piste')
  const line = pilotLines(s).find((x) => x.also?.some((y) => y.startsWith('Je roule au point')))!
  const taxi = (all: { text: string; problems?: unknown }[]) => all.filter((x) => !x.problems).map((x) => x.text)
  expect(taxi(sentences(s, line))).toHaveLength(2)
  expect(taxi(shownSentences(s, line))).toEqual(taxi(sentences(s, line)).slice(0, 1))
  expect(shownSentences(s, line).filter((x) => x.problems)).toEqual(sentences(s, line).filter((x) => x.problems))
})

describe('the title of a leg', () => {
  const LEGS = ['Vent arrière', 'Base', 'Finale']
  /** A whole flight, with every message said or without the one of this step: its titles, and those around the opening of each call. */
  function titles(s: Scenario, forgotten?: string) {
    const seen: string[] = []
    const opened: { before: string; after: string }[] = []
    let x = startLive(s)
    while (x.phase === 'flying' && x.flight.t < 3000) {
      const last = x
      const step = s.exercise.steps[x.route[x.stepIndex]!]!.id
      if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
      else if (readyToTalk(s, x) && step !== forgotten) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x)))
      else x = tickLive(s, x)
      const title = liveTitle(s, x)
      if (seen.at(-1) !== title) seen.push(title)
      if (last.openSinceT === undefined && x.openSinceT !== undefined && last.stepIndex === x.stepIndex) opened.push({ before: liveTitle(s, last), after: title })
    }
    return { seen, opened }
  }
  it.each(['auto-information', 'tour-de-piste'])('does not change when its call becomes possible, only once it is made: %s', (id) => {
    const { seen, opened } = titles(flight({}, id))
    for (const { before, after } of opened) expect(after).toBe(before)
    for (const leg of LEGS) {
      const next = format(ui.nextMessage, { leg: leg.toLowerCase() })
      expect(opened.map((x) => x.before)).toContain(next)
      expect(seen[seen.indexOf(next) + 1]).toBe(leg)
    }
  })
  it('says nothing of a message that the pilot forgets, until it is too late for it', () => {
    const s = flight()
    const { seen, opened } = titles(s, 'base')
    for (const { before, after } of opened) expect(after).toBe(before)
    // Here the next leg comes first.
    expect(seen[seen.indexOf('Prochain message : base') + 1]).toBe('Prochain message : finale')
    // The message is over, said or not: only its place in the script counts.
    const route = wholeRouteOf(s, startLive(s))
    const stepIndex = route.findIndex((x) => s.exercise.steps[x]!.id === 'base')
    const line = script(s, route).findIndex((x) => x.stepIndex === stepIndex)
    expect([line, line + 1].map((lineIndex) => liveTitle(s, { route, stepIndex, lineIndex }))).toEqual(['Prochain message : base', 'Base'])
  })
})
