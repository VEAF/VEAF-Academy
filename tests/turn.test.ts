import { describe, expect, it } from 'vitest'
import { soundOf } from '../src/audio/lines'
import { liveFilm, retryIndex, type Moment } from '../src/exercise/history'
import { compose, dueIntent, flyLiveOn, labels, lineNow, lineOver, readyToTalk, rightMessage, sentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { everyRunway, loadScenario, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import { flyPerfectly } from '../src/exercise/reference'
import { othersAt, turnNow, turnProblem } from '../src/exercise/traffic'
import { legNow, offeredTurns, toGo, turnsBehind, type Leg } from '../src/exercise/turn'
import type { FlightState } from '../src/sim/flight'
import { fromAxis } from '../src/sim/geo'

const ninja = { short: 'Ninja', spoken: 'Ninja' }
const BEHIND_NINJA = 'numéro 2 derrière Ninja'

function flight(runway: string, call: number | undefined, other: Partial<Flight> = {}, before = 15): Scenario {
  const { deg } = runwayDirections(loadScenario('auto-information').airfield).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  const others = call === undefined ? [] : [{ callsign: ninja, before: { call, s: before } }]
  return loadScenario('auto-information', conditions, { start: 'parking', weatherKnown: true, others, callsign: { name: 'Archer' }, ...other })
}
const stepOf = (s: Scenario, x: LiveSession) => s.exercise.steps[x.route[x.stepIndex]!]!.id

/** Flies laps, always right, up to the end of this many calls on the downwind leg. */
function fly(s: Scenario, laps: number, visit: (x: LiveSession) => void, plan: Record<string, string> = {}): LiveSession {
  let x = startLive(s)
  let n = 0
  while (x.phase === 'flying' && x.flight.t < 3000) {
    visit(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const line = lineNow(s, x)
      if (line.turn === true) n++
      x = speak(s, x, x.lineIndex, rightMessage(s, line, dueIntent(s, x) === 'delay' ? 'delay' : (plan[stepOf(s, x)] ?? (stepOf(s, x) === 'arrival' ? 'downwind' : n < laps ? 'touch' : 'stop')), turnNow(s, line, x.flight, x.detours)))
    } else x = tickLive(s, x)
  }
  return x
}

/** When this aircraft first touches the runway after this second. */
function touches(times: { t: number; onGround: boolean }[], after: number): number {
  const from = times.findIndex((x) => x.t > after && !x.onGround)
  return times.slice(from).find((x) => x.onGround)?.t ?? Infinity
}

/** The other aircraft anywhere in its lap when the flight begins. */
const ALL = ['07', '25'].flatMap((runway) => [0, 1, 2].flatMap((call) => [15, 35, 55, 75, 95, 115, 135].map((before) => [runway, call, before] as const)))
const STARTS: Partial<Flight>[] = [{}, { start: 'arrival', from: 'south' }]

describe('the place in the circuit', () => {
  it.each(['07', '25'])('runway %s: says who really lands first, when they are on the same leg or on the next one, for the pilot and for the other one', (inUse) => {
    const seen = { pilotBehind: 0, pilotAhead: 0, otherBehind: 0, otherAhead: 0 }
    for (const [runway, call, before] of ALL.filter(([x]) => x === inUse)) for (const start of STARTS) {
      const s = flight(runway, call, start, before)
      const mine: { t: number; onGround: boolean }[] = []
      const theirs: { t: number; onGround: boolean }[] = []
      const legs: { t: number; pilot?: Leg; other?: Leg }[] = []
      let second = -1
      const x = fly(s, 2, ({ flight: f, detours }) => {
        if (Math.floor(f.t) === second) return
        second = Math.floor(f.t)
        mine.push({ t: f.t, onGround: f.onGround })
        const it = othersAt(s, f.t, detours)[0]!.flight
        theirs.push({ t: f.t, onGround: it.onGround })
        legs.push({ t: f.t, pilot: legNow(s, f), other: legNow(s, it) })
      })
      expect(x.faults).toEqual([])
      for (const { who, text, t } of x.log.filter((l) => /, (début de )?vent arrière|, base/.test(l.text))) {
        const [me, them] = who === 'pilot' ? [mine, theirs] : [theirs, mine]
        // The end of the flight, or an aircraft that has not taken off yet: nothing to compare.
        if (touches(me, t) === Infinity || touches(them, t) === Infinity || !mine.some((m) => m.t < t && !m.onGround)) continue
        // On the ground at this very second: the order changes.
        if (them.some((m) => Math.abs(m.t - t) < 2 && m.onGround)) continue
        const near = legs.filter((l) => Math.abs(l.t - t) < 2).map((l) => l[who === 'pilot' ? 'other' : 'pilot'])
        // The other one changes legs at this very second.
        if (new Set(near).size > 1) continue
        const close = near[0] === 'base' || near[0] === (text.includes(', base') ? 'final' : 'downwind')
        const behind = close && touches(them, t) < touches(me, t)
        const name = who === 'pilot' ? 'Ninja' : 'Archer'
        const place = text.includes(', base') ? 'numéro 2' : `numéro 2 derrière ${name}`
        expect(text.endsWith(`, ${place}.`), `${runway} ${call} ${t} ${text}`).toBe(behind)
        seen[`${who === 'pilot' ? 'pilot' : 'other'}${behind ? 'Behind' : 'Ahead'}`]++
      }
    }
    // Both orders have been seen, for both.
    for (const [order, n] of Object.entries(seen)) expect(n, `${order} ${JSON.stringify(seen)}`).toBeGreaterThan(0)
  }, 30_000)

  /** Is only one answer right? */
  const sure = (s: Scenario, x: LiveSession) => [undefined, BEHIND_NINJA].filter((turn) => turnProblem(s, lineNow(s, x), x.flight, turn, x.detours)).length === 1

  /** The pilot at their call on the downwind leg. */
  function atDownwind(like: (turn?: string) => boolean): { s: Scenario; x: LiveSession } {
    for (const [runway, call, before] of ALL.flatMap(([r, c, b]) => [0, 5, 10, 15].map((more) => [r, c, b + more] as const)).toSorted((a, b) => b[1] - a[1])) {
      const s = flight(runway, call, {}, before)
      let found: LiveSession | undefined
      fly(s, 2, (x) => {
        if (!found && !x.onAir && x.openSinceT !== undefined && stepOf(s, x) === 'downwind' && like(turnNow(s, lineNow(s, x), x.flight, x.detours)) && sure(s, x)) found = x
      })
      if (found) return { s, x: found }
    }
    throw new Error('Never seen')
  }
  const say = (s: Scenario, x: LiveSession, end: string) =>
    speak(s, x, x.lineIndex, sentences(s, lineNow(s, x)).find((m) => m.text.endsWith(`, ${end}.`) && m.text.includes(`vent arrière main ${s.runway === '07' ? 'droite' : 'gauche'} piste ${s.runway},`))!)

  it('is due behind another aircraft, and its lack is explained', () => {
    const { s, x } = atDownwind((turn) => turn === BEHIND_NINJA)
    for (const intent of ['pour un complet', 'pour un toucher']) {
      expect(say(s, x, `${intent}, ${BEHIND_NINJA}`)).toMatchObject({ faults: [], onAir: { passed: true } })
      const { faults, onAir } = say(s, x, intent)
      expect(onAir!.passed).toBe(false)
      expect(faults).toMatchObject([{ kind: 'wrong', turn: BEHIND_NINJA }])
      expect(faults[0]!.message!.problems!.whys).toEqual([`Un avion est devant vous dans le circuit. Il fallait finir par «\u00a0${BEHIND_NINJA}\u00a0».`])
    }
    const someoneElse = offeredTurns(s, lineNow(s, x))[1]!
    expect(say(s, x, `pour un complet, ${someoneElse}`).faults[0]!.message!.problems!.whys[0]).toContain("Ce n'est pas votre place")
  })
  it('is wrong ahead of the other aircraft, or alone', () => {
    // The same pilot, with the other aircraft elsewhere in its lap.
    const x = { ...atDownwind((turn) => turn === BEHIND_NINJA).x, detours: [] }
    const s = ALL.filter(([runway]) => runway === '07').map(([runway, call, before]) => flight(runway, call, {}, before))
      .find((other) => turnNow(other, lineNow(other, x), x.flight) === undefined && sure(other, x))!
    expect(say(s, x, 'pour un complet')).toMatchObject({ faults: [], onAir: { passed: true } })
    expect(say(s, x, `pour un complet, ${BEHIND_NINJA}`).faults[0]!.message!.problems!.whys[0]).toContain("Personne n'est juste devant vous")
    const alone = flight('07', undefined)
    let at: LiveSession | undefined
    fly(alone, 1, (now) => { if (!at && stepOf(alone, now) === 'downwind' && now.openSinceT !== undefined) at = now })
    const [first] = offeredTurns(alone, lineNow(alone, at!))
    expect(say(alone, at!, `pour un complet, ${first}`).faults).toMatchObject([{ kind: 'wrong' }])
    expect(say(alone, at!, 'pour un complet').faults).toEqual([])
  })
  it('is composed with labels too, with the situation or at the end, and only once', () => {
    const { s, x } = atDownwind((turn) => turn === BEHIND_NINJA)
    const line = lineNow(s, x)
    const words = labels(s, line).slice(0, 4)
    expect(labels(s, line).length).toBeLessThan(10)
    expect(speak(s, x, x.lineIndex, compose(s, line, [...words, BEHIND_NINJA]))).toMatchObject({ faults: [], onAir: { passed: true } })
    expect(compose(s, line, [...words.slice(0, 3), BEHIND_NINJA, words[3]!]).problems).toBeUndefined()
    expect(compose(s, line, [words[0]!, BEHIND_NINJA, ...words.slice(1)]).problems).toMatchObject({ order: true, misplaced: { first: 'self', then: 'situation' } })
    expect(compose(s, line, [...words, ...offeredTurns(s, line)]).problems?.whys).toHaveLength(1)
    expect(speak(s, x, x.lineIndex, compose(s, line, words)).faults).toMatchObject([{ kind: 'wrong' }])
  })
  it('offers the same list wherever the other aircraft is', () => {
    const line = (s: Scenario) => s.texts.steps.downwind!.radio!.find((x) => x.who === 'pilot')!
    // The list only knows who is there, not where: alone, somebody who does not exist is offered in the same way.
    const [busy, alone] = [flight('07', 0), flight('07', undefined)]
    const shape = (s: Scenario) => sentences(s, line(s)).map((m) => m.text.replace(/derrière .*/, 'derrière somebody'))
    expect(shape(alone)).toEqual(shape(busy))
    expect(shape(busy).length).toBeLessThan(10)
  })
  it('does not ask for a number on the downwind leg because of an aircraft on the final, but accepts it', () => {
    const s = flight('07', 0)
    const line = s.texts.steps.downwind!.radio!.find((x) => x.who === 'pilot')!
    let touch = 0
    for (let t = 1; !touch; t += 0.5) if (!othersAt(s, t - 0.5)[0]!.flight.onGround && othersAt(s, t)[0]!.flight.onGround) touch = t
    // On the downwind leg, abeam the middle of the runway.
    const at = (t: number): FlightState => ({
      ...othersAt(s, t)[0]!.flight, t, ...fromAxis(s.world.runway, 1000, s.spacingM * s.circuitSign), headingDeg: s.world.runway.deg + 180,
      altitudeFt: s.patternAltitudeFt, onGround: false, speedKt: 200,
    })
    const accepted = (t: number) => [undefined, BEHIND_NINJA].filter((x) => !turnProblem(s, line, at(t), x))
    expect(turnNow(s, line, at(touch - 1))).toBeUndefined()
    let rollOut = touch - 1
    while (legNow(s, othersAt(s, rollOut)[0]!.flight) === 'final') rollOut--
    expect(turnNow(s, line, at(rollOut))).toBe(BEHIND_NINJA)
    // It leaves the base leg while the pilot prepares their words: both, then only without a mistake if it is known.
    expect(accepted(rollOut - 15)).toEqual([BEHIND_NINJA])
    for (const t of [rollOut - 5, rollOut + 15, rollOut + 30, touch - 5]) expect(accepted(t), `${t - rollOut}`).toEqual([undefined, BEHIND_NINJA])
    expect(accepted(touch + 15)).toEqual([undefined, BEHIND_NINJA])
    expect(accepted(touch + 25)).toEqual([undefined])
    expect(turnProblem(s, line, at(touch + 1), 'numéro 2 derrière Nitro')).toBeDefined()
  })

  const s = flight('07', undefined)
  const at = (along: number, out: number, turned: number, more: Partial<FlightState> = {}): FlightState => ({
    ...fromAxis(s.world.runway, along, out * s.circuitSign), t: 0, altitudeFt: s.patternAltitudeFt, headingDeg: s.world.runway.deg + turned * s.circuitSign,
    speedKt: 200, verticalFpm: 0, flapsDeg: 0, gearDown: true, speedBrake: 0, onGround: false, ...more,
  })
  it('counts every aircraft ahead, and names the one just in front', () => {
    const me = at(3000, s.spacingM, 180)
    const others = [
      { callsign: 'Nickel', flight: at(-3000, 0, 0, { altitudeFt: 700 }) },
      { callsign: 'Ninja', flight: at(-s.spacingM, 3000, 270) },
      { callsign: 'Nitro', flight: at(5000, s.spacingM, 180) },
    ]
    expect(turnsBehind(s, { turn: true }, me, others)).toEqual(['numéro 2 derrière Ninja'])
    expect(turnsBehind(s, { turn: true }, me, others, 0, true)).toEqual(['numéro 3 derrière Ninja'])
    expect(turnsBehind(s, { turn: true }, me, others.slice(0, 1))).toEqual([])
    expect(turnsBehind(s, { turn: true }, at(6000, s.spacingM, 180), others.slice(2))).toEqual(['numéro 2 derrière Nitro'])
    expect(turnsBehind(s, { turn: true }, me, others.slice(2))).toEqual([])
    expect(turnsBehind(s, { turn: 'short' }, at(-s.spacingM, 5000, 270), others)).toEqual(['numéro 3', 'numéro 3 derrière Ninja'])
  })
  it('is said again on the base leg: the number is enough, and nothing after the touch', () => {
    const s = flight('07', 0)
    const line = s.texts.steps.base!.radio!.find((x) => x.who === 'pilot')!
    let touch = 0
    for (let t = 1; !touch; t += 0.5) if (!othersAt(s, t - 0.5)[0]!.flight.onGround && othersAt(s, t)[0]!.flight.onGround) touch = t
    const here = (t: number) => ({ ...at(-s.spacingM, s.spacingM * 0.8, 270), t })
    const claims = [undefined, 'numéro 2', BEHIND_NINJA]
    const accepted = (t: number) => claims.filter((x) => !turnProblem(s, line, here(t), x))
    expect(accepted(touch - 15)).toEqual(['numéro 2', BEHIND_NINJA])
    expect(accepted(touch + 15)).toEqual(claims)
    expect(accepted(touch + 25)).toEqual([undefined])
    expect(turnProblem(s, line, here(touch - 15))).toContain('numéro 2')
    expect(turnProblem(s, line, here(touch - 15), 'numéro 2 derrière Nitro')).toContain("Ce n'est pas votre place")
    expect(sentences(s, line).filter((x) => x.turn).map((x) => x.turn)).toContain('numéro 2')
    // Nothing on the final.
    expect(s.texts.steps.final!.radio!.some((x) => x.who === 'pilot' && x.turn)).toBe(false)
  })
  it.each(everyRunway('auto-information'))('counts metres that only go down, in the turns too, with any wind, runway $runway', ({ conditions }) => {
    for (const off of [-40, 0, 40]) for (const kt of [5, 15]) for (const start of ['parking', 'arrival'] as const) {
      const wind = { fromDeg: (conditions!.wind.fromDeg + off + 360) % 360, kt }
      const s = loadScenario('auto-information', { ...conditions!, wind }, { start, from: 'south', weatherKnown: true, others: [] })
      let last: { t: number; m: number } | undefined
      let least = Infinity
      flyLiveOn(s, startLive(s), ({ flight: f }) => {
        const m = toGo(s, f)
        // What is flown in a tenth of a second is about 10 m: more would be a jump.
        if (m !== undefined && last && f.t > last.t) {
          expect(m, `${s.runway} ${off} ${kt} ${start} ${f.t}`).toBeLessThanOrEqual(last.m + 0.2)
          expect(last.m - m, `${s.runway} ${off} ${kt} ${start} ${f.t}`).toBeLessThan((f.t - last.t) * 130)
        }
        if (m !== undefined) [last, least] = [{ t: f.t, m }, Math.min(least, m)]
      })
      expect(least).toBeLessThan(500)
    }
  })
  it('does not ask for a number on the base leg because of an aircraft that follows', () => {
    // 0.5 to 1 NM behind: less than what an aircraft flies past the corner in its turn. Without a rule between them, as it was then.
    for (const runway of ['07', '25']) for (const m of [900, 1300, 1900]) {
      const s = flight(runway, undefined)
      const line = s.texts.steps.base!.radio!.find((x) => x.who === 'pilot')!
      const track: FlightState[] = []
      flyLiveOn(s, startLive(s), ({ flight: f }) => track.push(f))
      let seconds = 0
      track.forEach((me) => {
        if (legNow(s, me) !== 'base' && !(legNow(s, me) === 'downwind' && toGo(s, me)! < 2.1 * s.spacingM)) return
        const behind = track.findLast((x) => x.t < me.t && Math.hypot(x.x - me.x, x.y - me.y) >= m)!
        expect(turnsBehind(s, line, me, [{ callsign: 'Ninja', flight: behind }]), `${runway} ${m} ${me.t}`).toEqual([])
        if (legNow(s, me) === 'base') expect(turnsBehind(s, line, behind, [{ callsign: 'Archer 3', flight: me }])[0], `${runway} ${m} ${me.t}`).toBe('numéro 2')
        seconds++
      })
      expect(seconds).toBeGreaterThan(400)
    }
  })
  it('follows nobody who is out of the circuit, or done with the runway', () => {
    const none = {
      'on the runway': at(500, 0, 0, { onGround: true }), climbing: at(1500, 0, 0, { verticalFpm: 3000 }), crosswind: at(6000, 3000, 90),
      overhead: at(-3000, 0, 0, { altitudeFt: s.patternAltitudeFt + 2000 }), 'far on the axis': at(-20_000, 0, 0), leaving: at(12_000, 0, 0, { altitudeFt: 2000 }),
      'wide turn': at(1000, s.spacingM, 180, { altitudeFt: s.patternAltitudeFt + 2000 }),
    }
    for (const [name, x] of Object.entries(none)) expect(toGo(s, x), name).toBeUndefined()
    expect(toGo(s, at(200, 0, 0, { verticalFpm: -500 }))).toBe(0)
  })
})

describe('the words of the other aircraft', () => {
  it('depend on the pilot, and stay the same for the same past', () => {
    const s = flight('07', 0, {}, 90)
    let film: Moment<LiveSession>[] = []
    const end = fly(s, 3, (x) => (film = liveFilm.record(film, x)))
    const spoken = end.log.filter((x) => x.who === 'other' && x.text.endsWith('numéro 2 derrière Archer.'))
    expect(spoken.length).toBeGreaterThan(0)
    const { t, text } = spoken[0]!
    // Back before it: the same flight says the same words. The time bar shows them too.
    const back = liveFilm.resumeFrom(film, retryIndex(film, t - 1)).at(-1)!.session
    let again = back
    while (!again.log.some((x) => x.t >= t - 1 && x.who === 'other')) again = again.onAir ? lineOver(s, again) : tickLive(s, again)
    expect(again.log.at(-1)).toMatchObject({ who: 'other', text })
    expect(film.findLast((m) => m.session.flight.t <= t + 2)!.session.log.at(-1)!.text).toBe(text)
  })
  it('never name a pilot on the ground, leaving, or arriving', () => {
    for (const runway of ['07', '25']) for (const start of ['parking', 'arrival'] as const) {
      const s = flight(runway, 1, { start, ...(start === 'arrival' && { from: 'south' }) })
      let x = startLive(s)
      while (x.phase === 'flying' && x.flight.t < 900) {
        const step = stepOf(s, x)
        if (['descend-downwind', 'crosswind', 'downwind'].includes(step)) break
        if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
        else if (step === 'airborne' && x.openSinceT !== undefined && x.intent !== 'leave') x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'leave'))
        else x = tickLive(s, x)
      }
      const calls = x.log.filter((l) => l.who === 'other')
      expect(calls.length).toBeGreaterThan(2)
      expect(calls.filter((l) => l.text.includes('numéro'))).toEqual([])
    }
  })
  it('are put together from pieces, with the callsign of the pilot', () => {
    const s = flight('07', 0)
    const heard = soundOf(s, { who: 'other', text: 'Kobuleti, Ninja, vent arrière main droite piste 07, pour un toucher, numéro 2 derrière Archer.' })
    expect('parts' in heard && heard.parts.map((x) => [x.who, x.text.replace(/\.$/, '')])).toEqual(
      ['Kobuleti', 'Ninja', 'Vent arrière main droite piste 07, pour un toucher', 'Numéro 2 derrière', 'Archer'].map((x) => ['other', x]),
    )
  })
  it('are heard in the step-by-step mode too', () => {
    const s = flight('25', 1)
    const end = flyPerfectly(s)
    expect(end.log.filter((x) => x.callsign === 'Ninja').length).toBeGreaterThan(4)
    expect(end.log.filter((x) => x.who === 'pilot').length).toBeGreaterThan(4)
    expect(end.log.map((x) => x.t)).toEqual(end.log.map((x) => x.t).toSorted((a, b) => a - b))
    expect(flyLiveOn(s, startLive(s)).faults).toEqual([])
  })
})
