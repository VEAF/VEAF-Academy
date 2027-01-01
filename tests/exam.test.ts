import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, reactive, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import ExamVerdict from '../src/components/ExamVerdict.vue'
import HomeView from '../src/components/HomeView.vue'
import { useChoices } from '../src/components/useChoices'
import { useUnsaved } from '../src/components/useStored'
import { isPassed, readExam, readResults } from '../src/exam/format'
import { countsOf, markOf } from '../src/report'
import { flyLiveOn, results, startLive } from '../src/exercise/live'
import { loadScenario } from '../src/exercise/scenario'
import { toExercises, type Exercise } from '../src/library/useLibrary'
import { newScenario } from '../src/scenario/format'
import { format, ui } from '../src/ui'

const page = (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => renderToString(createSSRApp(view, props)).then((x) => x.replaceAll('&#39;', "'"))
const exam = { level: 'compose', percent: 75 } as const
const mark = (right: number, total: number, stopped = false) => ({ right, total, stopped })

describe('an exam', () => {
  it('is passed by the same rule as in the service', () => {
    // The same cases as in `server/tests/test_exams.py`.
    expect([mark(3, 4), mark(74, 100), mark(2, 3), mark(4, 4, true), mark(0, 0)].map((x) => isPassed(x, exam))).toEqual([true, false, false, false, false])
  })
  it('has the mark of its report', () => {
    const s = loadScenario('tour-de-piste')
    const silent = flyLiveOn(s, startLive(s))
    const { right, total } = countsOf(results(s, silent))
    expect(markOf(s, silent)).toEqual({ right, total, stopped: false })
    expect(markOf(s, { ...silent, phase: 'stopped' }).stopped).toBe(true)
  })
  it('is read with its exercise, when this version of the app knows it', () => {
    const scenario = newScenario({ flight: 'circuit' })
    const read = (x: unknown) => toExercises([{ id: 4, author: null, mine: false, version: 2, scenario, exam: x }])[0]!.exam
    expect(read(exam)).toEqual(exam)
    for (const x of [null, undefined, {}, { ...exam, level: 'sing' }, { ...exam, percent: 0 }, { ...exam, percent: '75' }]) expect(read(x)).toBeUndefined()
    expect(readExam({ ...exam, percent: 100 })?.percent).toBe(100)
    expect(() => readResults({ results: [] })).toThrow('unavailable')
  })
  it('says what it asks for, and that it needs an account', async () => {
    const ours: Exercise = { id: 4, author: 'Ninja', mine: false, version: 1, exam, file: newScenario({ flight: 'circuit' }, { title: 'Un tour' }) }
    const choices = useChoices(reactive({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'leader' as const }), useUnsaved, undefined, shallowRef([ours]))
    choices.plan.value = 'library'
    choices.pickedId.value = 4
    const html = await page(HomeView, { choices })
    for (const x of [ui.exams.has, format(ui.exams.toPass, { percent: 75 }), ui.exams.levels.compose, ui.exams.needsAccount, ...ui.exams.rules]) expect(html).toContain(x)
    expect(html).not.toContain(ui.exams.take)
  })
  it('tells the pilot the result, and where it is', async () => {
    const good = await page(ExamVerdict, { exam, mark: mark(3, 4), state: 'sent' })
    expect(good).toContain(ui.exams.states.passed)
    expect(good).not.toContain(ui.exams.sendAgain)
    const bad = await page(ExamVerdict, { exam, mark: mark(4, 4, true), state: 'kept' })
    for (const x of [ui.exams.states.failed, ui.exams.stoppedFails, ui.exams.sending.kept, ui.exams.sendAgain]) expect(bad).toContain(x)
  })
})

describe('a result', () => {
  const KEY = 'veaf-academy.exam-results'
  let sent: { path: string; account: string; body: unknown }[]
  let answer: () => Response
  let kept: Map<string, string>
  const refuse = (code: string, status: number) => () => new Response(JSON.stringify({ code }), { status })
  const taken = () => new Response('{"state":"passed"}')
  beforeEach(() => {
    vi.resetModules()
    sent = []
    answer = taken
    kept = new Map()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
    vi.stubGlobal('fetch', async (path: string, { body, headers }: RequestInit) => {
      sent.push({ path, account: (headers as Record<string, string>)['X-Academy-Account']!, body: JSON.parse(body as string) })
      return answer()
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is in the browser before it goes, and leaves it once it is taken', async () => {
    const { keepMark, sendMarks, unsent } = await import('../src/exam/unsent')
    keepMark(7, 12, mark(3, 4))
    expect(kept.get(KEY)).toContain('12')
    expect(unsent.value).toEqual([12])
    await sendMarks(7)
    expect(sent).toEqual([{ path: '/api/exams/attempts/12', account: '7', body: mark(3, 4) }])
    expect([unsent.value, kept.size]).toEqual([[], 0])
  })
  it('waits for the service, even when the page is opened again', async () => {
    answer = () => { throw new TypeError('Failed to fetch') }
    const before = await import('../src/exam/unsent')
    before.keepMark(7, 12, mark(3, 4))
    await before.sendMarks(7)
    expect(before.unsent.value).toEqual([12])
    vi.resetModules()
    answer = taken
    const { sendMarks, unsent } = await import('../src/exam/unsent')
    expect(unsent.value).toEqual([12])
    await sendMarks(7)
    expect(unsent.value).toEqual([])
  })
  it('goes only for the account that flew', async () => {
    const { keepMark, sendMarks, unsent } = await import('../src/exam/unsent')
    keepMark(7, 12, mark(3, 4))
    await sendMarks(8)
    expect(sent).toEqual([])
    answer = refuse('other-account', 409)
    await sendMarks(7)
    expect(unsent.value).toEqual([12])
  })
  it.each(['gone', 'already-finished'])('is not sent for ever: %s', async (code) => {
    answer = refuse(code, 409)
    const { keepMark, sendMarks, unsent } = await import('../src/exam/unsent')
    keepMark(7, 12, mark(3, 4))
    keepMark(7, 13, mark(1, 4))
    await sendMarks(7)
    expect([sent.length, unsent.value]).toEqual([2, []])
  })
  it('goes even when the browser keeps nothing, or kept something else', async () => {
    kept.set(KEY, '[{"attempt":"x"}]')
    const { keepMark, sendMarks, unsent } = await import('../src/exam/unsent')
    expect(unsent.value).toEqual([])
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } })
    keepMark(7, 12, mark(3, 4))
    expect(unsent.value).toEqual([12])
    await sendMarks(7)
    expect([sent.length, unsent.value]).toEqual([1, []])
  })
})
