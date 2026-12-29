import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, reactive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import ParamEditor from '../src/components/ParamEditor.vue'
import ScenarioEditor from '../src/components/ScenarioEditor.vue'
import ScenariosView from '../src/components/ScenariosView.vue'
import { useChoices } from '../src/components/useChoices'
import { useUnsaved } from '../src/components/useStored'
import { airfields } from '../src/data'
import { describeDrawn, describeSpans } from '../src/scenario/describe'
import { checkScenario, drawScenario, everyKind, runwaysToAsk, weatherLeft } from '../src/scenario/draw'
import { names, newScenario, type ScenarioFile } from '../src/scenario/format'
import { forgetScenario, keepScenario, keptScenarios, markExported, MOST_KEPT } from '../src/scenario/store'
import { ui } from '../src/ui'

const KEY = 'veaf-academy.scenarios'
const me = { aircraft: 'a10c', callsign: 'Archer' }
const { editor: texts, names: labels } = ui.scenario
const page = (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => renderToString(createSSRApp(view, props)).then((x) => x.replaceAll('&#39;', "'"))
const choices = () => useChoices(reactive({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'leader' as const }), useUnsaved)
const editor = (file: ScenarioFile, trouble?: string) => page(ScenarioEditor, { choices: choices(), trouble, modelValue: file })

let saved: Map<string, string>
beforeEach(() => {
  saved = new Map()
  vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
})
afterEach(() => vi.unstubAllGlobals())

describe('the scenarios kept in the browser', () => {
  it('stay in their place when they change, the newest first', () => {
    const file = newScenario({ flight: 'ils' }, { title: 'ILS' })
    expect(keepScenario({ id: 'a', scenario: file, exported: true })).toBe(true)
    keepScenario({ id: 'b', scenario: newScenario({}) })
    keepScenario({ id: 'a', scenario: { ...file, title: 'ILS de nuit' } })
    // Changed since: its file does not say the same thing any more.
    expect(keptScenarios().map((x) => [x.id, x.file?.title, x.exported])).toEqual([['b', undefined, undefined], ['a', 'ILS de nuit', undefined]])
    forgetScenario('b')
    expect(keptScenarios().map((x) => x.id)).toEqual(['a'])
  })
  it('are read like a file from anywhere, and one that is refused is not lost', () => {
    saved.set(KEY, JSON.stringify([{ id: 'x', scenario: { format: 'veaf-academy-scenario', version: 1, airfield: 'atlantis' } }, 3, { id: 4 }, { id: 'y', scenario: newScenario({}) }]))
    expect(keptScenarios().map((x) => [x.id, x.file !== undefined, Boolean(x.refused)])).toEqual([['x', false, true], ['y', true, false]])
    keepScenario({ id: 'y', scenario: newScenario({ flight: 'ils' }) })
    expect(saved.get(KEY)).toContain('atlantis')
    for (const x of ['{', '3', 'null']) {
      saved.set(KEY, x)
      expect(keptScenarios()).toEqual([])
    }
  })
  it('say when the browser does not keep them', () => {
    for (let i = 0; i < MOST_KEPT; i++) expect(keepScenario({ id: String(i), scenario: newScenario({}) })).toBe(true)
    expect(keepScenario({ id: 'more', scenario: newScenario({}) })).toBe(false)
    expect(keepScenario({ id: '3', scenario: newScenario({}) })).toBe(true)
    // It is not lost while the page is open, and it is kept as soon as there is room.
    expect(keptScenarios()[0]).toMatchObject({ id: 'more', waits: true })
    forgetScenario('4')
    expect(keepScenario({ id: 'more', scenario: newScenario({}) })).toBe(true)
    expect(keptScenarios().some((x) => x.waits)).toBe(false)
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full') } })
    expect(keepScenario({ id: 'a', scenario: newScenario({}) })).toBe(false)
    expect(keptScenarios()).toMatchObject([{ id: 'a', waits: true }])
    expect(forgetScenario('a')).toBe(true)
    expect(keptScenarios()).toEqual([])
  })
  it('are only said to be exported when their file says the same thing', () => {
    const old = newScenario({ flight: 'ils' })
    keepScenario({ id: 'a', scenario: { ...old, title: 'Changé dans un autre onglet' } })
    markExported('a', old)
    expect(keptScenarios()[0]).toMatchObject({ file: { title: 'Changé dans un autre onglet' } })
    expect(keptScenarios()[0]!.exported).toBeUndefined()
    markExported('a', keptScenarios()[0]!.file!)
    expect(keptScenarios()[0]!.exported).toBe(true)
  })
})

describe('the page of the scenarios', () => {
  it('warns that they are only in this browser, and shows their words as words', async () => {
    keepScenario({ id: 'a', scenario: newScenario({}, { title: '<img src=x>', about: '<b>vent</b>' }) })
    keepScenario({ id: 'b', scenario: { format: 'veaf-academy-scenario', version: 1, airfield: 'atlantis' } })
    const html = await page(ScenariosView, { choices: choices() })
    for (const x of [texts.warning, '&lt;img src=x&gt;', '&lt;b&gt;vent&lt;/b&gt;', texts.notExported, texts.unreadable]) expect(html).toContain(x)
    expect(html).not.toContain('<img')
  })
  it('offers no new one when it is full', async () => {
    expect(await page(ScenariosView, { choices: choices() })).toContain(texts.blank)
    for (let i = 0; i < MOST_KEPT; i++) keepScenario({ id: String(i), scenario: newScenario({}) })
    expect(await page(ScenariosView, { choices: choices() })).not.toContain(texts.blank)
  })
})

describe('the editor', () => {
  it('has every choice of the format, and every airfield', async () => {
    const html = await editor(newScenario({}))
    for (const x of names) expect(html, x).toContain(`>${labels[x]}</label>`)
    for (const x of Object.values(airfields)) expect(html).toContain(`>${x.name}</option>`)
    expect(html.match(/<h4/g)).toHaveLength(5)
    expect(html).toContain(texts.possibleNow)
  })
  it('says why two choices do not go together, and shows no flight', async () => {
    const html = await editor(newScenario({ flight: 'ils', airfield: 'krasnodar' }))
    expect(html).toContain('ne va pas avec')
    expect(html).toContain(texts.exampleNone)
    expect(html).not.toContain('<h4')
  })
  it('shows one flight when its number is fixed', async () => {
    const html = await editor(newScenario({}, { number: 77 }))
    expect(html.match(/<h4/g)).toHaveLength(1)
    expect(html).toContain(texts.free)
  })
  it('says when the browser does not keep the scenario', async () => {
    expect(await editor(newScenario({}), texts.notKept)).toContain(texts.notKept)
  })
  it('says which choices change nothing', async () => {
    expect(await editor(newScenario({ flight: 'circuit', airfield: 'kobuleti' }))).toContain(texts.idle)
  })
  it('keeps in sight what a file says, even when the editor would not write it', async () => {
    expect(await page(ParamEditor, { name: 'windKt', modelValue: { among: [5, 9] } })).toContain('5 kt, 9 kt')
    expect(await page(ParamEditor, { name: 'controlled', modelValue: { among: [true] } })).toContain('type="checkbox"')
    expect(await page(ParamEditor, { name: 'runway', modelValue: '05 gauche' })).toMatch(/value="=05 gauche"[^>]*>05 gauche/)
    expect(await page(ParamEditor, { name: 'temperatureC', modelValue: { between: [-5, 10] } })).toContain('value="-5"')
  })
})

describe('the weather that an author may ask for', () => {
  it('can always be drawn, and follows the runways that an airfield draws', () => {
    for (const kind of everyKind.filter((x, i, all) => all.findIndex((y) => y.exercise === x.exercise && y.flight === x.flight) === i)) {
      const { flight, airfield, controlled, wingmen, role } = kind
      const file = newScenario({ flight, airfield, controlled, wingmen, role })
      for (const name of ['windFromDeg', 'windKt', 'temperatureC', 'qnhHpa'] as const) {
        const values = weatherLeft(file, name, me)
        for (const x of new Set([values[0], values.at(-1)])) if (x !== undefined) expect(() => checkScenario({ ...file, [name]: x }, me), `${kind.exercise} ${name} ${x}`).not.toThrow()
      }
    }
    // Both ways, with two runways side by side too.
    const winds = weatherLeft(newScenario({ airfield: 'krasnodar' }), 'windFromDeg', me)
    for (const is of [(x: number) => x < 140, (x: number) => x > 180]) expect(winds.some(is)).toBe(true)
  })
  it('gives only runways that a wind gives', () => {
    expect(runwaysToAsk.length).toBeGreaterThan(1)
    for (const runway of runwaysToAsk) expect(drawScenario(newScenario({ runway }), 12, me, { steps: false }).scenario.runway).toBe(runway)
  })
  it('leaves nothing when the other choices do not go together', () => {
    expect(weatherLeft(newScenario({ flight: 'ils', airfield: 'krasnodar' }), 'windKt', me)).toEqual([])
  })
  it('is told by spans', () => {
    expect(describeSpans('windKt', [5, 6, 7, 10])).toBe('de 5 kt à 7 kt, 10 kt')
    expect(describeSpans('windFromDeg', [30, 40, 50, 210])).toBe('de 030° à 050°, 210°, de 10 en 10')
  })
})

describe('a drawn flight, for its author', () => {
  it('always tells who is there, when the scenario wants somebody', () => {
    for (const kind of everyKind.filter((x) => x.others && x.aircraft === 'a10c')) {
      const { flight, airfield, controlled, wingmen, role } = kind
      const { lines } = describeDrawn(drawScenario(newScenario({ flight, airfield, controlled, wingmen, role, others: 'some' }), 5, me, { steps: false }))
      expect(lines.join(), JSON.stringify(kind)).not.toContain(texts.drawn.nobody)
      expect(lines.join()).not.toMatch(/undefined|\{/)
    }
    expect(describeDrawn(drawScenario(newScenario({ flight: 'circuit', others: 'none' }), 5, me, { steps: false })).lines.join()).toContain(texts.drawn.nobody)
  })
})
