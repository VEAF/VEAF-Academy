import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, reactive, ref, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import HomeView from '../src/components/HomeView.vue'
import ScenarioEditor from '../src/components/ScenarioEditor.vue'
import { useChoices, type Aid } from '../src/components/useChoices'
import { useUnsaved } from '../src/components/useStored'
import { readLink } from '../src/library/link'
import { isSame, toExercises, type Exercise } from '../src/library/useLibrary'
import { newScenario } from '../src/scenario/format'
import { keepScenario, keptScenarios, markExported } from '../src/scenario/store'
import { ui } from '../src/ui'

const page = (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => renderToString(createSSRApp(view, props)).then((x) => x.replaceAll('&#39;', "'"))
const arrival = newScenario({ flight: 'arrival', airfield: 'kutaisi', controlled: true, wingmen: 1 }, { title: 'Arrivée à deux', about: '<b>Le break</b>' })
const ours: Exercise = { id: 4, author: 'Ninja', mine: false, version: 1, file: arrival }
const pilot = (aircraft = 'a10c') => reactive({ callsign: { name: 'Archer' }, aircraft, role: 'leader' as const })
function choose(list: Exercise[], aircraft?: string) {
  const library = shallowRef(list)
  const choices = useChoices(pilot(aircraft), useUnsaved, undefined, library)
  choices.plan.value = 'library'
  return { choices, library }
}

describe('the exercises of the instructors', () => {
  it('are read like files from anywhere', () => {
    const found = toExercises([
      { id: 4, author: 'Ninja', mine: false, version: 1, scenario: arrival },
      { id: 3, author: null, mine: true, scenario: { ...arrival, airfield: 'atlantis' } },
    ])
    expect(found[0]).toEqual(ours)
    expect(found[1]).toMatchObject({ id: 3, author: null, mine: true, refused: expect.stringContaining('atlantis') })
    for (const x of [undefined, {}, '<!doctype html>']) expect(() => toExercises(x)).toThrow('unavailable')
  })
  it('change nothing to the home page when there are none', async () => {
    const { choices } = choose([])
    expect(choices.plan.value).toBe('own')
    expect(await page(HomeView, { choices })).not.toContain(ui.plans.library)
  })
  it('show what the author wrote as words, never as a page', async () => {
    const { choices } = choose([ours])
    expect(choices.plan.value).toBe('library')
    expect(choices.canStart.value).toBe(false)
    choices.pickedId.value = 4
    expect(choices.canStart.value).toBe(true)
    const html = await page(HomeView, { choices })
    for (const x of [ui.plans.library, 'Arrivée à deux', 'Par Ninja', '&lt;b&gt;Le break&lt;/b&gt;', ui.aid.legend]) expect(html).toContain(x)
  })
  it.each<Aid>(['discover', 'training', 'confirmed', 'exam'])('are flown with the help that the pilot wants: %s', (aid) => {
    const { choices } = choose([ours])
    choices.pickedId.value = 4
    choices.aid.value = aid
    // A number left in the other way to fly does not count here.
    choices.number.value = 'x'
    const { file, scenario } = choices.draw()
    expect(file).toMatchObject(arrival)
    expect([scenario.airfield.id, scenario.wingmen]).toEqual(['kutaisi', 1])
    expect(choices.isToDraw.value).toBe(true)
  })
  it('that this pilot cannot fly stay in the list, with the reason', async () => {
    const wrong = newScenario({ flight: 'ils', airfield: 'krasnodar' }, { title: 'Impossible' })
    const { choices } = choose([{ ...ours, file: wrong }, { id: 5, author: null, mine: false, version: 1, refused: 'Trop vieux.' }])
    choices.pickedId.value = 4
    expect(choices.canStart.value).toBe(false)
    const html = await page(HomeView, { choices })
    for (const x of ['Impossible', 'ne va pas avec', 'Trop vieux.', ui.library.noAuthor]) expect(html).toContain(x)
    expect(html.match(/name="exercise"[^>]*disabled/g)).toHaveLength(2)
  })
  it('do not start another flight when the chosen one is withdrawn', () => {
    const { choices, library } = choose([ours, { ...ours, id: 5 }])
    choices.pickedId.value = 4
    library.value = [{ ...ours, id: 5 }]
    expect(choices.plan.value).toBe('library')
    expect(choices.canStart.value).toBe(false)
  })
  it('have a link', () => {
    expect(readLink('#exercice=12')).toBe(12)
    for (const x of ['', '#exercice=', '#exercice=0', '#exercice=1x', '#exercice=-1', '#exercice=12345678901', '#relecture']) expect(readLink(x), x).toBeUndefined()
  })
})

describe('publishing', () => {
  beforeEach(() => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is offered to an instructor only, and says where the scenario stands', async () => {
    const { choices } = choose([])
    const editor = (publishing?: object) => page(ScenarioEditor, { choices, modelValue: arrival, publishing })
    expect(await editor()).not.toContain(ui.library.publish)
    const now = { same: false, busy: false, trouble: '' }
    expect(await editor(now)).toContain(ui.library.notPublished)
    expect(await editor({ ...now, id: 4 })).toContain(ui.library.changedSince)
    expect(await editor({ ...now, id: 4, same: true })).toContain(ui.library.isPublished)
    expect(await editor({ ...now, trouble: 'Non.' })).toContain('Non.')
  })
  it('keeps the number of the exercise with the draft', () => {
    keepScenario({ id: 'a', scenario: arrival, published: 4 })
    markExported('a', arrival)
    expect(keptScenarios()[0]).toMatchObject({ id: 'a', exported: true, published: 4 })
  })
  it('compares what two scenarios say, not how they are written', () => {
    const { title, ...rest } = arrival
    expect(isSame(arrival, { ...rest, title })).toBe(true)
    expect(isSame(arrival, { ...arrival, title: 'Autre' })).toBe(false)
  })
  it('asks the service, then reads the list again', async () => {
    vi.resetModules()
    const calls: string[] = []
    let list: unknown[] = []
    vi.stubGlobal('fetch', async (path: string, { method }: RequestInit) => {
      calls.push(`${method} ${path}`)
      if (path === '/api/session') return Response.json({ discord: false, places: true, account: null })
      if (method === 'POST') {
        list = [{ id: 9, author: 'Archer', mine: true, scenario: arrival }]
        return Response.json({ id: 9 }, { status: 201 })
      }
      return path === '/api/exercises' ? Response.json(list) : new Response(null, { status: 204 })
    })
    const { startAccount } = await import('../src/account/useAccount')
    const { useLibrary } = await import('../src/library/useLibrary')
    const { exercises, state, load, publish } = useLibrary()
    await load()
    expect([state.value, calls]).toEqual(['waiting', []])
    await startAccount(ref(false))
    await load()
    expect(state.value).toBe('ready')
    expect(await publish(arrival)).toBe(9)
    expect(exercises.value).toMatchObject([{ id: 9, mine: true }])
    expect(await publish(arrival, 9)).toBe(9)
    expect(calls).toContain('PUT /api/exercises/9')
  })
})
