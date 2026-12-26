import { describe, expect, it } from 'vitest'
import { allSpokenLines, soundOf } from '../src/audio/lines'
import { compose, lineNow, lineOver, rightMessage, SENTENCE_S, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { flyPerfectly } from '../src/exercise/reference'
import { everyFlight, inCircuit, newFlight, type Flight, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { chooseAction, type Session } from '../src/exercise/session'
import { firstHas, othersAt } from '../src/exercise/traffic'
import { warnings } from '../src/sim/flight'
import { flyCase, scenarioOf } from './fly'

const planes = ['a10c', 'f16c', 'fa18c', 'f14', 'f15e', 'm2000c']
const flight = (x: Partial<Flight> = {}, { plane = 'a10c', runway = '07' }: { plane?: string; runway?: '07' | '25' } = {}) =>
  scenarioOf({ name: '', exercise: 'tour-de-piste', runway, flight: { start: 'parking', gate: 'OQIZO', first: 'Bengal', ...x } }, plane)
const stepOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
/** Where the aircraft that lands first is, along the runway from its threshold. */
const firstAt = (s: Scenario, x: { flight: { t: number }; detours: LiveSession['detours'] }) => inCircuit(s, othersAt(s, x.flight.t, x.detours).find((y) => y.callsign === 'Bengal')!.flight)

describe('another aircraft lands before the departure', () => {
  it.each([0, 1, 3] as const)('says the sentences that the VEAF has chosen, with %i wingmen', (wingmen) => {
    const texts = flyCase(flight({ wingmen })).log.map((x) => x.text)
    const on = wingmen > 0
    const from = texts.indexOf('Kutaisi, Bengal, finale piste 07.')
    expect(texts.slice(from, from + 7)).toEqual([
      'Kutaisi, Bengal, finale piste 07.',
      'Bengal, piste 07, autorisé atterrissage, vent 090 degrés 10 nœuds.',
      "Piste 07, j'atterris, Bengal.",
      "Archer, maintenez avant point d'attente, F-15E en finale, rappelez en vue.",
      `${on ? 'On maintient' : 'Je maintiens'}, F-15E en vue, Archer.`,
      'Archer, derrière F-15E en finale, alignez-vous et attendez piste 07 derrière.',
      `${on ? "On s'aligne et on attend" : "Je m'aligne et j'attends"} piste 07, derrière F-15E en finale, Archer.`,
    ])
    expect(texts).toContain('Archer, piste 07, autorisé décollage, vent 090 degrés 10 nœuds.')
  })

  const cases = planes.flatMap((plane, i) => (['07', '25'] as const).flatMap((runway) => ([0, 1, 3] as const).map((wingmen) => ({ plane, runway, wingmen, theirs: planes[(i + wingmen + (runway === '07' ? 0 : 3)) % planes.length]! }))))
  it.each(cases)('$plane, runway $runway, $wingmen wingmen, behind a $theirs: nobody lines up too early, and the take-off waits for the runway', ({ plane, runway, wingmen, theirs }) => {
    const s = flight({ wingmen, theirs }, { plane, runway })
    // The pilot, and then the tower that repeats, take their time.
    const x = flyCase(s, {}, (now) => {
      for (const { flight: f } of [now, ...now.wing]) {
        expect(warnings(f, s.world.performance)).toEqual([])
        // Before the other one has passed, nobody is beyond the holding point.
        if (now.detours.length && !firstHas(s, 'firstPassed', f.t, now.detours)) expect(Math.abs(inCircuit(s, f).out)).toBeGreaterThan(60)
        if (!firstHas(s, 'firstClear', f.t, now.detours)) expect(f.onGround).toBe(true)
      }
    }, { 'holding-point-behind': 20, 'lead-holding-point-behind': 20, 'line-up-behind': 20 })
    expect(x.phase).toBe('finished')
    const at = (text: string) => x.log.findLast((l) => l.text.includes(text))!
    const seen = (text: string) => ({ flight: { t: at(text).t }, detours: x.detours })
    // Still in final when the tower says so. Off the runway when it clears the pilot.
    expect(firstAt(s, seen('alignez-vous et attendez')).along).toBeLessThan(0)
    expect(firstHas(s, 'firstClear', at('autorisé décollage').t, x.detours)).toBe(true)
    expect(Math.abs(firstAt(s, { flight: x.flight, detours: x.detours }).out)).toBeGreaterThan(100)
  })

  it.each([['circuit', 'vent arrière'], ['point', 'rappelez OQIZO']])('comes before a %s', (intent, words) => {
    const x = flyCase(flight(), { contact: intent })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(x.log.some((l) => l.text.includes(words))).toBe(true)
  })

  it.each([0, 1] as const)('lands in the step by step too, with %i wingmen', (wingmen) => {
    const s = flight({ wingmen })
    const x = flyPerfectly(s)
    expect(x.phase).toBe('finished')
    expect(x.log.some((l) => l.text === 'Kutaisi, Bengal, finale piste 07.' && l.who === 'other' && l.callsign === 'Bengal')).toBe(true)
  })

  it('never has the callsign of the pilot, even in a lesson', () => {
    const s = flight({ callsign: { name: 'Bengal' } })
    expect(s.callsign.short).toBe('Bengal')
    expect(s.first!.short).not.toBe('Bengal')
    expect((s.theirs ?? s).aircraft.id).toBe('f15e')
  })

  it('nobody comes in a flight without it', () => {
    const s = flight({ first: undefined })
    const x = flyCase(s, { contact: 'point' })
    expect(x.route.map((i) => s.exercise.steps[i]!.id)).toEqual(['contact', 'taxi', 'holding-point', 'take-off', 'airborne', 'to-exit'])
    expect(x.log.some((l) => l.who === 'other')).toBe(false)
  })
})

describe('step by step, before the aircraft has passed', () => {
  const choices = (s: Scenario) => {
    const found: Record<string, Session> = {}
    flyPerfectly(s, (x) => { found[stepOf(s, x)] = x })
    return found
  }
  it('lining up at once is a mistake, and the most serious one', () => {
    const s = flight()
    const at = choices(s)['line-up-behind']!
    expect(firstAt(s, at).along).toBeLessThan(0)
    const wrong = chooseAction(s, at, 'now')
    expect(wrong.phase).not.toBe('radio')
    expect(s.texts.steps['line-up-behind']!.options['now']!.explain).toContain('la plus grave')
    expect(chooseAction(s, at, 'behind').phase).not.toBe(wrong.phase)
  })
})

describe('the words of the pilot', () => {
  /** At this message, the right one of the exercise. */
  function until(s: Scenario, words: string): LiveSession {
    let x = startLive(s)
    for (;;) {
      if (x.onAir) x = x.flight.t - x.onAir.t >= SENTENCE_S ? lineOver(s, x) : tickLive(s, x)
      else if (x.openSinceT !== undefined) {
        const right = rightMessage(s, lineNow(s, x), x.intent)
        if (right.text.includes(words)) return x
        x = speak(s, x, x.lineIndex, right)
      } else x = tickLive(s, x)
    }
  }
  const s = flight()
  const line = lineNow(s, until(s, "je m'aligne et j'attends".replace('je', 'Je')))

  it('the readback needs its condition', () => {
    const all = sentences(s, line)
    const bare = all.find((x) => x.text === "Je m'aligne et j'attends piste 07, Archer.")!
    expect(bare.problems?.whys.join(' ')).toContain('la condition')
    const composed = compose(s, line, ["je m'aligne", "j'attends", 'piste 07', 'Archer'])
    expect(composed.problems).toBeDefined()
  })
  it('takes the sentence of the manual, with « derrière » twice', () => {
    const manual = sentences(s, line).find((x) => x.text === "Derrière F-15E en finale, je m'aligne et j'attends piste 07 derrière, Archer.")
    expect(manual).toBeDefined()
    expect(manual!.problems).toBeUndefined()
  })
  it('« Je maintiens » alone does not say that the aircraft is in sight', () => {
    const hold = lineNow(s, until(s, 'Je maintiens'))
    expect(sentences(s, hold).find((x) => x.text === 'Je maintiens, Archer.')!.problems).toBeDefined()
  })
})

describe('the choice « Autres avions » at a departure', () => {
  const draw = (traffic: 'any' | 'some' | 'none', wingmen: Wingmen = 0) => {
    let n = 7
    const random = () => (n = (n * 48271) % 2147483647) / 2147483647
    return Array.from({ length: 300 }, () => newFlight('tour-de-piste', random, { start: 'parking', from: 'any', traffic, wingmen }))
  }
  it('always, never, or 3 times out of 10', () => {
    expect(draw('some').every((s) => s.first)).toBe(true)
    expect(draw('none').some((s) => s.first)).toBe(false)
    const share = draw('any', 1).filter((s) => s.first).length / 300
    expect(share).toBeGreaterThan(0.2)
    expect(share).toBeLessThan(0.4)
  })
  it('the type is the one of the flight, and never the callsign of the pilot', () => {
    for (const s of draw('some')) {
      expect(s.first!.short).not.toBe(s.callsign.short)
      const type = { Astro: 'fa18c', Ninja: 'f16c', Bengal: 'f15e' }[s.first!.short]
      if (type) expect((s.theirs ?? s).aircraft.id).toBe(type)
    }
  })
})

it('names any type with a sound that is made for the pilots of all the others', () => {
  const made = new Set(everyFlight('tour-de-piste').filter((x) => x.first).flatMap(allSpokenLines).map((x) => `${x.who} ${x.spoken}`))
  for (const plane of ['a10c', 'f15e']) for (const theirs of planes) for (const runway of ['07', '25'] as const) for (const wingmen of [0, 1] as const) {
    const s = flight({ theirs, wingmen }, { plane, runway })
    for (const said of flyCase(s).log.filter((x) => x.text.includes('en finale') || x.text.includes('en vue'))) {
      const sound = soundOf(s, said)
      for (const x of 'parts' in sound ? sound.parts : [sound]) expect(made, x.text).toContain(`${x.who} ${x.spoken}`)
    }
  }
})
