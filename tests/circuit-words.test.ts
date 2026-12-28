import { describe, expect, it } from 'vitest'
import type { PilotLine, RadioLine } from '../src/data/schema'
import { offeredAt } from '../src/exercise/direction'
import { wrongTurn } from '../src/exercise/tower'
import { compose, labels, sentences } from '../src/exercise/live'
import { firstHas, landerAt } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { callsignOf, startState, type Flight, type Scenario } from '../src/exercise/scenario'
import { flyCase, scenarioOf } from './fly'

const flight = (exercise: string, runway: '07' | '25', x: Partial<Flight> = {}) => scenarioOf({ name: '', exercise, runway, flight: x }, 'a10c')
const lines = (s: Scenario, step: string): readonly RadioLine[] => s.texts.steps[step]!.radio!
const pilot = (s: Scenario, step: string, nth = 0) => lines(s, step).filter((x): x is PilotLine => x.who === 'pilot')[nth]!
const said = (x: { log: readonly { text: string }[] }) => x.log.map((l) => l.text)

describe('the side of the circuit, without a controller', () => {
  it.each([['07', 'droite', 'gauche'], ['25', 'gauche', 'droite']] as const)('is in the model sentences, runway %s: %s', (runway, side, other) => {
    const s = flight('auto-information', runway)
    expect(said(flyCase(s))).toEqual(expect.arrayContaining([`Kobuleti, Archer, base main ${side} piste ${runway}.`]))
    for (const [step, leg] of [['downwind', 'vent arrière'], ['descend-downwind', 'début de vent arrière'], ['base', 'base'], ['join-base', 'base']] as const) {
      const line = pilot(s, step)
      const end = leg === 'base' ? [] : ['pour un complet']
      expect(compose(s, line, ['Kobuleti', 'Archer', `${leg} main ${side} piste ${runway}`, ...end]).problems).toBeUndefined()
      const wrong = compose(s, line, ['Kobuleti', 'Archer', `${leg} main ${other} piste ${runway}`, ...end])
      expect(wrong.problems?.whys.join()).toContain(`Le circuit est main ${side}.`)
      expect(sentences(s, line).find((x) => x.text.includes(`main ${other} piste ${runway}`))?.problems).toBeDefined()
    }
  })
  it('may be left out: the message is right, and the aircraft flies the same', () => {
    const s = flight('auto-information', '07')
    for (const step of ['base', 'join-base']) {
      expect(sentences(s, offeredAt(s, pilot(s, step), startState(s))).find((x) => x.text === 'Kobuleti, Archer, base 07.'), step).toEqual({ text: 'Kobuleti, Archer, base 07.' })
    }
  })
  // The list must not tell which of the two is due.
  it.each([['crosswind', 'downwind'], ['delay-crosswind', 'downwind'], ['abeam', 'base'], ['delay-downwind', 'base'], ['enter-downwind', 'descend-downwind']])('changes nothing to the lists, that stay the same before and after the turn: %s, %s', (before, after) => {
    const s = flight('auto-information', '07')
    const [x, y] = [before, after].map((step) => offeredAt(s, pilot(s, step), startState(s))) as [PilotLine, PilotLine]
    expect(new Set(labels(s, x))).toEqual(new Set(labels(s, y)))
    expect(new Set(sentences(s, x).map((m) => m.text))).toEqual(new Set(sentences(s, y).map((m) => m.text)))
  })
  it('is in the calls of the other aircraft', () => {
    const s = flight('auto-information', '07', { others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call: 1, s: 10 } }] })
    expect(said(flyCase(s))).toEqual(expect.arrayContaining([expect.stringMatching(/^Kobuleti, Ninja, (vent arrière|base) main droite piste 07/)]))
  })
})

describe('« train sorti, verrouillé », with the tower', () => {
  it.each(['tour-de-piste', 'tour-kobuleti'])('is right, never asked, and never in the model sentence: %s', (exercise) => {
    const s = flight(exercise, '07', { start: 'arrival', from: 'north', wingmen: 1 })
    for (const step of ['base', 'final', 'tower-last-turn']) {
      const line = pilot(s, step)
      const own = line.elements.map((x) => ('text' in x ? x.text : '')).map(s.interpolate)
      expect(compose(s, line, own).problems, step).toBeUndefined()
      expect(compose(s, line, [...own, 'train sorti, verrouillé']).problems, step).toBeUndefined()
      expect(labels(s, offeredAt(s, line, startState(s)))).toContain('train sorti, verrouillé')
    }
    expect(said(flyCase(s, {})).join()).not.toContain('train sorti')
  })
  it('is not there in the downwind leg', () => {
    const s = flight('tour-de-piste', '07')
    expect(labels(s, pilot(s, 'downwind'))).not.toContain('train sorti, verrouillé')
  })
})

describe('the number in the landing sequence, given by the tower', () => {
  it('is given to an aircraft alone, once, from the downwind leg', () => {
    for (const x of [flyCase(flight('tour-de-piste', '07'), { contact: 'circuit' }), flyCase(flight('tour-de-piste', '07', { start: 'arrival', from: 'north' }), {})]) {
      expect(said(x).filter((t) => t.toLowerCase().includes('numéro'))).toEqual([
        'Archer, numéro 1, rappelez base main gauche piste 07.', 'Numéro 1, je rappelle base main gauche piste 07, Archer.',
      ])
    }
  })
  it('has to be read back, and right', () => {
    const s = flight('tour-de-piste', '07')
    const line = pilot(s, 'downwind', 1)
    expect(compose(s, line, ['je rappelle base main gauche piste 07', 'Archer']).problems?.missing).toEqual(['Numéro'])
    expect(compose(s, line, ['numéro 2', 'je rappelle base main gauche piste 07', 'Archer']).problems?.whys.join()).toContain('numéro 1')
  })
  it('is for the whole flight before a break, and a wingman has no other', () => {
    const x = flyCase(flight('tour-de-piste', '07', { start: 'arrival', from: 'north', wingmen: 3 }), {})
    expect(said(x).filter((t) => t.includes('numéro'))).toEqual(['Archer, numéro 1, autorisé break main gauche, rappelez dernier virage.'])
  })
  it('is 2 while the other aircraft is still ahead', () => {
    const s = flight('tour-de-piste', '07', { start: 'arrival', from: 'north', waits: true })
    const step = 'enter-downwind'
    const [first, behind] = ['first', 'behind'].map((turn) => lines(s, step).find((l) => l.who === 'tower' && l.turn === turn)!)
    // The other one is on its way to the runway.
    const during = new Set<string>()
    const end = flyCase(s, {}, ({ flight, detours }) => {
      const other = landerAt(s, flight.t, detours)
      if (other && legNow(s, other.flight) && !firstHas(s, 'firstPassed', flight.t, detours)) during.add([first, behind].map((l) => wrongTurn(s, l!, flight, detours)).join())
    })
    expect([...during]).toEqual(['true,false'])
    // Each number is heard with its own answer, and only one of them.
    expect([first, behind].map((l) => wrongTurn(s, l!, end.flight, end.detours))).toEqual([false, true])
    expect(end).toMatchObject({ phase: 'finished', faults: [] })
    const heard = end.log.filter((l) => l.who === 'tower' && /^Archer, numéro/.test(l.text))
    expect(heard.map((l) => l.text)).toEqual(['Archer, numéro 2, suivez un A-10, rappelez base main gauche piste 07.'])
    expect(said(end).filter((t) => t.startsWith('Numéro') && t.endsWith('Archer.'))).toEqual(['Numéro 2, je rappelle base main gauche piste 07, Archer.'])
  })
})
