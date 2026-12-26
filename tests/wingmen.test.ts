import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { directions } from '../src/exercise/arrival'
import { MOST_CHOICES, mostLabels, offeredAt } from '../src/exercise/direction'
import { compose, dueIntent, flyLiveOn, isRefused, labels, lineNow, lineOver, nextMessage, readyToTalk, rightMessage, rightMessages, script, sentences, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { HOLDING_POINT_M, breakBankDeg, callsignOf, inCircuit, loadScenario, newFlight, places, runwayDirections, startState, wingmenOf, wordsOf, type Flight, type Scenario } from '../src/exercise/scenario'
import { reached } from '../src/exercise/events'
import { giveOrders } from '../src/exercise/orders'
import { intentsOf, stepAfter } from '../src/exercise/route'
import * as steps from '../src/exercise/session'
import { replyName } from '../src/exercise/slips'
import { lappingAt, turnNow } from '../src/exercise/traffic'
import { toGo } from '../src/exercise/turn'
import { flyWing, wingCallsign, wingDone, type Wingman } from '../src/exercise/wingmen'
import { heightFt, step as fly, TOUCHDOWN_M, warnings } from '../src/sim/flight'
import { FT_TO_M, fromAxis, inside, NM_TO_M, onAxis, turnTo } from '../src/sim/geo'

const ID = 'auto-information'
const field = loadScenario(ID).airfield
const nobody: Flight['others'] = []
const ninja = (call = 0, s = 10): Flight['others'] => [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s } }]

