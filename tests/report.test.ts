import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import LiveReport from '../src/components/LiveReport.vue'
import { finishNow, flyLiveOn, lineOver, pilotLine, results, rightMessage, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { loadScenario } from '../src/exercise/scenario'
import { replyResults, type Slip } from '../src/exercise/slips'
import { LONGEST_COPY } from '../src/feedback'
import { countsOf, liveText, stepCounts, stepsText } from '../src/report'
import { format, ui } from '../src/ui'

const s = loadScenario('tour-de-piste')
const right = (x: LiveSession) => rightMessage(s, pilotLine(s, x.lineIndex))
const wrong = (x: LiveSession) => sentences(s, pilotLine(s, x.lineIndex)).find((m) => m.problems)!
/** The pilot says everything. `bad`: how many times the nth message is wrong first, `never`: the ones they forget. */
function fly(bad: Record<number, number> = {}, never: number[] = []): LiveSession {
  let x = startLive(s)
  const tries = new Map<number, number>()
  const order: number[] = []
  while (x.phase === 'flying') {
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT === undefined) x = tickLive(s, x)
    else {
      if (!order.includes(x.lineIndex)) order.push(x.lineIndex)
      const nth = order.indexOf(x.lineIndex)
      const tried = tries.get(nth) ?? 0
      tries.set(nth, tried + 1)
      x = never.includes(nth) ? tickLive(s, x) : speak(s, x, x.lineIndex, tried < (bad[nth] ?? 0) ? wrong(x) : right(x))
    }
  }
  return x
}
const counts = (x: LiveSession) => countsOf([...results(s, x), ...replyResults(x, x.faults)])
const slip = (more: Partial<Slip> = {}): Slip => ({ kind: 'runway', callsign: 'Ninja', heard: '', t: 5, flight: startLive(s).flight, ...more })

describe('the count of a flight', () => {
  it('has nothing but right messages when there is no mistake', () => {
    const done = fly()
    expect(counts(done)).toEqual({ total: 17, right: 17, recovered: 0, toReview: 0, unsaid: 0, skipped: 0 })
  })
  it('tells a mistake made good from one that stays', () => {
    const made = fly({ 0: 2 })
    expect(results(s, made)[0]).toMatchObject({ outcome: 'faulty', recovered: true })
    expect(counts(made)).toMatchObject({ total: 17, right: 16, recovered: 1, toReview: 0 })
    const end = fly({}, [0])
    expect(results(s, end)[0]).toMatchObject({ outcome: 'faulty' })
    expect(results(s, end)[0]!.recovered).toBeUndefined()
    expect(counts(end).toReview).toBeGreaterThan(0)
  })
  it('always adds up', () => {
    for (const x of [fly(), fly({ 1: 1, 3: 1 }), fly({ 2: 1 }, [0]), flyLiveOn(s, startLive(s))]) {
      const c = counts(x)
      expect(c.right + c.recovered + c.toReview + c.unsaid).toBe(c.total)
    }
  })
  it('does not thank the pilot for what the app said in their place', () => {
    let x = startLive(s)
    while (x.openSinceT === undefined || x.onAir) x = tickLive(s, x)
    x = speak(s, x, x.lineIndex, wrong(x))
    const done = finishNow(s, x)
    expect(results(s, done)[0]).toMatchObject({ outcome: 'faulty' })
    expect(results(s, done)[0]!.recovered).toBeUndefined()
  })
  it('counts the answers to the others the same way', () => {
    const { flight } = startLive(s)
    const of = (x: Slip, saidLate?: true) => replyResults({ slips: [x] } as unknown as LiveSession, [{ kind: 'wrong', line: -1, slip: x, flight, backToT: 0, ...(saidLate && { saidLate }) }])[0]!.recovered
    expect(of(slip({ answered: true }))).toBe(true)
    expect(of(slip(), true)).toBe(true)
    expect(of(slip())).toBeUndefined()
    expect(of(slip({ answered: true, byApp: true }))).toBeUndefined()
  })
})

describe('the copy for Discord', () => {
  it('says the flight, the counts, then each mistake', () => {
    const text = liveText(s, fly({ 0: 2 }), true)
    expect(text).toContain(`**${ui.report.copy.title}**\n${ui.feedback.exam} · ${s.texts.title}\n${s.aircraft.name} · ${s.airfield.name} · piste ${s.runway} · `)
    expect(text).toContain('Messages sans erreur : 16 sur 17\nRattrapés : 1\n\n**Rattrapé**\n- ')
    expect(text).not.toContain(ui.report.toReview)
    expect(text).not.toMatch(/[{}]/)
  })
  it('of a perfect flight is only its counts', () => {
    expect(liveText(s, fly(), false).endsWith('\nMessages sans erreur : 17 sur 17')).toBe(true)
  })
  it('fits in one message, whatever the number of mistakes', () => {
    const all = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i, 1]))
    const done = fly(all)
    const long = { ...done, faults: done.faults.map((x) => ({ ...x, message: { ...x.message!, text: 'é'.repeat(300) } })) }
    const text = liveText(s, long, false)
    expect(text.length).toBeLessThanOrEqual(LONGEST_COPY)
    expect(text).toContain(`Rattrapés : ${counts(done).recovered}`)
    const route = s.exercise.steps.map((_, i) => i)
    const scores = Array.from({ length: 200 }, (_, i) => ({ step: 0, lap: i + 1, actionErrors: 1, radioErrors: 2, missed: [] }))
    const steps = stepsText(s, { route, scores, flight: done.flight }, [])
    expect(steps.length).toBeLessThanOrEqual(LONGEST_COPY)
    expect(steps).toMatch(/- … et \d+ de plus$/)
  })
  it('counts the steps done, step by step', () => {
    const route = [0, 1, 2, 3]
    const scores = [{ step: 1, lap: 1, actionErrors: 1, radioErrors: 0, missed: [] }]
    expect(stepCounts({ route, scores }, [3])).toEqual({ right: 2, total: 3 })
    expect(stepsText(s, { route, scores, flight: startLive(s).flight }, [3])).toContain('Étapes sans erreur : 2 sur 3\nÉtapes avec une erreur : 1\nSautés : 1\n')
  })
})

it('shows the summary first, and the state of each message', async () => {
  const session = fly({ 0: 1 })
  const page = (await renderToString(createSSRApp(LiveReport, { scenario: s, session, canRetry: false, exam: true }))).replaceAll('&#39;', "'")
  const summary = page.indexOf(format(ui.report.counts.recovered, { n: 1 }))
  expect(summary).toBeGreaterThan(0)
  expect(summary).toBeLessThan(page.indexOf('<ol'))
  expect(page).toContain(`>${ui.report.recovered}<`)
  expect(page).not.toContain('À revoir :')
})
