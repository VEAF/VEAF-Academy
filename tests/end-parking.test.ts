import { describe, expect, it } from 'vitest'
import { compose, flyLiveOn, lineNow, lineOver, readyToTalk, speak, startLive, taxiesHome, tickLive, type LiveSession } from '../src/exercise/live'
import { happened, wingDone } from '../src/exercise/wingmen'
import type { Scenario } from '../src/exercise/scenario'
import { flyCase, scenarioOf } from './fly'

const idOf = (s: Scenario, x: LiveSession) => s.exercise.steps[x.route.at(-1)!]!.id
const arriving = (wingmen: 0 | 1 | 3) => scenarioOf({ name: '', exercise: 'auto-information', runway: '07', flight: { start: 'arrival', from: 'south', wingmen } }, 'a10c')

/** Up to the last message, when it is due. */
function parked(wingmen: 0 | 1 | 3) {
  const s = arriving(wingmen)
  let last: LiveSession | undefined
  let fast = false
  flyCase(s, { arrival: 'break' }, (x) => {
    fast ||= taxiesHome(s, x)
    if (idOf(s, x) === 'parked' && readyToTalk(s, x)) last ??= x
  })
  return { s, x: last!, fast }
}

describe('at the parking, without a controller', () => {
  const we = (wingmen: number) => (wingmen ? 'on' : 'je')
  it.each([0, 1, 3] as const)('says one last message, once everybody has stopped: %i wingmen', (wingmen) => {
    const { s, x, fast } = parked(wingmen)
    expect(happened(s, x, 'flightParked')).toBe(true)
    expect(wingDone(x.wing)).toBe(true)
    // Nothing happens during the taxi: the time goes faster, up to there.
    expect(fast).toBe(true)
    const w = we(wingmen)
    for (const said of [
      ['Kobuleti', 'Archer', 'au parking', `${w} coupe`, `${w} quitte la fréquence`, 'au revoir'],
      ['Archer', 'au parking', `${w} quitte la fréquence`],
      ['Kobuleti', 'Archer', 'au parking', `${w} quitte la fréquence`, `${w} coupe`],
    ]) {
      const y = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), said))
      expect(y.log.at(-1), said.join()).toMatchObject({ passed: true })
      expect(flyLiveOn(s, y)).toMatchObject({ phase: 'finished', faults: [] })
    }
  })
  it.each([[['au parking']], [['je quitte la fréquence', 'au revoir']], [['au parking', 'pour couper et quitter']]])('is wrong with %s', (labels) => {
    const { s, x } = parked(0)
    const y = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), ['Kobuleti', 'Archer', ...labels]))
    expect(y.faults.map((f) => f.kind)).toEqual(['wrong'])
  })
  it('explains that « pour couper et quitter » asks for something that nobody will answer', () => {
    const { s, x } = parked(0)
    expect(compose(s, lineNow(s, x), ['Kobuleti', 'Archer', 'au parking', 'pour couper et quitter']).problems!.whys.join(' ')).toContain('aucun contrôleur ne vous répondra')
  })
  it('ends without it too, and counts it as forgotten', () => {
    const { s, x } = parked(0)
    let y = x
    while (y.phase === 'flying' && y.flight.t < x.flight.t + 100) y = y.onAir ? lineOver(s, y) : tickLive(s, y)
    expect(y.phase).toBe('finished')
    expect(y.faults.map((f) => f.kind)).toEqual(['late'])
    expect(startLive(s).phase).toBe('flying')
  })
})
