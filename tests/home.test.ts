import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick, reactive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import AircraftChoice from '../src/components/AircraftChoice.vue'
import BriefingView from '../src/components/BriefingView.vue'
import HomeView from '../src/components/HomeView.vue'
import SituationChoice from '../src/components/SituationChoice.vue'
import { useChoices, type Choices } from '../src/components/useChoices'
import { useStored, useUnsaved } from '../src/components/useStored'
import { exercises } from '../src/data'
import { exerciseFor, wingmenOf, type Role } from '../src/exercise/scenario'
import { aircraft } from '../src/data'
import { drawScenario } from '../src/scenario/draw'
import { newScenario, readScenarioText, writeScenario } from '../src/scenario/format'
import { readSettings, savedSlips, writeSettings } from '../src/settings/settings'
import { format, ui } from '../src/ui'

const pilotOf = (role: Role = 'leader') => reactive({ callsign: { name: 'Archer' }, aircraft: 'a10c', role })
const page = (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => renderToString(createSSRApp(view, props)).then((x) => x.replaceAll('&#39;', "'"))
const { flight: words, scenario: texts } = ui
type Wanted = Partial<Record<'aid' | 'flight' | 'airfield' | 'control' | 'wingmen' | 'role' | 'traffic' | 'slips' | 'plan', string>>
/** The home page with these choices. */
function choose(wanted: Wanted, role?: Role): Choices {
  const choices = useChoices(pilotOf(role), useUnsaved)
  choices.plan.value = 'own'
  for (const [name, x] of Object.entries(wanted)) (choices[name as keyof Wanted] as { value: string }).value = x
  return choices
}
const situation = (wanted: Wanted, role?: Role) => page(SituationChoice, { choices: choose(wanted, role) })

describe('the choices of the flight', () => {
  it('only offer what exists with the ones before', async () => {
    const options = (html: string, label: string) => [...(html.split(`>${label}</span>`)[1]!.split('</label>')[0]!).matchAll(/<option[^>]*>([^<]*)</g)].map((x) => x[1])
    const { airfield, controlled, flight } = texts.names
    const circuit = await situation({ flight: 'circuit' })
    expect(options(circuit, flight)).toEqual(['Départ', 'Tour de piste', 'Arrivée', 'Approche ILS', 'Approche TACAN', texts.random])
    expect(options(circuit, airfield)).toEqual(['Kobuleti', 'Kutaisi', 'Batumi', 'Krasnodar-Pashkovsky', texts.random])
    expect(options(circuit, controlled)).toEqual([texts.control.no, texts.control.yes, texts.random])
    for (const name of ['krasnodar', 'kutaisi', 'batumi']) expect(options(await situation({ flight: 'circuit', airfield: name }), controlled)).toEqual([texts.control.no, texts.control.yes, texts.random])
    expect(options(await situation({ flight: 'arrival', airfield: 'batumi' }), controlled)).toEqual([texts.control.no, texts.control.yes, texts.random])
    expect(options(circuit, words.wingmen)).toEqual([words.wing[0]])
    const arrival = await situation({ flight: 'arrival', airfield: 'kobuleti', control: 'yes', wingmen: '1' })
    expect(options(arrival, airfield)).toEqual(['Kobuleti', 'Kutaisi', 'Batumi', 'Krasnodar-Pashkovsky', texts.random])
    expect(options(arrival, controlled)).toEqual([texts.control.no, texts.control.yes, texts.random])
    // The wingman has no exercise with this controller: the page says so.
    expect(options(arrival, words.role)).toEqual([words.roles.leader])
    expect(arrival).toContain(words.noRole)
    expect(options(await situation({ flight: 'ils' }), airfield)).toEqual(['Kutaisi', 'Batumi', 'Kobuleti', texts.random])
    expect(options(await situation({ flight: 'tacan' }), airfield)).toEqual(['Kutaisi', 'Batumi', 'Kobuleti', texts.random])
  })
  it('offer the mistakes of the others only where they change something, with the reason elsewhere', async () => {
    for (const [wanted, expected] of [
      [{ aid: 'training' }, words.slipsHint],
      [{ aid: 'training', traffic: 'none' }, words.why.slipsNobody],
      [{ aid: 'training', airfield: 'kutaisi', control: 'yes' }, words.slipsByTower],
      [{ aid: 'discover' }, words.stopsHint],
      [{ aid: 'discover', airfield: 'kutaisi', control: 'yes' }, words.stopsTower],
      [{ aid: 'discover', flight: 'arrival', airfield: 'batumi', control: 'yes' }, words.stopsTower],
      [{ aid: 'discover', flight: 'departure', wingmen: '1', role: 'wingman' }, words.why.slipsLeader],
    ] as [Wanted, string][]) expect(await situation(wanted), JSON.stringify(wanted)).toContain(expected)
  })
  it('say what the other aircraft change with a controller', async () => {
    for (const traffic of ['any', 'some', 'none'] as const) {
      for (const wingmen of ['0', '1', '3']) expect(await situation({ flight: 'arrival', airfield: 'kutaisi', control: 'yes', traffic, wingmen })).toContain(words.byTower[wingmen === '0' ? 'alone' : 'flight'][traffic])
      expect(await situation({ airfield: 'kutaisi', control: 'yes', traffic })).toContain(words.behindTower[traffic])
    }
    expect(await situation({ flight: 'arrival', airfield: 'kutaisi', control: 'yes' })).toContain(words.why.points.arrival)
  })
  it('ask for the place of the pilot in a flight only', async () => {
    expect(await situation({ flight: 'departure' })).not.toContain(words.role)
    for (const wingmen of ['1', '3'] as const) {
      expect(await situation({ flight: 'departure', wingmen })).not.toContain(words.wingmanHint[wingmen])
      expect(await situation({ flight: 'departure', wingmen, role: 'wingman' })).toContain(words.wingmanHint[wingmen])
    }
  })
  it('come back when they exist again', () => {
    const choices = choose({ flight: 'arrival', airfield: 'krasnodar', wingmen: '3' })
    choices.flight.value = 'ils'
    expect(choices.own.value).toMatchObject({ flight: 'ils', airfield: 'kutaisi', wingmen: 0 })
    choices.flight.value = 'arrival'
    expect(choices.own.value).toMatchObject({ airfield: 'krasnodar', wingmen: 3 })
  })
  // One test for each kind of flight: to draw the others takes a while.
  it.each(['circuit', 'departure', 'arrival', 'ils', 'tacan', 'any'].map((flight, i) => [flight, i * 180] as const))('always make a scenario that can be drawn, and read again from its file: %s', (flight, before) => {
    let n = before
    for (const airfield of ['kobuleti', 'kutaisi', 'batumi', 'krasnodar', 'any']) for (const control of ['no', 'yes', 'any']) for (const wingmen of ['0', '1', '3', 'any']) for (const role of ['leader', 'wingman', 'any']) {
      const choices = choose({ flight, airfield, control, wingmen, role, traffic: ['any', 'some', 'none'][++n % 3]!, slips: ['on', 'off', 'any'][n % 2]! })
      const { file, number, scenario } = choices.draw()
      expect(file).toEqual(choices.own.value)
      expect(readScenarioText(writeScenario(file))).toEqual(file)
      expect(drawScenario(file, number, { aircraft: 'f14', callsign: 'Nitro' }, { steps: true, alone: true }).scenario.exercise.id).toBe(scenario.exercise.id)
    }
  })
})

describe('the level of help', () => {
  it('changes nothing to the situation', () => {
    const choices = choose({ flight: 'any', airfield: 'any', control: 'any', wingmen: 'any' })
    const before = choices.file.value
    const seen = (['discover', 'training', 'confirmed', 'exam'] as const).map((x) => {
      choices.aid.value = x
      expect(choices.aid.value).toBe(x)
      expect(choices.file.value).toEqual(before)
      return [choices.mode.value, choices.goal.value, choices.level.value]
    })
    expect(seen).toEqual([['steps', 'practice', 'choose'], ['live', 'practice', 'choose'], ['live', 'practice', 'compose'], ['live', 'exam', 'compose']])
  })
  it('stays while the pilot looks at the lessons', () => {
    const choices = choose({ aid: 'exam' })
    choices.plan.value = 'lesson'
    expect([choices.mode.value, choices.aid.value]).toEqual(['lesson', 'exam'])
    choices.plan.value = 'free'
    expect(choices.mode.value).toBe('live')
  })
})

describe('the choices of before', () => {
  let saved: Map<string, string>
  beforeEach(() => {
    saved = new Map()
    vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
  })
  /** As the home page of 8e8b6fb5 did. */
  function exerciseThen(start: 'parking' | 'arrival', savedField: string, manned: string, wingmen: string, role: Role) {
    // Then, nobody left Kobuleti with a controller.
    const wanted = savedField === 'free' && manned === 'on' && start === 'arrival' ? 'manned' : savedField
    const find = (x: string, as?: Role) => (x === 'ils' ? (start === 'arrival' ? 'approche-ils' : undefined) : exerciseFor(start, x === 'controlled' || x === 'batumi', x === 'manned', as, x === 'batumi' ? x : undefined))
    const on = (x: string) => {
      const leads = find(x)
      return (role === 'wingman' && leads && wingmen !== '0' && wingmenOf(exercises[leads]!, aircraft.a10c!).length && find(x, 'wingman')) || leads
    }
    return on(on(wanted) ? wanted : 'free')
  }
  it('give the same exercise, whatever was saved', () => {
    for (const start of ['parking', 'arrival'] as const) for (const field of ['free', 'controlled', 'batumi', 'ils']) for (const manned of ['off', 'on']) for (const wingmen of ['0', '1', '3']) for (const role of ['leader', 'wingman'] as const) for (const mode of ['steps', 'live']) {
      saved.clear()
      // The default choices were never saved.
      for (const [name, x, usual] of [['start', start, 'parking'], ['field', field, 'free'], ['manned', manned, 'off'], ['wingmen', wingmen, '0'], ['mode', mode, 'lesson']]) if (x !== usual) saved.set(`veaf-academy.${name}`, x!)
      const choices = useChoices(pilotOf(role))
      const { scenario } = choices.draw()
      const about = [start, field, manned, wingmen, role].join()
      const then = exerciseThen(start, field, manned, wingmen, role)
      expect([scenario.exercise.id, scenario.start, choices.mode.value, choices.plan.value], about).toEqual([then, start, mode, 'own'])
      // The approach by the ILS has always been flown alone.
      expect(scenario.wingmen, about).toBe(then === 'approche-ils' ? 0 : Number(wingmen))
    }
  })
  it('give the default flight to who has saved nothing', () => {
    const choices = useChoices(pilotOf())
    expect(choices.own.value).toMatchObject({ flight: 'circuit', airfield: 'kobuleti', controlled: false, wingmen: 0, role: 'leader' })
    expect([choices.plan.value, choices.aid.value, [...saved]]).toEqual(['lesson', 'discover', [['veaf-academy.controller', 'no']]])
  })
  it('keep the tower of the airfields that had no flight without one', () => {
    for (const airfield of ['kutaisi', 'krasnodar']) for (const control of [undefined, 'no', 'yes']) {
      saved.clear()
      saved.set('veaf-academy.airfield', airfield)
      if (control) saved.set('veaf-academy.control', control)
      const choices = useChoices(pilotOf())
      expect(choices.own.value).toMatchObject({ airfield, controlled: true })
      // From now on, it is a choice like another one.
      choices.control.value = 'no'
      saved.set('veaf-academy.controller', 'no')
      expect(useChoices(pilotOf()).own.value).toMatchObject({ airfield, controlled: false })
    }
    saved.clear()
    saved.set('veaf-academy.control', 'any')
    expect(useChoices(pilotOf()).control.value).toBe('any')
  })
})

describe('a flight again', () => {
  it('is the same with the same number, and a new one without', () => {
    const choices = choose({ flight: 'any', airfield: 'any', control: 'any' })
    expect(new Set(Array.from({ length: 20 }, () => choices.draw().number)).size).toBeGreaterThan(15)
    choices.number.value = '4321'
    const { file, number } = choices.draw()
    expect(number).toBe(4321)
    choices.number.value = ''
    choices.flight.value = 'ils'
    expect(choices.draw({ file, number })).toMatchObject({ file, number })
    for (const [x, wrong] of [['0', true], ['abc', true], ['1.5', true], [' ', false], ['12', false]] as const) {
      choices.number.value = x
      expect(choices.numberIsWrong.value, x).toBe(wrong)
    }
  })
  it('takes a scenario from a file, with its number, until the pilot closes it', async () => {
    const choices = choose({ flight: 'circuit' })
    choices.loaded.value = newScenario({ flight: 'ils' }, { title: 'ILS du soir <b>', number: 7 })
    expect(choices.draw()).toMatchObject({ number: 7, kind: { flight: 'ils' } })
    const home = await page(HomeView, { choices })
    expect(home).toContain('ILS du soir &lt;b&gt;')
    expect(home).toContain(format(texts.fixedNumber, { number: 7 }))
    choices.loaded.value = undefined
    expect(choices.draw().kind.flight).toBe('circuit')
  })
  it('leaves the home page to the choices, once flown', async () => {
    const choices = choose({ flight: 'circuit' })
    choices.scenario.value = drawScenario(newScenario({ airfield: 'batumi' }), 5, { aircraft: 'a10c', callsign: 'Archer' }, { steps: true }).scenario
    expect(await page(HomeView, { choices })).toContain('à Kobuleti')
  })
  it('is told before it begins, when the pilot does not know it: never the weather nor the others', async () => {
    const choices = choose({ flight: 'departure', wingmen: '1' })
    expect(choices.isToDraw.value).toBe(false)
    choices.airfield.value = 'any'
    // Without a controller, a last wingman has only one airfield: the page says it.
    expect(choices.isToDraw.value).toBe(true)
    choices.role.value = 'wingman'
    expect(choices.isToDraw.value).toBe(false)
    expect(await page(SituationChoice, { choices })).toContain(format(texts.always, { value: 'Kobuleti' }))
    choices.control.value = 'any'
    expect(choices.isToDraw.value).toBe(true)
    expect(await page(SituationChoice, { choices })).not.toContain(format(texts.always, { value: 'Kobuleti' }))
    choices.plan.value = 'free'
    const drawn = choices.draw()
    const html = await page(BriefingView, { drawn })
    for (const x of [format(texts.numberIs, { number: drawn.number }), drawn.scenario.airfield.name, 'A-10C', 'Archer']) expect(html).toContain(x)
    for (const x of [texts.names.others, texts.names.runway, texts.names.windKt]) expect(html).not.toContain(x)
  })
})

afterEach(() => vi.unstubAllGlobals())

it('takes the old setting of the pilot, and loses nothing else', async () => {
  const old = JSON.stringify({ version: 1, callsign: { name: 'Nickel' }, slips: false, voices: false })
  expect([savedSlips(old), savedSlips('{"slips":true}'), savedSlips('{}'), savedSlips('{'), savedSlips(null)]).toEqual(['off', 'on', undefined, undefined, undefined])
  expect(readSettings(old)).toMatchObject({ callsign: { name: 'Nickel' }, voices: false })
  expect(writeSettings(readSettings(old))).not.toContain('slips')

  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
  expect(useStored('slips', ['on', 'off']).value).toBe('on')
  expect(saved.size).toBe(0)
  const slips = useStored('slips', ['on', 'off'], () => savedSlips(old))
  expect(slips.value).toBe('off')
  // Kept at once: the settings forget it the next time they are saved.
  expect(useStored('slips', ['on', 'off']).value).toBe('off')
  slips.value = 'on'
  await nextTick()
  expect(useStored('slips', ['on', 'off'], () => savedSlips(old)).value).toBe('on')
})

it('offers the same aircraft for every exercise, the A-10C first', async () => {
  for (const exercise of Object.values(exercises)) {
    const page = await renderToString(createSSRApp(AircraftChoice, { exercise, pilot: readSettings(null) }))
    expect([...page.matchAll(/<option value[^>]*>([^<]*)</g)].map((x) => x[1])).toEqual(['A-10C', 'F-16C', 'F/A-18C', 'F-14', 'F-15E', 'M-2000C'])
    expect(page).toMatch(/<option value="a10c" selected/)
  }
})
