import { describe, expect, it } from 'vitest'
import { createSSRApp, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import AfterFlight from '../src/components/AfterFlight.vue'
import LiveReport from '../src/components/LiveReport.vue'
import RadioPanel from '../src/components/RadioPanel.vue'
import { announcedText, turningTitle } from '../src/components/titles'
import WeatherMessage from '../src/components/WeatherMessage.vue'
import type { PilotLine } from '../src/data/schema'
import { lineNow, readyToTalk, results, sentences, shownSentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { choicesOf } from '../src/exercise/route'
import { everyFlight, exerciseIds, loadScenario, runwayDirections, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { ui } from '../src/ui'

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
      const page = await show(RadioPanel, { scenario: s, line, flight: startState(s), detours: [], seed: 1, mode: 'choose', player })
      expect(page).not.toMatch(HOLE)
    }
  })
  it('in the steps', () => {
    for (const s of flights) for (const [id, x] of Object.entries(s.texts.steps)) {
      // {other} and {where} are for the aircraft of the moment.
      const said = [x.title, x.turning ?? '', x.situation, x.question, x.silence ?? '', x.noClearance ?? '', ...Object.values(x.options).flatMap((o) => [o.text, o.explain])]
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

it('a leg has its name once the aircraft is on it', () => {
  const s = flight()
  const step = s.exercise.steps.findIndex((x) => x.id === 'base')
  const on = (deg: number) => turningTitle(s, step, { ...startState(s), onGround: false, headingDeg: (s.world.runway.deg + deg * s.circuitSign + 720) % 360, speedKt: 160 })
  expect([on(180), on(230), on(270)]).toEqual(['Virage en base', 'Virage en base', undefined])
})
