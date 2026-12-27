import { describe, expect, it } from 'vitest'
import { soundOf } from '../src/audio/lines'
import { everyLesson, lessonScenario } from '../src/exercise/lesson'
import { lineNow, rightMessage, startLive } from '../src/exercise/live'
import { firstStep, wholeRoute } from '../src/exercise/route'
import { newFlight, planeNames, type Scenario } from '../src/exercise/scenario'

/** Always the same draws, one after the other. */
const draws = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
/** The first call on the frequency of the airfield. Before it, the leader may ask the wingmen to check in, on their own frequency. */
function firstCall(s: Scenario): string {
  const first = lineNow(s, startLive(s))
  const line = first.flight ? wholeRoute(s, [firstStep(s)]).flatMap((x) => s.texts.steps[s.exercise.steps[x]!.id]!.radio ?? []).find((x) => x.who === 'pilot' && !x.flight) : first
  if (line?.who !== 'pilot') throw new Error('Nobody calls')
  return rightMessage(s, line).text
}
const spokenBy = (s: Scenario) => {
  const x = soundOf(s, { who: 'pilot', text: firstCall(s) })
  return 'parts' in x ? x.parts.map((p) => p.spoken) : [x.spoken]
}

describe.each(planeNames)('the callsign $short, chosen by the pilot', ({ short, spoken }) => {
  it('is the one of every exercise, and nobody else there has it', () => {
    for (const id of ['auto-information', 'tour-de-piste', 'tour-kobuleti']) for (const start of ['parking', 'arrival'] as const) for (let seed = 1; seed <= 30; seed++) {
      if (id === 'tour-kobuleti' && start === 'parking') continue
      const s = newFlight(id, draws(seed * 7919), { start, from: 'any', callsign: { name: short }, traffic: 'some', slips: true })
      expect(s.callsign.short).toBe(short)
      expect(s.interpolate('{callsign}')).toBe(short)
      const others = [...s.others, ...(s.helicopter ? [s.helicopter] : []), ...(s.slips?.visitor ? [s.slips.visitor] : [])].map((x) => x.callsign.short)
      expect(others).not.toContain(short)
      expect(new Set(others).size).toBe(others.length)
    }
  })
  it('is the one of every lesson, on the screen and in the voice', () => {
    for (const lesson of everyLesson) {
      const s = lessonScenario(lesson, { callsign: { name: short } })
      expect(firstCall(s)).toContain(short)
      expect(spokenBy(s).join(' ')).toContain(spoken)
      const cards = lesson.pauses.map((p) => s.interpolate([p.gist, p.doing, p.why, p.note].join(' '))).join(' ')
      for (const other of planeNames) if (other.short !== short) expect(cards).not.toContain(other.short)
    }
  })
})
