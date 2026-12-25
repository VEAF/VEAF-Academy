import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { compose, lineNow, lineOver, nextMessage, rightMessage, sentences, speak, startLive, taxiesHome, tickLive, timeRate, type LiveSession } from '../src/exercise/live'
import { places, type Scenario } from '../src/exercise/scenario'
import { wingDone } from '../src/exercise/wingmen'
import { flyCase, scenarioOf } from './fly'

const flight = (exercise: string, wingmen?: 1 | 3) =>
  scenarioOf({ name: '', exercise, runway: '07', flight: { start: 'arrival', from: 'south', callsign: { name: 'Ninja' }, ...(wingmen && { wingmen }) } }, 'a10c')
const FLIGHTS = (['tour-de-piste', 'tour-kobuleti'] as const).flatMap((id) => ([undefined, 1, 3] as const).map((wingmen) => [id, wingmen] as const))
const words = (x: LiveSession) => x.log.map((m) => m.text)

/** Says everything right up to that moment. */
function upTo(s: Scenario, stop: (x: LiveSession) => boolean): LiveSession {
  let x = startLive(s)
  while (!stop(x)) {
    if (x.phase !== 'flying') throw new Error('Over before that')
    if (x.onAir) x = x.flight.t - x.onAir.t >= 3 ? lineOver(s, x) : tickLive(s, x)
    else if (x.openSinceT !== undefined) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), x.intent))
    else x = tickLive(s, x)
  }
  return x
}
describe.each(FLIGHTS)('the last exchange, at %s with %s wingmen', (id, wingmen) => {
  const s = flight(id, wingmen)
  const name = s.airfield.name
  const we = wingmen ? 'On' : 'Je'
  it('asks to shut down once everybody has stopped, and leaves after the answer', () => {
    const end = flyCase(s)
    expect(end).toMatchObject({ phase: 'finished', faults: [] })
    expect(words(end).slice(-3)).toEqual([
      `${name}, Ninja, au parking, pour couper et quitter.`, 'Ninja, vous pouvez couper et quitter la fréquence, au revoir.', `${we} quitte la fréquence, Ninja, au revoir.`,
    ])
    expect(words(end).join(' ')).not.toMatch(/ Tour\b/)
  })
  it('is due only at the parking, and the way there does not last', () => {
    let real = 0
    let x = upTo(s, (now) => taxiesHome(s, now))
    const asked = nextMessage(s, x)!
    const early = speak(s, x, asked, { text: `${name}, Ninja, au parking, pour couper et quitter.` })
    expect(early.faults.map((f) => f.kind)).toEqual(['early'])
    while (x.openSinceT === undefined) {
      real += 0.1 / timeRate({ fast: taxiesHome(s, x) ? 10 : undefined })
      x = tickLive(s, x)
    }
    expect(real).toBeLessThan(35)
    const { parking } = places(s)
    expect(Math.hypot(x.flight.x - parking.x, x.flight.y - parking.y)).toBeLessThan(5)
    expect(wingDone(x.wing)).toBe(true)
  })
  it('explains who leaves without asking, and the exercise ends all the same', () => {
    let x = upTo(s, (now) => now.openSinceT !== undefined && s.exercise.steps[now.route[now.stepIndex]!]!.id === 'taxi-back')
    const line = lineNow(s, x)
    const leaves = sentences(s, line).find((m) => m.text.endsWith('je quitte la fréquence.') || m.text.endsWith('on quitte la fréquence.'))!
    expect(leaves.problems!.whys[0]).toContain("attendez l'accord de la tour")
    for (let i = 0; i < 6000 && x.phase === 'flying'; i++) x = tickLive(s, x)
    expect(x.phase).toBe('finished')
    expect(x.faults.map((f) => f.kind)).toEqual(['late'])
  })
  it('« au revoir » may be left out, or said before the callsign', () => {
    const answer = s.texts.steps['taxi-back']!.radio![2] as PilotLine
    const leave = `${we} quitte la fréquence`
    for (const parts of [[leave, 'Ninja'], [leave, 'Ninja', 'au revoir'], [leave, 'au revoir', 'Ninja'], ['Ninja', leave]]) expect(compose(s, answer, parts).problems, parts.join()).toBeUndefined()
  })
})

it.each([[undefined, 'je roule'], [3, 'on roule']] as const)('« au parking » and « au point d\'attente » are right too, without another label (%s)', (wingmen, roll) => {
  const s = scenarioOf({ name: '', exercise: 'tour-de-piste', runway: '07', flight: { start: 'parking', ...(wingmen && { wingmen }) } }, 'a10c')
  const right = Object.values(s.texts.steps).flatMap((x) => x.radio ?? []).flatMap((x) => (x.who === 'pilot' && !x.direction ? sentences(s, x).filter((m) => !m.problems).map((m) => m.text.toLowerCase()) : []))
  for (const there of ['parking', "point d'attente piste 07"]) {
    expect(right.some((x) => x.startsWith(`${roll} ${there}`))).toBe(true)
    expect(right.some((x) => x.startsWith(`${roll} au ${there}`))).toBe(true)
  }
})
