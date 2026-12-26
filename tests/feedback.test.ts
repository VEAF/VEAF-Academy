import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendFeedback, setShown } from '../src/account/client'
import { circuitGivesRunway } from '../src/exercise/route'
import { everyLesson } from '../src/exercise/lesson'
import { startLive } from '../src/exercise/live'
import { everyFlight, exerciseIds, loadScenario } from '../src/exercise/scenario'
import { asText, bodyOf, linesOf, momentOf, type Context, type Feedback } from '../src/feedback'
import { ui } from '../src/ui'

const context: Context = { mode: 'Temps réel', exercise: 'Kobuleti', step: 'Base', aircraft: 'A-10C', airfield: 'Kobuleti', runway: '07', time: '4:07', version: '1a2b3c4' }
const remark: Feedback = { kind: 'problem', text: '  La tour se tait.\nDeux fois. ', name: ' Ninja ', context }

afterEach(() => {
  setShown()
  vi.unstubAllGlobals()
})

describe('a remark', () => {
  it('goes with the lines on screen, and nothing else', () => {
    const { mode, exercise, step, aircraft, airfield, runway, time, version } = context
    expect(bodyOf(remark)).toEqual({ kind: 'problem', text: 'La tour se tait.\nDeux fois.', name: 'Ninja', context: { mode, exercise, step, aircraft, airfield, runway, time, version } })
    const more = { ...context, account: 7 } as Context
    expect(bodyOf({ ...remark, context: more })).toEqual(bodyOf(remark))
    const home = { ...context, runway: undefined, time: undefined }
    expect(linesOf(home).map((x) => x.key)).toEqual(['mode', 'exercise', 'step', 'aircraft', 'airfield', 'version'])
    expect(Object.keys(bodyOf({ ...remark, context: home }).context)).toEqual(linesOf(home).map((x) => x.key))
  })
  it('is whole when the pilot copies it', () => {
    expect(asText(remark)).toBe('VEAF-Academy, Problème\n\nLa tour se tait.\nDeux fois.\n\nPseudo : Ninja\nMode : Temps réel\nLeçon ou exercice : Kobuleti\nÉtape ou écran : Base\nAvion : A-10C\nTerrain : Kobuleti\nPiste : 07\nHeure du vol : 4:07\nVersion de l\'app : 1a2b3c4')
    expect(asText({ ...remark, name: ' ' })).not.toContain(ui.feedback.name)
  })
  it('is sent without the account', async () => {
    const asked: [string, RequestInit][] = []
    vi.stubGlobal('fetch', async (...x: [string, RequestInit]) => {
      asked.push(x)
      return new Response(null, { status: 204 })
    })
    setShown(7)
    await sendFeedback(bodyOf(remark))
    expect(asked).toHaveLength(1)
    const [path, { credentials, headers, method, body }] = asked[0]!
    expect([path, method, credentials, headers]).toEqual(['/api/feedback', 'POST', 'omit', { 'Content-Type': 'application/json' }])
    expect(JSON.parse(body as string)).toEqual(bodyOf(remark))
  })
})

describe('the moment of the flight', () => {
  it('never gives the runway to a pilot who has to find it', () => {
    let hidden = 0
    for (const id of exerciseIds) {
      for (const s of everyFlight(id)) {
        const start = startLive(s)
        const { runway } = momentOf(s, start, '', false)
        expect(runway).toBe(circuitGivesRunway(s, start) ? ui.feedback.unknownRunway : s.runway)
        if (runway !== s.runway) hidden++
        expect(momentOf(s, start, '', true).runway).toBe(s.runway)
      }
    }
    expect(hidden).toBeGreaterThan(0)
  })
  it('has names that the service takes whole', () => {
    const names = [...everyLesson.map((x) => x.title), ...everyLesson.flatMap((x) => x.pauses.map((p) => p.title)), ...exerciseIds.flatMap((id) => {
      const { texts } = loadScenario(id)
      return [texts.title, ...Object.values(texts.steps).map((x) => x.title)]
    })]
    for (const x of names) expect(x.length, x).toBeLessThan(90)
  })
})