function flight(runway: string, other: Partial<Flight> = {}, kt = 15, off = 0): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario(ID, { wind: { fromDeg: (Math.round(deg) + off + 360) % 360, kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', from: 'south', weatherKnown: true, others: nobody, wingmen: 3, ...other })
}
const idOf = (s: Scenario, x: { route: readonly number[]; stepIndex: number }) => s.exercise.steps[x.route[x.stepIndex]!]!.id
const ids = (s: Scenario, x: { route: readonly number[] }) => x.route.map((i) => s.exercise.steps[i]!.id)
const raw = (s: Scenario, step: string) => s.texts.steps[step]!.radio![0] as PilotLine
const BREAK = ['join-initial', 'lead-initial', 'break', 'short-downwind', 'last-turn', 'short-turn', 'lead-out', 'runway-clear', 'taxi-back', 'parked']
const ALONE = ['join-initial', 'initial', 'break', 'short-downwind', 'last-turn', 'short-turn', 'roll-out', 'taxi-back', 'parked']

/** Flies in real time without a mistake. `way`: how the leader joins the circuit. */
function flyLive(s: Scenario, way: string, visit?: (x: LiveSession) => void, entry = 'Black Sea'): LiveSession {
  let x = startLive(s)
  while (x.phase === 'flying') {
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const step = idOf(s, { route, stepIndex: script(s, route)[x.lineIndex]!.stepIndex })
      const now = lineNow(s, x)
      const intent = dueIntent(s, x) === 'delay' ? 'delay' : step === 'entry-point' ? entry : ['arrival', 'to-point'].includes(step) ? way : step === 'overhead' ? 'break' : 'stop'
      x = speak(s, x, x.lineIndex, rightMessage(s, now, intent, turnNow(s, now, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
  }
  return x
}

/** Looks at every aircraft of the flight all along: when each one lands, and how far behind the one before it. */
function watch(s: Scenario) {
  const landed = new Map<number, number>()
  const gapsFt: number[] = []
  let closest = Infinity
  const visit = ({ flight, wing }: { flight: LiveSession['flight']; wing: readonly Wingman[] }) => {
    const all = [{ n: 1, flight }, ...wing]
    all.forEach((a, i) => {
      expect(warnings(a.flight, s.world.performance)).toEqual([])
      if (a.flight.onGround && !landed.has(a.n)) {
        landed.set(a.n, a.flight.t)
        const before = all.find((x) => x.n === a.n - 1)
        if (before) gapsFt.push((inCircuit(s, before.flight).along - inCircuit(s, a.flight).along) / FT_TO_M)
      }
      for (const b of all.slice(i + 1)) if (!a.flight.onGround && !b.flight.onGround) closest = Math.min(closest, Math.hypot(a.flight.x - b.flight.x, a.flight.y - b.flight.y))
    })
  }
  return { visit, landed, gapsFt, closest: () => closest }
}

describe('a break', () => {
  const flights = (['07', '25'] as const).flatMap((runway) => ([1, 3] as const).flatMap((wingmen) => directions.map((from, i) => [runway, wingmen, from, [5, 8, 12, 15][i]!] as const)))
  it.each(flights)('runway %s, %i wingmen, from the %s, %i kt: everybody turns alone, lands with enough room, and calls', (runway, wingmen, from, kt) => {
    const s = flight(runway, { wingmen, from }, kt)
    const seen = watch(s)
    let broken = false
    const end = flyLive(s, 'break', (x) => {
      seen.visit(x)
      broken ||= x.log.some((l) => l.text.endsWith(' break.'))
      if (broken) for (const { x: east, y: north } of [x.flight, ...x.wing.map((w) => w.flight)]) expect(inside(s.zone!.corners, { x: east, y: north })).toBe(true)
    })
    expect(end.faults).toEqual([])
    expect(ids(s, end)).toEqual(['arrival', ...BREAK])
    expect([...seen.landed.keys()]).toEqual([1, 2, 3, 4].slice(0, wingmen + 1))
    // AFMAN 11-2A-10C, volume 3, § 3.22.1.
    for (const ft of seen.gapsFt) expect(ft).toBeGreaterThanOrEqual(3000)
    expect(seen.closest()).toBeGreaterThan(60)
    expect(wingDone(end.wing)).toBe(true)
    // What everybody says, in this order.
    const side = runway === '07' ? 'droite' : 'gauche'
    const names = ['Archer leader', 'Archer 2', 'Archer 3', 'Archer 4'].slice(0, wingmen + 1)
    expect(end.log.map((x) => x.text).slice(1)).toEqual([
      `Kobuleti, Archer, initial ${runway}, pour un break main ${side}.`,
      ...names.map((x) => `${x}, break.`),
      ...names.map((x) => `Kobuleti, ${x}, dernier virage et finale, piste ${runway}, complet.`),
      ...names.map((x) => `${/\d$/.exec(x)?.[0] ?? 'Leader'}, sorti.`),
      'Kobuleti, Archer, piste dégagée.',
      'Kobuleti, Archer, on roule pour le parking.',
      'Kobuleti, Archer, au parking, on coupe, on quitte la fréquence, au revoir.',
    ])
    expect(end.log[0]!.text).toMatch(new RegExp(`${wingmen === 1 ? 'deux' : 'quatre'} A-10 .*, on rappelle à l'initial ${runway} pour un break main ${side}\\.$`))
    // Time for each one to speak, on the common frequency. « Sorti » is for the flight only, on its own.
    const common = end.log.filter((x) => !x.flight)
    common.slice(1).forEach((x, i) => expect(x.t - common[i]!.t).toBeGreaterThanOrEqual(4 - 1e-6))
    expect(end.log.filter((x) => x.flight).map((x) => x.text)).toEqual(names.map((_, i) => `${i ? i + 1 : 'Leader'}, sorti.`))
  })
  it.each(['07', '25'])('runway %s: turns with the bank that the speed and the distance of the downwind leg give, level, then lands from a short final', (runway) => {
    for (const kt of [5, 10, 15]) {
      const s = flight(runway, { wingmen: 0 }, kt)
      expect(breakBankDeg(s.aircraft)).toBeGreaterThan(46)
      expect(breakBankDeg(s.aircraft)).toBeLessThan(48)
      let farthest = 0
      let level: { nm: number; ft: number } | undefined
      const end = flyLive(s, 'break', (x) => {
        const step = idOf(s, x)
        const { along, out } = inCircuit(s, x.flight)
        const ft = heightFt(x.flight, s.world)
        if (step === 'initial' || step === 'break') expect(Math.abs(x.flight.altitudeFt - 1500)).toBeLessThan(20)
        if (step === 'short-downwind' || step === 'last-turn') farthest = Math.max(farthest, out)
        if (step === 'short-turn') expect(x.orders.bankDeg).toBeUndefined()
        if (step === 'short-turn' && Math.abs(turnTo(s.world.runway.deg, x.flight.headingDeg)) < 5 && Math.abs(out) < 60) level ??= { nm: (TOUCHDOWN_M - along) / NM_TO_M, ft }
      })
      expect(ids(s, end)).toEqual(['arrival', ...ALONE])
      expect(end.faults).toEqual([])
      // 1.5 to 2 NM on the drawing of the VEAF, 1.7 here.
      expect(farthest / NM_TO_M).toBeGreaterThan(1.55)
      expect(farthest / NM_TO_M).toBeLessThan(1.75)
      // The turn begins with the threshold 45° behind. It ends on the usual slope, further than the 1 NM and 300 ft of the AFMAN.
      expect(level!.nm).toBeGreaterThan(1.25)
      expect(level!.nm).toBeLessThan(1.55)
      expect(Math.abs((Math.atan2(level!.ft * FT_TO_M, level!.nm * NM_TO_M) * 180) / Math.PI - 3)).toBeLessThan(0.2)
      // Alone, the runway is free as soon as the pilot is out of it.
      expect(end.log.slice(1).map((x) => x.text)).toEqual([
        `Kobuleti, Archer, initial ${runway}, pour un break main ${runway === '07' ? 'droite' : 'gauche'}.`,
        'Archer, break.',
        `Kobuleti, Archer, dernier virage et finale, piste ${runway}, complet.`,
        'Kobuleti, Archer, piste dégagée.',
        'Kobuleti, Archer, je roule pour le parking.',
        'Kobuleti, Archer, au parking, je coupe, je quitte la fréquence, au revoir.',
      ])
    }
  })
  it('is flown step by step in the same way, and a mistake brings the wingmen back too', () => {
    const s = flight('07')
    let x = steps.startSession(s)
    let tried = false
    while (x.phase !== 'finished') {
      if (x.phase === 'decision') {
        const step = s.exercise.steps[x.route[x.stepIndex]!]!
        if (step.id === 'break' && !tried) {
          tried = true
          const { wing } = x
          let wrong = steps.skipAhead(s, steps.chooseAction(s, x, 'wrong-side'))
          expect(wrong.wing).not.toEqual(wing)
          wrong = steps.backToDecision(wrong)
          expect(wrong.wing).toEqual(wing)
          x = wrong
        }
        x = steps.chooseAction(s, x, step.options.find((o) => o.correct)!.id)
      } else if (x.phase === 'radio') x = steps.messagePassed(s, x, idOf(s, x) === 'arrival' ? 'break' : undefined)
      else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
      else x = steps.tick(s, x)
      if (x.flight.t > 3000) throw new Error(`Never ends: ${idOf(s, x)}`)
    }
    expect(ids(s, x)).toEqual(['arrival', ...BREAK])
    expect(wingDone(x.wing)).toBe(true)
    expect(x.log.filter((l) => /^[234], sorti\.$/.test(l.text))).toHaveLength(3)
    // The leader says it for all, once the last one is out.
    const texts = x.log.map((l) => l.text)
    expect(texts.indexOf('Kobuleti, Archer, piste dégagée.')).toBeGreaterThan(texts.indexOf('4, sorti.'))
  })
  it.each([['07', 1], ['07', 3], ['25', 1], ['25', 3]] as const)('runway %s, %i wingmen: goes on while a mistake of the leader is shown in the last turn', (runway, wingmen) => {
    const s = flight(runway, { wingmen })
    let x = steps.startSession(s)
    while (x.phase !== 'decision' || idOf(s, x) !== 'last-turn') {
      if (x.phase === 'decision') x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
      else if (x.phase === 'radio') x = steps.messagePassed(s, x, idOf(s, x) === 'arrival' ? 'break' : undefined)
      else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
      else x = steps.tick(s, x)
    }
    for (const { id } of s.exercise.steps[x.route[x.stepIndex]!]!.options.filter((o) => !o.correct)) {
      const wrong = steps.skipAhead(s, steps.chooseAction(s, x, id))
      expect(wrong.phase).toBe('correction')
      expect(steps.backToDecision(wrong).wing).toEqual(x.wing)
    }
  })
  it('also comes after a reporting point, or from above the airfield', () => {
    const byPoint = flight('07', { points: true })
    expect(ids(byPoint, flyLive(byPoint, 'break'))).toEqual(['entry-point', 'to-point', ...BREAK])
    const above = flight('25')
    expect(ids(above, flyLive(above, 'overhead'))).toEqual(['arrival', 'overhead', 'leave-to-initial', ...BREAK.slice(1)])
  })
  it('leaves the flight time to form its echelon on the runway line, from every reporting point', () => {
    for (const [runway, entry] of [['07', 'Black Sea'], ['07', 'South'], ['25', 'East'], ['25', 'North-East']] as const) {
      const s = flight(runway, { points: true, from: 'west' }, 15)
      const seen = watch(s)
      const since: Record<string, number> = {}
      flyLive(s, 'break', (x) => {
        seen.visit(x)
        const step = idOf(s, x)
        since[step] ??= x.flight.t
        // Everybody on the side opposite to the turn.
        if (step === 'break' && x.wing.every((w) => w.phase === 'formation')) for (const w of x.wing) expect(inCircuit(s, w.flight).out).toBeLessThan(0)
      }, entry)
      expect(since.break! - since['lead-initial']!, `${runway} ${entry}`).toBeGreaterThan(30)
      expect(seen.closest(), `${runway} ${entry}`).toBeGreaterThan(50)
    }
  })
  it('is only for an aircraft that has the values of a break', () => {
    const s = flight('07')
    const plane = { ...s.aircraft, initialHeightFt: undefined }
    expect(wingmenOf(s.exercise, s.aircraft)).toEqual([1, 3])
    expect(wingmenOf(s.exercise, plane)).toEqual([])
  })
})

/** Flies like `flyLive`, up to this step, once it is `ready`. */
function flyTo(s: Scenario, step: string, ready: (x: LiveSession) => boolean = () => true, way = 'break'): LiveSession {
  let found: LiveSession | undefined
  try {
    flyLive(s, way, (x) => {
      if (idOf(s, x) !== step || x.onAir || !ready(x)) return
      found = x
      throw new Error('there')
    })
  } catch (e) {
    if (!found) throw e
  }
  return found!
}
/** The pilot says this now: the mistake, if it is one. */
function saying(s: Scenario, x: LiveSession, parts: string[]) {
  const after = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), parts))
  return after.faults.at(-1)
}

describe('the silence and the runway of a flight', () => {
  it('has no call between the break and the last turn', () => {
    for (const wingmen of [0, 3] as const) {
      const s = flight('07', { wingmen })
      const x = flyTo(s, 'short-downwind')
      const who = wingmen ? 'Archer leader' : 'Archer'
      const said = saying(s, x, ['Kobuleti', who, 'vent arrière'])
      expect(['early', 'wrong']).toContain(said?.kind)
      const line = s.texts.steps['last-turn']!.radio![0] as PilotLine
      expect(line.when).toContain('Entre le break et le dernier virage, on ne dit rien')
      const wrong = sentences(s, line).filter((m) => /vent arrière|base/.test(m.text))
      expect(wrong.length).toBeGreaterThanOrEqual(2)
      for (const m of wrong) expect(m.problems!.whys[0]).toContain('Après un break')
    }
  })
  it('explains « piste dégagée » before the last wingman is out', () => {
    const s = flight('07')
    // Instead of « sorti ».
    const line = s.texts.steps['lead-out']!.radio![0] as PilotLine
    expect(sentences(s, line).find((m) => m.text.endsWith('piste dégagée.'))!.problems!.whys[0]).toContain('Vos ailiers sont encore en finale ou sur la piste')
    // After it, while they still land.
    const x = flyTo(s, 'runway-clear')
    const fault = saying(s, x, ['Kobuleti', 'Archer', 'piste dégagée'])
    expect(fault?.kind).toBe('early')
    expect((s.texts.steps['runway-clear']!.radio![0] as PilotLine).when).toContain('croirait la piste libre')
    // And the leader still has to say it, at the right time.
    const end = flyLive(s, 'break')
    expect(end.log.at(-3)!.text).toBe('Kobuleti, Archer, piste dégagée.')
  })
  it.each([0, 1, 3] as const)('may say « piste dégagée » and the taxi in one message, and is not asked for it again: %i wingmen', (wingmen) => {
    const s = flight('07', { wingmen })
    const taxi = `${wingmen ? 'on' : 'je'} roule pour le parking`
    const both = ['Kobuleti', 'Archer', 'piste dégagée', taxi]
    let x = flyTo(s, wingmen ? 'runway-clear' : 'roll-out', (y) => y.openSinceT !== undefined)
    // Too early for a flight, as long as somebody is on the runway.
    if (wingmen) expect(saying(s, flyTo(s, 'runway-clear'), both)?.kind).toBe('early')
    x = speak(s, x, x.lineIndex, compose(s, lineNow(s, x), both))
    expect(x.log.at(-1)).toMatchObject({ text: `Kobuleti, Archer, piste dégagée, ${taxi}.`, passed: true })
    x = flyLiveOn(s, x)
    expect(ids(s, x).slice(-2)).toEqual(['taxi-on', 'parked'])
    expect(x.log.filter((l) => l.text.includes('pour le parking'))).toHaveLength(1)
    expect(x.faults).toEqual([])
    expect(reached(s, x.flight, x.orders, 'parked') && wingDone(x.wing)).toBe(true)
  })
  it.each([['07', 1, 'downwind'], ['07', 1, 'break'], ['25', 3, 'break']] as const)('leaves by the last exit, waits past the holding point, then taxies together: runway %s, %i wingmen, %s', (runway, wingmen, way) => {
    const s = flight(runway, { wingmen })
    const { otherEnd } = places(s)
    const exit = inCircuit(s, otherEnd).along
    const stopped = new Map<number, { out: number; deg: number }>()
    let movedAt = 0
    let clearAt = 0
    let closest = Infinity
    const end = flyLive(s, way, ({ flight: f, wing, route }) => {
      const all = [{ n: 1, flight: f }, ...wing]
      expect(wing.some((w) => w.phase === 'goAround')).toBe(false)
      all.forEach((a, i) => {
        const { along, out } = inCircuit(s, a.flight)
        // Nobody leaves the runway before its end.
        if (a.flight.onGround && Math.abs(out) > 40 && !['taxi-back', 'parked'].includes(ids(s, { route }).at(-1)!)) expect(along).toBeGreaterThan(exit - 250)
        for (const b of all.slice(i + 1)) if (a.flight.onGround && b.flight.onGround) closest = Math.min(closest, Math.hypot(a.flight.x - b.flight.x, a.flight.y - b.flight.y))
      })
      // On the taxiway, in order towards the parking.
      const queue = all.filter((x) => x.flight.onGround).map((x) => inCircuit(s, x.flight)).filter((x) => Math.abs(x.out) > 140 && x.along < exit - 60).map((x) => x.along)
      expect(queue).toEqual(queue.toSorted((a, b) => a - b))
      if (!movedAt) for (const { n, flight: x } of all) if (x.speedKt < 0.5) stopped.set(n, { out: Math.abs(inCircuit(s, x).out), deg: turnTo(s.world.runway.deg, x.headingDeg) })
      if (wing.every((w) => w.phase !== 'formation' && w.flight.onGround && ['clear', 'taxi'].includes(w.phase))) clearAt ||= f.t
      if (stopped.has(1) && f.speedKt > 1) movedAt ||= f.t
    })
    expect(end.faults).toEqual([])
    // Nobody moves before they have all stopped on the exit, one behind the other, past the holding point.
    expect(stopped.size).toBe(wingmen + 1)
    for (const { out } of stopped.values()) expect(out).toBeGreaterThan(HOLDING_POINT_M)
    const outs = [...stopped].toSorted(([a], [b]) => a - b).map(([, x]) => x.out)
    for (const [i, out] of outs.slice(1).entries()) expect(Math.abs(outs[i]! - out - 26)).toBeLessThan(2)
    // At 45° to the exit, all on the same side: the blast goes past the end of the runway.
    for (const { deg } of stopped.values()) expect(Math.abs(deg - s.apronSign * 135)).toBeLessThan(2)
    expect(movedAt).toBeGreaterThan(clearAt)
    expect(closest).toBeGreaterThan(25)
  })
  it('goes on when the leader never says that the runway is free', () => {
    const s = flight('07', { wingmen: 1 })
    let x = flyTo(s, 'runway-clear')
    while (x.phase === 'flying' && x.flight.t < 3000) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
    expect(x.phase).toBe('finished')
    expect(x.faults.map((f) => f.kind)).toEqual(['late', 'late', 'late'])
  })
})

describe('the ordinary way in, with wingmen', () => {
  /** From one tip to the other. */
  const WINGSPAN_M = 17.5
  it.each([['07', 0], ['07', 40], ['07', -40], ['25', 0], ['25', 40], ['25', -40]] as const)('runway %s, wind %i° off: two aircraft land side by side, and only the leader talks before the ground', (runway, off) => {
    const s = flight(runway, { wingmen: 1 }, 15, off)
    const half = s.airfield.runway.value.widthM / 2
    const fromRight = Math.sign(turnTo(s.world.runway.deg, s.world.wind.fromDeg))
    const seen = watch(s)
    const end = flyLive(s, 'downwind', (x) => {
      seen.visit(x)
      const { phase, flight: him, orders } = x.wing[0]!
      if (!him.onGround) expect(phase).toBe('formation')
      const apart = Math.hypot(him.x - x.flight.x, him.y - x.flight.y)
      expect(apart).toBeGreaterThan(Math.abs(inCircuit(s, x.flight).out) > 60 ? 25 : 40)
      // Each one on its half, until the leader leaves the runway.
      if (!him.onGround || orders.lateral.mode === 'path' || x.orders.lateral.mode === 'path') return
      const mine = onAxis(s.world.runway, him)
      expect(Math.abs(mine.right) + WINGSPAN_M / 2).toBeLessThan(half)
      expect(Math.abs(mine.right - onAxis(s.world.runway, x.flight).right) - WINGSPAN_M).toBeGreaterThan(s.exercise.pairLanding!.value.wingtipFt * FT_TO_M)
      // Where the wind comes from.
      if (off) expect(Math.sign(mine.right)).toBe(fromRight)
    })
    expect(end.faults).toEqual([])
    expect(Math.abs(seen.landed.get(2)! - seen.landed.get(1)!)).toBeLessThan(2)
    expect(end.log.slice(1).map((x) => x.text)).toEqual([
      `Kobuleti, Archer, début de vent arrière ${runway}, pour un complet.`,
      `Kobuleti, Archer, base ${runway}.`,
      `Kobuleti, Archer, finale ${runway}, pour un complet.`,
      // Nobody says « sorti ».
      'Kobuleti, Archer, piste dégagée.', 'Kobuleti, Archer, on roule pour le parking.',
      'Kobuleti, Archer, au parking, on coupe, on quitte la fréquence, au revoir.',
    ])
    expect(ids(s, end).slice(-4)).toEqual(['pair-out', 'pair-clear', 'taxi-back', 'parked'])
  })
  /** The leader is off the runway, the wingman is not. */
  const watching = () => {
    const s = flight('07', { wingmen: 1 })
    let seen: LiveSession | undefined
    flyLive(s, 'downwind', (x) => {
      if (idOf(s, x) === 'pair-clear' && !x.onAir) seen ??= x
    })
    return { s, x: seen! }
  }
  const piece = (s: Scenario, x: LiveSession, parts: string[]) => speak(s, x, nextMessage(s, x)!, compose(s, lineNow(s, x), parts))
  it('explains « piste dégagée » before the wingman is out, and that it is to be watched', () => {
    const { s, x } = watching()
    expect(x.wing[0]!.phase).toBe('runway')
    const early = piece(s, x, ['Kobuleti', 'Archer', 'piste dégagée'])
    expect(early.faults).toMatchObject([{ kind: 'early' }])
    expect((s.texts.steps['pair-clear']!.radio![0] as PilotLine).when).toMatch(/encore sur la piste.*regardez-le/)
    // Then the right one, with the taxi in the same message.
    let later: LiveSession = lineOver(s, early)
    while (later.openSinceT === undefined) later = tickLive(s, later)
    expect(later.wing[0]!.phase).toBe('clear')
    later = piece(s, later, ['Kobuleti', 'Archer', 'piste dégagée', 'on roule pour le parking'])
    expect(later.onAir!.passed).toBe(true)
    expect(ids(s, flyLiveOn(s, later)).slice(-2)).toEqual(['taxi-on', 'parked'])
  })
  it('lets the leader say « sorti »: useless, not wrong, and « piste dégagée » is still to say', () => {
    const { s, x } = watching()
    const said = compose(s, lineNow(s, x), ['Archer leader', 'sorti'])
    expect(said).toMatchObject({ text: 'Archer leader, sorti.', aside: true, advice: expect.stringContaining('inutile') })
    expect(sentences(s, lineNow(s, x)).map((m) => m.text)).toContain('Archer leader, sorti.')
    const now = speak(s, x, nextMessage(s, x)!, said)
    expect(now.log.at(-1)).toMatchObject({ text: 'Archer leader, sorti.', passed: false })
    expect(isRefused(now, now.onAir!)).toBe(false)
    const end = flyLiveOn(s, lineOver(s, now))
    expect(end.faults).toEqual([])
    expect(end.log.map((l) => l.text)).toContain('Kobuleti, Archer, piste dégagée.')
    // In the same message as « piste dégagée » too.
    expect(compose(s, lineNow(s, x), ['Archer', 'sorti', 'piste dégagée'])).toMatchObject({ advice: expect.stringContaining('inutile') })
    // On the runway, the leader is not out yet.
    const rolling = flyTo(s, 'pair-out', undefined, 'downwind')
    expect(speak(s, rolling, nextMessage(s, rolling)!, said).faults).toMatchObject([{ kind: 'early' }])
  })
  it('goes around in formation when the leader does', () => {
    const s = flight('07', { wingmen: 1 })
    let before: LiveSession | undefined
    flyLive(s, 'downwind', (x) => {
      if (idOf(s, x) === 'short-final') before ??= x
    })
    let { flight: leader, wing } = before!
    const orders = giveOrders(s, leader, before!.orders, [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }])
    for (let i = 0; i < 400; i++) {
      leader = fly(leader, orders, s.world)
      const next = flyWing(s, wing, { flight: leader, orders })
      expect(next.says).toEqual([])
      ;({ wing } = next)
    }
    expect(wing[0]!.phase).toBe('formation')
    expect(wing[0]!.flight.onGround).toBe(false)
    expect(Math.abs(wing[0]!.flight.altitudeFt - leader.altitudeFt)).toBeLessThan(50)
    expect(Math.hypot(wing[0]!.flight.x - leader.x, wing[0]!.flight.y - leader.y)).toBeLessThan(200)
  })
  it('is not for four aircraft: the message is explained, and the break is what happens to who says nothing', () => {
    const s = flight('07')
    for (const step of ['arrival', 'to-point', 'overhead']) {
      const found = sentences(s, offeredAt(s, raw(s, step), startState(s))).find((x) => x.text.endsWith('en début de vent arrière 07.'))!
      expect(found.problems?.whys[0]).toMatch(/^On ne se pose pas à quatre ensemble.: deux avions au plus par atterrissage\. Le break les espace\.$/)
      const two = flight('07', { wingmen: 1 })
      expect(sentences(two, offeredAt(two, raw(two, step), startState(two))).find((x) => x.text.endsWith('en début de vent arrière 07.'))!.problems).toBeUndefined()
    }
    const overhead = s.exercise.steps.findIndex((x) => x.id === 'overhead')
    expect(s.exercise.steps[stepAfter(s, overhead)!]!.id).toBe('leave-to-initial')
    expect(s.exercise.steps[stepAfter(flight('07', { wingmen: 1 }), overhead)!]!.id).toBe('join-downwind')
  })
  it('keeps the other aircraft of the circuit from coming between them', () => {
    for (const call of [0, 1, 2]) for (const before of [10, 80]) {
      const s = flight(before === 80 ? '25' : '07', { others: ninja(call, before), wingmen: 1 }, 8)
      const end = flyLive(s, 'downwind', ({ flight, wing, detours, route, stepIndex }) => {
        const mine = [flight, ...wing.map((x) => x.flight)]
        // Once the leader has turned, nobody lands between them: the other one is before them all, or after.
        if (idOf(s, { route, stepIndex }) !== 'final') return
        const ways = mine.flatMap((x) => toGo(s, x) ?? [])
        for (const { flight: other } of lappingAt(s, flight.t, detours)) {
          const m = toGo(s, other)
          if (m === undefined || m === 0 || !ways.length) continue
          expect(m < Math.min(...ways) || m > Math.max(...ways), `${call} ${before} t ${flight.t.toFixed(0)}`).toBe(true)
        }
      })
      expect(end.faults).toEqual([])
      expect(end.wing[0]!.phase).toBe('taxi')
      expect(end.log.filter((x) => x.text.includes('sorti'))).toEqual([])
    }
  })
  it('sends a wingman around when the runway is not free, and it lands in the end', () => {
    const s = flight('07', { wingmen: 1 }, 8)
    let before: LiveSession | undefined
    flyLive(s, 'break', (x) => {
      if (!before && x.wing[0]!.phase === 'final') before = x
    })
    // The leader stops where the next one lands.
    const { runway } = s.world
    let leader = { flight: { ...before!.flight, ...fromAxis(runway, 500, 0), onGround: true, speedKt: 0, altitudeFt: s.world.elevationFt, headingDeg: runway.deg }, orders: { ...before!.orders, speedKt: 0, power: 'speed' as const } }
    let { wing } = before!
    const said: string[] = []
    for (let i = 0; i < 12_000 && !wingDone(wing); i++) {
      // Gone, once the wingman climbs again.
      if (wing[0]!.phase === 'goAround') leader = { ...leader, flight: { ...leader.flight, ...fromAxis(runway, 500, 200) } }
      leader = { ...leader, flight: fly(leader.flight, leader.orders, s.world) }
      const next = flyWing(s, wing, leader)
      wing = next.wing
      said.push(...next.says.map((x) => x.text))
    }
    // Alone in the usual circuit: the direct turn, and its words, are only for after a break.
    expect(said).toEqual(['Archer 2, remise de gaz.', 'Kobuleti, Archer 2, vent arrière 07, pour un complet.', 'Kobuleti, Archer 2, base 07.', 'Kobuleti, Archer 2, finale 07, pour un complet.', '2, sorti.'])
  })
})

describe('what the pilot may say', () => {
  const whyOf = (s: Scenario, end: string, step = 'arrival') => {
    const found = sentences(s, offeredAt(s, raw(s, step), startState(s))).filter((x) => x.text.endsWith(end))
    return found.length ? (found[0]!.problems?.whys[0] ?? 'right') : 'absent'
  }
  it('is a break on the side of the circuit, alone or with a flight', () => {
    for (const wingmen of [0, 1, 3] as const) {
      expect(whyOf(flight('07', { wingmen }), "à l'initial 07 pour un break main droite.")).toBe('right')
      expect(whyOf(flight('07', { wingmen }), "à l'initial 07 pour un break main gauche.")).toContain('main droite')
      expect(whyOf(flight('25', { wingmen }), "à l'initial 25 pour un break main gauche.")).toBe('right')
      expect(whyOf(flight('25', { wingmen }), "à l'initial 25 pour un break main droite.")).toContain('main gauche')
      const step = wingmen ? 'lead-initial' : 'initial'
      expect(whyOf(flight('25', { wingmen }), 'initial 25, pour un break main droite.', step)).toContain('main gauche')
    }
  })
  it('may be a break with somebody in the circuit, and explains why a flight does not come straight in', () => {
    expect(whyOf(flight('07', { others: ninja() }), 'pour un break main droite.')).toBe('right')
    expect(whyOf(flight('07'), 'en finale 07.')).toContain('Vous avez des ailiers')
    const touch = sentences(flight('07'), raw(flight('07'), 'descend-downwind')).find((x) => x.text.endsWith('pour un toucher.'))!
    expect(touch.problems?.whys[0]).toContain('Vous avez des ailiers')
  })
  it('is said with the name of the flight, or with the one of the leader, and never the other', () => {
    const s = flight('07', { wingmen: 1 })
    const own = ['break', 'last-turn']
    expect(labels(s, offeredAt(s, raw(s, 'arrival'), startState(s)))).toEqual(expect.arrayContaining(['Archer', 'Archer leader']))
    for (const step of ['overhead', 'lead-initial', 'back-to-initial', 'descend-downwind', 'base', 'final', 'runway-clear', 'taxi-back', ...own]) {
      const line = raw(s, step)
      const [good, bad] = own.includes(step) ? ['Archer leader', 'Archer'] : ['Archer', 'Archer leader']
      const words = labels(s, line)
      expect(words, step).toEqual(expect.arrayContaining([good, bad]))
      expect(rightMessages(s, line).every((x) => x.text.includes(`${good}, `)), step).toBe(true)
      const why = own.includes(step) ? 'vous parlez pour votre avion seul' : 'vous parlez pour toute la patrouille'
      expect(sentences(s, line).some((x) => x.text.includes(`${bad}, `) && x.problems?.whys[0]!.includes(why)), step).toBe(true)
      // Composed: only the name is wrong, and nothing is missing.
      const parts = wordsOf(line, intentsOf(line)[0]).map((x) => s.interpolate(x)).map((x) => (x === good ? bad : x))
      expect(compose(s, line, parts).problems, step).toMatchObject({ whys: [expect.stringContaining(why)], missing: [], order: false })
    }
    const alone = flight('07', { wingmen: 0 })
    expect(own.concat('overhead').flatMap((x) => labels(alone, raw(alone, x))).join()).not.toContain('leader')
  })
  it('never makes a list longer than the digits', () => {
    for (const wingmen of [1, 3] as const) for (const others of [nobody, ninja()]) for (const points of [false, true]) for (const weatherKnown of [true, false]) {
      const s = flight('25', { wingmen, others, points, weatherKnown })
      for (const step of ['arrival', 'to-point', 'overhead', ...BREAK]) for (const line of s.texts.steps[step]!.radio ?? []) {
        if (line.who !== 'pilot') continue
        const offered = offeredAt(s, line, startState(s))
        for (const [most, list] of [[mostLabels(offered), labels(s, offered)], [MOST_CHOICES, sentences(s, offered).map((x) => x.text)]] as const) {
          expect(list.length, `${step}: ${list.join(' | ')}`).toBeLessThanOrEqual(most)
          expect(new Set(list).size).toBe(list.length)
        }
      }
    }
  })
  it('never answers to a wingman', () => {
    const s = flight('07', { others: ninja() })
    const log = [{ who: 'other', callsign: 'Ninja', text: '', line: -1, passed: false, t: 1 }, { who: 'other', callsign: 'Archer 2', text: '', line: -1, passed: false, t: 2 }] as const
    expect(replyName(s, log)).toBe('Ninja')
  })
})

describe('the choice of the pilot', () => {
  const drawn = (wingmen: 0 | 1 | 3 | undefined) => {
    let state = 7
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    return newFlight(ID, random, { start: 'arrival', from: 'any', traffic: 'any', slips: true, wingmen, callsign: { name: 'Nickel' } })
  }
  it('is never drawn, and changes nothing else in the flight', () => {
    const [alone, four] = [drawn(undefined), drawn(3)]
    expect([alone.wingmen, four.wingmen]).toEqual([0, 3])
    expect([four.from, four.others, four.conditions]).toEqual([alone.from, alone.others, alone.conditions])
    expect([alone.callsign.short, four.callsign.short]).toEqual(['Nickel', 'Nickel'])
    expect(wingCallsign(four, 2)).toBe('Nickel 2')
    expect(startLive(alone).wing).toEqual([])
  })
  it('brings nobody who would land between the aircraft of the flight', () => {
    let state = 3
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 60; i++) expect(newFlight(ID, random, { start: 'arrival', from: 'any', traffic: 'any', slips: true, wingmen: 1 }).slips?.visitor).toBeUndefined()
  })
})
