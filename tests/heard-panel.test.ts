import { expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import HeardPanel from '../src/components/HeardPanel.vue'
import { flyOn } from '../src/exercise/reference'
import { loadScenario, runwayDirections, type Scenario } from '../src/exercise/scenario'
import { answerOther, heardNow, keepQuiet, mayAnswer, startSession, type Session } from '../src/exercise/session'
import { whySlip } from '../src/exercise/slips'
import { ui } from '../src/ui'

const render = (scenario: Scenario, session: Session) =>
  renderToString(createSSRApp(HeardPanel, { scenario, session, seed: 1 })).then((x) => x.replaceAll('&#39;', "'").replace(/<!--.*?-->/g, ''))
const upTo = (s: Scenario, like: (x: Session) => boolean) => flyOn(s, startSession(s), undefined, undefined, (x) => x.phase === 'heard' && like(x))

const { deg } = runwayDirections(loadScenario('auto-information').airfield)[0]!
const kobuleti = (runway: boolean) => loadScenario('auto-information', { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, {
  start: 'parking', weatherKnown: true, others: [{ callsign: { short: 'Bengal', spoken: 'Bengal' }, before: { call: 1, s: 15 } }], slips: { calls: [{ runway, turn: false }] }, stops: true,
})

it('is the same, whether somebody was wrong or not, until the pilot has chosen', async () => {
  const [wrong, right] = [kobuleti(true), kobuleti(false)]
  const [a, b] = [upTo(wrong, () => true), upTo(right, () => true)]
  expect([a.heard?.slip?.kind, b.heard?.slip]).toEqual(['wrongRunway', undefined])
  const bare = async (s: Scenario, x: Session) => (await render(s, x)).replace(heardNow(s, x)[0]!.text, '')
  expect(await bare(wrong, a)).toBe(await bare(right, b))
})

it('explains a mistake that the pilot has let go, and asks for the answer', async () => {
  const s = kobuleti(true)
  const x = upTo(s, () => true)
  const page = await render(s, keepQuiet(s, x))
  expect(page).toContain(ui.faults.silent)
  expect(page).toContain(whySlip(s, x.heard!.slip!))
  expect(page).toContain(ui.listening.now)
  for (const { text } of mayAnswer(s, x)) expect(page).toContain(text)
  expect(page).not.toContain(ui.listening.back)
})

it('still shows a wrong answer after a look at the time bar', async () => {
  const s = kobuleti(true)
  const x = upTo(s, () => true)
  const page = await render(s, answerOther(s, x, mayAnswer(s, x).find((y) => y.problems)))
  expect(page).toContain(ui.faults.wrong)
  expect(page).toContain('line-through')
  expect(page).not.toContain(ui.listening.question)
})

it('explains an answer that nobody needed, with and without a tower', async () => {
  const s = kobuleti(false)
  const x = upTo(s, () => true)
  expect(await render(s, answerOther(s, x, mayAnswer(s, x)[0]))).toContain(ui.faults.needless)
  const tower = loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [], first: 'Saphir', stops: true })
  expect(await render(tower, answerOther(tower, upTo(tower, () => true)))).toContain(ui.listening.towerWhy)
})

it('has one key for each choice, in the order of the screen', async () => {
  const s = kobuleti(true)
  const x = upTo(s, () => true)
  const picks = (page: string) => [...page.matchAll(/<button[^>]*data-pick[^>]*><kbd[^>]*>([^<]*)/g)].map((m) => m[1])
  expect(picks(await render(s, x))).toEqual(['1', '2'])
  expect(picks(await render(s, keepQuiet(s, x)))).toEqual(mayAnswer(s, x).map((_, i) => String(i + 1)))
})
