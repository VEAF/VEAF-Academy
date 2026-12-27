import { describe, expect, it } from 'vitest'
import { allSpokenLines, soundOf } from '../src/audio/lines'
import { callsigns } from '../src/data'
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
        if (!firstHas(s, 'firstPassed', f.t, now.detours)) expect(Math.abs(inCircuit(s, f).out)).toBeGreaterThan(60)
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

  /** The words of the one that lands first, up to the clearance of the pilot. It may also have just taken off. */
  const TAKEN_OFF = ['Kutaisi, Bengal, airborne.', 'Bengal, rappelez vent arrière main gauche piste {r}.', 'Je rappelle vent arrière main gauche piste {r}, Bengal.']
  const CIRCUIT = [
    'Kutaisi, Bengal, vent arrière main gauche piste {r}.', 'Bengal, rappelez base main gauche piste {r}.', 'Je rappelle base main gauche piste {r}, Bengal.',
    'Kutaisi, Bengal, base main gauche piste {r}.', 'Bengal, rappelez finale piste {r}.', 'Je rappelle finale piste {r}, Bengal.',
    'Kutaisi, Bengal, finale piste {r}.', 'Bengal, piste {r}, autorisé atterrissage, vent', "Piste {r}, j'atterris, Bengal.",
  ]
  const itsWords = (log: LiveSession['log'] | Session['log']) => log.filter((x) => x.text.includes('Bengal'))
  const inOrder = (log: LiveSession['log'] | Session['log'], runway: string) => {
    const words = itsWords(log)
    const from = words[0]!.text.endsWith('airborne.') ? TAKEN_OFF : []
    return words.map((x, i) => x.text.startsWith(([...from, ...CIRCUIT][i] ?? 'nothing').replaceAll('{r}', runway))).slice(from.length)
  }
  /** Is it where it says? */
  function told(s: Scenario, x: Pick<LiveSession, 'detours'>, { text, t }: { text: string; t: number }) {
    const { along, out } = firstAt(s, { flight: { t }, detours: x.detours })
    if (text.includes('Bengal, vent arrière main')) return Math.abs(out - (s.theirs ?? s).spacingM) < 200
    if (text.includes('Bengal, base main')) return along < -3000 && out > 500 && out < (s.theirs ?? s).spacingM
    return !text.includes('Bengal, finale') || (along < 0 && Math.abs(out) < 300)
  }
  const late: Record<string, number>[] = [{}, { all: 8 }, { contact: 25, 'lead-contact': 25, 'lead-check-in': 15 }]
  it.each(cases)('$plane, runway $runway, $wingmen wingmen, behind a $theirs: it is in the circuit from the beginning, and says where it is', ({ plane, runway, wingmen, theirs }) => {
    const s = flight({ wingmen, theirs }, { plane, runway })
    const slow = late[(planes.indexOf(plane) + wingmen) % late.length]
    expect(startLive(s).log).toEqual([])
    const flights = [flyPerfectly(s), flyCase(s, { contact: 'point' }, undefined, slow)]
    for (const x of flights) {
      expect(x.phase).toBe('finished')
      expect(othersAt(s, 0, x.detours)).toHaveLength(1)
      expect(inOrder(x.log, runway)).toEqual(CIRCUIT.map(() => true))
      for (const said of itsWords(x.log)) expect(told(s, x, said), said.text).toBe(true)
      const there = x.log.find((l) => l.who === 'pilot' && l.text.includes("point d'attente piste") && !l.text.includes('roule'))!.t
      expect(itsWords(x.log).filter((l) => l.t < there).length).toBeGreaterThanOrEqual(6)
      // It never makes the pilot wait for long, nor has it landed before them.
      expect(x.log.find((l) => l.text.includes('Bengal, finale'))!.t - there).toBeLessThan(60)
    }
  })
  it.each(planes.flatMap((theirs) => (['07', '25'] as const).map((runway) => ({ theirs, runway }))))('a $theirs, runway $runway: it flies the same whether the pilot is fast or slow, along the usual circuit', ({ theirs, runway }) => {
    for (const wingmen of [0, 3] as const) {
      const s = flight({ wingmen, theirs }, { runway })
      const flown = ([{}, { all: 12 }, { all: 25, contact: 55 }] as Record<string, number>[]).map((lateS) => flyCase(s, { contact: 'point' }, undefined, lateS))
      const detours = flown[0]!.detours.filter((x) => x.callsign === 'Bengal')
      for (const x of flown) expect(x.detours.filter((y) => y.callsign === 'Bengal')).toEqual(detours)
      const { spacingM } = s.theirs ?? s
      for (let t = 0; t < flown[0]!.flight.t; t += 5) {
        const { along, out } = firstAt(s, { flight: { t }, detours })
        // Between the turns of the usual circuit: its final is about 4 NM long.
        expect(along, `${t}`).toBeGreaterThan(-8000)
        expect(out, `${t}`).toBeLessThan(spacingM + 400)
      }
    }
  })
  it('leaves a silence after the pilot, and cuts no exchange', () => {
    for (const wingmen of [0, 3] as const) for (const lateS of late) {
      const s = flight({ wingmen })
      const { log } = flyCase(s, { contact: 'point' }, undefined, lateS)
      for (const call of [0, 3]) {
        const at = log.findIndex((x) => x === itsWords(log)[call])
        expect(log.slice(at, at + 3)).toEqual(itsWords(log).slice(call, call + 3))
        const before = log[at - 1]
        if (before) expect(log[at]!.t - before.t).toBeGreaterThanOrEqual(SENTENCE_S + 2.9)
        // The tower has nothing to say to the pilot before the next message of the pilot.
        const next = log.slice(at + 3).find((x) => !x.text.includes('Bengal') && x.who !== 'other')
        expect(next?.who).toBe('pilot')
      }
    }
  })
  it('a pilot who takes far too long finds the runway free, and leaves like any other', () => {
    for (const wingmen of [0, 1, 3] as const) {
      const step = wingmen ? 'lead-holding-point-behind' : 'holding-point-behind'
      const s = flight({ wingmen })
      const x = flyCase(s, { contact: 'point' }, undefined, { all: 0, contact: 55, 'lead-contact': 55, 'lead-check-in': 55, [step]: 118 })
      expect(x.phase).toBe('finished')
      const texts = x.log.map((l) => l.text)
      expect(inOrder(x.log, '07').slice(0, 9)).toEqual(CIRCUIT.map(() => true))
      expect(texts.some((t) => t.includes('maintenez avant'))).toBe(false)
      const cleared = x.log.find((l) => l.who === 'tower' && l.text.startsWith('Archer, alignez-vous'))!
      expect(firstHas(s, 'firstClear', cleared.t, x.detours)).toBe(true)
    }
  })

  it('never has the callsign of the pilot, even in a lesson', () => {
    const s = flight({ callsign: { name: 'Bengal' } })
    expect(s.callsign.short).toBe('Bengal')
    expect(s.first!.short).not.toBe('Bengal')
    // Its type goes with its name.
    expect((s.theirs ?? s).aircraft.id).toBe(callsigns.value.names.find((x) => x.short === s.first!.short)!.aircraft)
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
      expect((s.theirs ?? s).aircraft.id).toBe(callsigns.value.names.find((x) => x.short === s.first!.short)!.aircraft)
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
