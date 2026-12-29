import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendFeedback, setShown } from '../src/account/client'
import { circuitGivesRunway } from '../src/exercise/route'
import { everyLesson } from '../src/exercise/lesson'
import { startLive } from '../src/exercise/live'
import { everyFlight, exerciseIds, loadScenario } from '../src/exercise/scenario'
import { asText, bodyOf, fileOf, linesOf, LONGEST_NAME, LONGEST_TEXT, momentOf, type Context, type Feedback } from '../src/feedback'
import { drawnFor, FORMAT, type Journal } from '../src/journal/format'
import { LONGEST, startRecorder } from '../src/journal/record'
import { ui } from '../src/ui'

const context: Context = { mode: 'Temps réel', exercise: 'Kobuleti', step: 'Base', aircraft: 'A-10C', airfield: 'Kobuleti', runway: '07', time: '4:07', version: '1a2b3c4' }
const remark: Feedback = { kind: 'problem', text: '  La tour se tait.\nDeux fois. ', name: ' Ninja ', context }

/** A flight. `full`: as long as the app keeps it, with sentences full of accents. */
function journal(idLength = 1, full = false): Journal {
  const s = loadScenario('tour-kobuleti')
  const recorder = startRecorder({ format: FORMAT, id: 'a'.repeat(idLength), version: '1a2b3c4', date: '', mode: 'live', exam: false, ...drawnFor(s), settings: {} }, startLive(s), () => 0)
  while (full && !recorder.journal.full) recorder.note({ do: 'error', error: '« Kobuleti, Archer, vent arrière 07, numéro 2 derrière le F-14, à rappeler en étape de base. »' })
  return recorder.journal
}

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
  it('fits in one message of Discord when the pilot copies it, with their whole text', () => {
    const text = 'é'.repeat(LONGEST_TEXT)
    const name = 'n'.repeat(LONGEST_NAME)
    const long = Object.fromEntries(Object.keys(context).map((k) => [k, `${k} `.padEnd(300, 'x')])) as unknown as Context
    const flight = journal(60)
    const copied = asText({ kind: 'problem', text, name, context: long, flight })
    expect(copied.length).toBeLessThan(2000)
    expect(copied.length).toBeGreaterThan(1950)
    for (const x of [text, name, fileOf(flight), ...linesOf(long).map((x) => `${x.label} : ${x.key}`)]) expect(copied).toContain(x)
    // The short details stay whole.
    expect(asText({ kind: 'problem', text, name, context: { ...long, runway: '07', time: '4:07' }, flight })).toContain('Piste : 07\nHeure du vol : 4:07\n')
  })
  it('names the file of the flight, and never holds the flight', () => {
    const flight = journal()
    expect(asText({ ...remark, flight })).toBe(`${asText(remark)}\n\nLe déroulement de mon vol est dans le fichier ${fileOf(flight)}.`)
    expect(asText(remark)).not.toContain('.json')
  })
  it('goes with the longest flight in what the service takes', () => {
    const flight = journal(1, true)
    const size = new TextEncoder().encode(JSON.stringify(bodyOf({ ...remark, text: '«'.repeat(LONGEST_TEXT), flight }))).length
    expect(flight.full).toBe(true)
    expect(JSON.stringify(flight).length).toBeGreaterThan(LONGEST * 0.99)
    // See `LARGEST_FEEDBACK` in `server/accounts/web.py`.
    expect(size).toBeLessThan(300 * 1024)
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
  // One test for each exercise: all the flights of all of them take minutes.
  let hidden = 0
  it.each(exerciseIds)('never gives the runway to a pilot who has to find it: %s', (id) => {
    for (const s of everyFlight(id)) {
      const start = startLive(s)
      const { runway } = momentOf(s, start, '', false)
      expect(runway).toBe(circuitGivesRunway(s, start) ? ui.feedback.unknownRunway : s.runway)
      if (runway !== s.runway) hidden++
      expect(momentOf(s, start, '', true).runway).toBe(s.runway)
    }
  })
  it('hides the runway in some flights', () => {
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
