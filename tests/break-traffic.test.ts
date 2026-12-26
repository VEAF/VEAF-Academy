import { describe, expect, it } from 'vitest'
import { compose, dueIntent, flyLiveOn, labels, isRefused, lineIdAt, lineNow, nextMessage, lineOver, readyToTalk, rightMessage, script, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { directions } from '../src/exercise/arrival'
import { callsignOf, inCircuit, initialFt, loadScenario, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { warnings } from '../src/sim/flight'
import { inside, NM_TO_M } from '../src/sim/geo'

const field = loadScenario('auto-information').airfield
type Case = [runway: string, from: NonNullable<Flight['from']>, kt: number, call: number, s: number]

function flight([runway, from, kt, call, s]: Case, wingmen: Flight['wingmen'] = 0): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario('auto-information', { wind: { fromDeg: Math.round(deg), kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', from, wingmen, weatherKnown: true, others: [{ callsign: callsignOf({ name: 'Ninja' }), before: { call, s } }] })
}
const stepOf = (s: Scenario, x: { route: readonly number[] }) => s.exercise.steps[x.route.at(-1)!]!.id

/** The pilot joins by the break and makes no mistake, or stops at the first moment `until` is true. */
function flyLive(s: Scenario, visit?: (x: LiveSession) => void, until: (x: LiveSession) => boolean = () => false, from = startLive(s)): LiveSession {
  let x = from
  while (x.phase === 'flying' && !until(x)) {
    visit?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else if (readyToTalk(s, x)) {
      const route = wholeRouteOf(s, x)
      const arrives = s.exercise.steps[route[script(s, route)[x.lineIndex]!.stepIndex]!]!.id === 'arrival'
      const line = lineNow(s, x)
      x = speak(s, x, x.lineIndex, rightMessage(s, line, dueIntent(s, x) === 'delay' ? 'delay' : arrives ? 'break' : 'stop', turnNow(s, line, x.flight, x.detours)))
    } else x = tickLive(s, x)
    if (x.flight.t > 2500) throw new Error(`Never ends: ${stepOf(s, x)}`)
  }
  return x
}
/** The leg that the pilot has for themself. Their last turn is a base leg, then a final. */
function legOfPilot(s: Scenario, x: LiveSession): string | undefined {
  const id = stepOf(s, x)
  if (id === 'short-downwind' && x.ordered) return 'downwind'
  if (id === 'last-turn' && x.ordered) return 'base'
  if (id === 'short-turn' || id === 'roll-out') return x.flight.onGround ? 'runway' : (legNow(s, x.flight) ?? 'base')
  return undefined
}

describe('a break with somebody in the circuit', () => {
  // The other aircraft is before one of its calls, at several moments: some have the place free, others wait.
  const cases = ['07', '25'].flatMap((runway, r) => directions.flatMap((from, d) => [0, 1, 2].map((call): Case => [runway, from, (d + call) % 2 ? 5 : 15, call, [5, 30, 55, 80][(d + call + r) % 4]!])))
  // This one cannot wait long enough inside the control zone.
  cases.push(['25', 'south', 5, 0, 25])
  const seen = { atOnce: 0, waited: 0, around: 0 }

  it.each(cases)('has one aircraft on each leg: runway %s, from %s, wind %i kt, call %i in %i s', (...of) => {
    const s = flight(of)
    let overThreshold = 0
    let broke = 0
    let around = 0
    const x = flyLive(s, (x) => {
      const id = stepOf(s, x)
      if (id === 'break' && inCircuit(s, x.flight).along >= 0) overThreshold ||= x.flight.t
      if (id === 'break' && x.ordered) broke ||= x.flight.t
      if (id === 'back-to-initial') around ||= x.flight.t
      if (!overThreshold && id !== 'break') return
      expect(warnings(x.flight, s.world.performance)).toEqual([])
      if (!x.flight.onGround) expect(inside(s.zone!.corners, x.flight), `${id} t ${x.flight.t}`).toBe(true)
      const mine = broke ? legOfPilot(s, x) : undefined
      for (const { flight: f } of othersAt(s, x.flight.t, x.detours)) {
        if (mine) expect(f.onGround ? 'runway' : legNow(s, f), `t ${x.flight.t}`).not.toBe(mine)
        const apart = Math.hypot(f.x - x.flight.x, f.y - x.flight.y)
        if (!x.flight.onGround && Math.abs(f.altitudeFt - x.flight.altitudeFt) < 400) expect(apart).toBeGreaterThan(1.5 * NM_TO_M)
      }
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    expect(broke).toBeGreaterThan(0)
    if (around) seen.around++
    else if (broke - overThreshold > 1) seen.waited++
    else seen.atOnce++
    // Never more than a minute and a half along the runway.
    expect((around || broke) - overThreshold).toBeLessThan(90)
    expect(x.route.filter((i) => s.exercise.steps[i]!.id === 'back-to-initial').length).toBeLessThan(2)
  })
  it('goes through the three cases: at the threshold, later, or after a « circuit blanc »', () => {
    expect(seen.waited).toBeGreaterThan(5)
    expect(seen.atOnce).toBeGreaterThan(5)
    expect(seen.around).toBeGreaterThan(0)
  })

  const WAITS: Case = ['07', 'north', 5, 1, 80]
  it('explains why the pilot had to go on along the runway', () => {
    const s = flight(WAITS)
    const x = flyLive(s, undefined, (x) => stepOf(s, x) === 'break' && !x.onAir && inCircuit(s, x.flight).along > 200)
    const said = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'stop'))
    expect(said.faults.at(-1)).toMatchObject({ kind: 'busy', blocker: { callsign: 'Ninja' } })
    // Saying nothing is right: nobody has to announce that they go on.
    const later = flyLiveOn(s, x)
    expect(later.faults).toEqual([])
  })
  /** Step by step: where the aircraft was at each decision. */
  function flySteps(s: Scenario) {
    const at = new Map<string, number>()
    let x = steps.startSession(s)
    while (x.phase !== 'finished') {
      const id = s.exercise.steps[x.route[x.stepIndex]!]!.id
      if (x.phase === 'decision') {
        at.set(id, inCircuit(s, x.flight).along)
        x = steps.chooseAction(s, x, s.exercise.steps[x.route[x.stepIndex]!]!.options.find((o) => o.correct)!.id)
      } else if (x.phase === 'radio') x = steps.messagePassed(s, x, id === 'arrival' ? 'break' : undefined)
      else if (x.phase === 'radioDone') x = steps.leaveRadio(s, x)
      else x = steps.tick(s, x)
    }
    return at
  }
  it('waits in the step by step mode too', () => {
    const at = flySteps(flight(WAITS))
    expect(at.get('break')).toBeGreaterThan(1000)
    expect([...at.keys()]).toContain('last-turn')
    expect([...at.keys()]).not.toContain('back-to-initial')
  })
  it('comes back to the initial point when the place cannot be free before the end of the control zone', () => {
    const at = flySteps(flight(['25', 'south', 5, 0, 25]))
    expect(at.get('back-to-initial')).toBeGreaterThan(4900)
    expect(at.get('back-to-initial')).toBeLessThan(6000)
    expect([...at.keys()].indexOf('break')).toBeGreaterThan([...at.keys()].indexOf('back-to-initial'))
  })

  const flights = ['07', '25'].flatMap((runway, r) => ([1, 3] as const).flatMap((wingmen) => directions.map((from, d) => [wingmen, runway, from, d % 2 ? 5 : 15, (d + r) % 3, [5, 30, 55, 80][(d + wingmen) % 4]!] as const)))
  // The other one is on its base leg when the leader is above the threshold.
  const TAKEN = [3, '07', 'south', 15, 2, 45] as const
  // It was on its downwind leg before the leader was at the initial point.
  const AHEAD = [3, '07', 'north', 10, 1, 35] as const
  it.each([...flights, TAKEN, AHEAD])('lets a flight pass: %i wingmen, runway %s, from %s, wind %i kt, call %i in %i s', (wingmen, ...of) => {
    const s = flight([...of], wingmen)
    let atInitial = 0
    let broke = 0
    const x = flyLive(s, (x) => {
      const id = stepOf(s, x)
      const { along } = inCircuit(s, x.flight)
      if (id === 'break' && x.ordered) broke ||= x.flight.t
      if (id === 'lead-initial') atInitial ||= x.flight.t
      if (!atInitial) return
      // Nobody goes on along the runway to wait.
      if (id === 'break' && !x.ordered) expect(along).toBeLessThan(700)
      const mine = [x.flight, ...x.wing.map((w) => w.flight)]
      for (const f of mine) {
        expect(warnings(f, s.world.performance)).toEqual([])
        if (!f.onGround) expect(inside(s.zone!.corners, f), `${id} t ${x.flight.t}`).toBe(true)
        expect(f.altitudeFt).toBeLessThan(2000)
      }
      if (id === 'back-to-initial') expect(Math.abs(x.flight.altitudeFt - initialFt(s))).toBeLessThan(30)
      for (const { flight: f } of othersAt(s, x.flight.t, x.detours)) for (const m of mine) {
        if (Math.abs(f.altitudeFt - m.altitudeFt) < 400 && !m.onGround) expect(Math.hypot(f.x - m.x, f.y - m.y)).toBeGreaterThan(1000)
      }
    })
    expect(x.phase).toBe('finished')
    expect(x.faults).toEqual([])
    const texts = x.log.map((l) => l.text)
    // The others have given way, and said it, before the break: nobody goes around.
    expect(texts.join(' ')).not.toContain('circuit blanc')
    expect(texts.filter((t) => t.includes(`Archer, initial ${of[0]}, pour un break`))).toHaveLength(1)
    for (const i of Array.from({ length: wingmen }, (_, i) => i + 2)) expect(texts.filter((t) => t === `Archer ${i}, break.`), `Archer ${i}`).toHaveLength(1)
    const delay = x.log.find((l) => /360/.test(l.text))
    if (delay && [TAKEN, AHEAD].some((c) => c.slice(1).join() === of.join())) expect(delay.t).toBeLessThan(broke)
    // Whoever waits says it, and does not land before the runway is free.
    const clear = texts.indexOf('Kobuleti, Archer, piste dégagée.')
    const first = texts.findIndex((t) => t.startsWith('Kobuleti, Archer, initial'))
    expect(texts.slice(first, clear).filter((t) => /Ninja, base/.test(t)).length).toBeLessThan(2)
  })
  it('lets a flight pass step by step too', () => {
    const at = flySteps(flight(['07', 'south', 15, 2, 45], 3))
    expect([...at.keys()]).not.toContain('back-to-initial')
    expect([...at.keys()]).toContain('runway-clear')
  })
  it('is free for a leader whose initial call was refused, then said again', () => {
    for (const wingmen of [1, 3] as const) for (const runway of ['07', '25'] as const) {
      const s = flight([runway, 'north', 10, 1, 35], wingmen)
      let x = flyLive(s, undefined, (x) => stepOf(s, x) === 'lead-initial' && readyToTalk(s, x))
      x = speak(s, x, x.lineIndex, { text: 'Kobuleti, Archer.', problems: { whys: ['no'], missing: [], order: false } })
      for (const { t } = x.flight; x.onAir || x.flight.t < t + 4;) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
      const until = flyLive(s, undefined, (y) => stepOf(s, y) === 'short-downwind', x)
      expect(until.faults.map((f) => f.kind)).toEqual(['wrong'])
      expect(until.log.map((l) => l.text)).toContain('Archer leader, break.')
      expect(s.interpolate(lineNow(s, until, nextMessage(s, until)!).elements.map((e) => ('text' in e ? e.text : '')).join())).toContain('dernier virage')
      const end = flyLive(s, undefined, undefined, until)
      for (let i = 2; i <= wingmen + 1; i++) expect(end.log.filter((l) => l.text === `Archer ${i}, break.`), `Archer ${i}`).toHaveLength(1)
    }
  })
  it('« break », prepared before the aircraft had to go around, does not pass for « circuit blanc »', () => {
    const s = flight(['25', 'south', 5, 0, 25])
    const before = flyLive(s, undefined, (x) => stepOf(s, x) === 'break')
    const index = nextMessage(s, before)!
    const message = { ...rightMessage(s, lineNow(s, before, index), 'stop'), about: lineIdAt(s, before, index)! }
    let x = before
    while (stepOf(s, x) !== 'back-to-initial' || x.onAir) x = x.onAir ? lineOver(s, x) : tickLive(s, x)
    expect(x.around).toMatchObject({ callsign: 'Ninja' })
    const said = speak(s, x, index, message)
    expect(said.faults.at(-1)).toMatchObject({ kind: 'busy', id: message.about, blocker: { callsign: 'Ninja' } })
    expect(isRefused(said, said.log.at(-1)!)).toBe(true)
    // The message of the way it goes now is still to be said.
    expect(lineNow(s, lineOver(s, said)).elements).toEqual(lineNow(s, x).elements)
  })
})

describe('« circuit blanc », without a controller', () => {
  /** The place is taken, and cannot be free before the end of the control zone. */
  const around = () => {
    const s = flight(['25', 'south', 5, 0, 25])
    return { s, x: flyLive(s, undefined, (x) => stepOf(s, x) === 'back-to-initial' && readyToTalk(s, x)) }
  }
  /** With the spaces of a number as the label has them. */
  const says = (s: Scenario, x: LiveSession, said: string[]) => {
    const line = lineNow(s, x)
    const offered = labels(s, line)
    const real = said.map((x) => offered.find((o) => o.replaceAll(/\s/g, ' ') === x)!)
    expect(real).not.toContain(undefined)
    return speak(s, x, x.lineIndex, compose(s, line, real))
  }

  it.each([
    ['circuit blanc', 'piste 25', '1 500 ft'], ['circuit blanc', 'piste 25'], ['piste 25', '1 500 ft', 'circuit blanc'],
    ['circuit blanc', 'piste 25', 'je rappelle à l\'initial 25'],
  ])('is right with: %s, %s, %s', (...parts) => {
    const { s, x } = around()
    const said = says(s, x, ['Kobuleti', 'Archer', ...parts.filter(Boolean)])
    expect(said.log.at(-1)).toMatchObject({ passed: true })
    expect(said.faults).toEqual([])
    // Then the initial point again, once.
    const end = flyLive(s, undefined, undefined, said)
    const texts = end.log.filter((l) => l.who === 'pilot').map((l) => l.text)
    expect(texts.filter((l) => l.includes('circuit blanc'))).toHaveLength(1)
    expect(texts.slice(texts.findIndex((l) => l.includes('circuit blanc')))[1]).toBe('Kobuleti, Archer, initial 25, pour un break main gauche.')
  })
  it.each([['circuit blanc'], ['circuit blanc', 'piste 25', '1 000 ft'], ['piste 25', '1 500 ft']])('is wrong with: %s %s %s', (...parts) => {
    const { s, x } = around()
    expect(says(s, x, ['Kobuleti', 'Archer', ...parts.filter(Boolean)]).faults.map((f) => f.kind)).toEqual(['wrong'])
  })
  it('stays on offer for 45 seconds, then it is a mistake', () => {
    const { s, x } = around()
    let y = x
    while (!y.faults.length) {
      expect(lineNow(s, y).elements.some((e) => 'text' in e && e.text === 'circuit blanc'), `t ${y.flight.t}`).toBe(true)
      y = tickLive(s, y)
    }
    expect(y.faults[0]).toMatchObject({ kind: 'late' })
    expect(y.flight.t - x.flight.t).toBeGreaterThan(44)
  })
})

describe('no 360 for nothing', () => {
  const others = (s: Scenario, x: LiveSession) => x.log.filter((l) => l.who === 'other' && l.text.includes('360')).map((l) => ({ t: l.t, leg: x.detours.find((d) => d.path === 'delay' && Math.abs(d.t - l.t) < 30)?.before!.leg, s }))

  it.each([['07', 'north'], ['25', 'south']] as const)('nobody waits before the downwind leg once the last of four has left it: runway %s, from %s', (runway, from) => {
    let delays = 0
    for (const call of [0, 1, 2]) for (const sec of [5, 35, 65]) {
      const s = flight([runway, from, 8, call, sec], 3)
      let left = Infinity
      const end = flyLive(s, (x) => {
        const past = x.wing.every((w) => ['base', 'final', 'runway', 'clear', 'taxi'].includes(w.phase))
        if (past) left = Math.min(left, x.flight.t)
      })
      delays += others(s, end).length
      expect(end.detours.filter((d) => d.path === 'delay' && d.before!.leg === 'downwind' && d.t > left), `${call} ${sec}`).toEqual([])
      expect(end.faults).toEqual([])
    }
    // Some of them did wait, before that.
    expect(delays).toBeGreaterThan(0)
  })
  it('nobody is on the final while an aircraft of the flight is on the runway', () => {
    for (const call of [0, 1, 2]) for (const sec of [5, 35, 65]) for (const wingmen of [1, 3] as const) {
      const s = flight(['07', 'east', 8, call, sec], wingmen)
      flyLive(s, (x) => {
        if (![x.flight, ...x.wing.map((w) => w.flight)].some((f) => f.onGround && Math.abs(inCircuit(s, f).out) < 20)) return
        for (const { flight: f } of othersAt(s, x.flight.t, x.detours)) expect(!f.onGround && legNow(s, f) === 'final', `${wingmen} ${call} ${sec} t ${x.flight.t}`).toBe(false)
      })
    }
  })
})
