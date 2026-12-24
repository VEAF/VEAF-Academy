import { describe, expect, it } from 'vitest'
import { dueIntent, flyLiveOn, lineNow, lineOver, readyToTalk, rightMessage, script, speak, startLive, tickLive, wholeRouteOf, type LiveSession } from '../src/exercise/live'
import { directions } from '../src/exercise/arrival'
import { callsignOf, inCircuit, loadScenario, runwayDirections, type Flight, type Scenario } from '../src/exercise/scenario'
import * as steps from '../src/exercise/session'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'
import { warnings } from '../src/sim/flight'
import { inside, NM_TO_M } from '../src/sim/geo'

const field = loadScenario('auto-information').airfield
type Case = [runway: string, from: NonNullable<Flight['from']>, kt: number, call: number, s: number]

function flight([runway, from, kt, call, s]: Case): Scenario {
  const { deg } = runwayDirections(field).find((x) => x.name === runway)!
  return loadScenario('auto-information', { wind: { fromDeg: Math.round(deg), kt }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'arrival', from, weatherKnown: true, others: [{ callsign: callsignOf({ name: 'Ninja', number: 1 }), before: { call, s } }] })
}
const stepOf = (s: Scenario, x: { route: readonly number[] }) => s.exercise.steps[x.route.at(-1)!]!.id

/** The pilot joins by the break and makes no mistake, or stops at the first moment `until` is true. */
function flyLive(s: Scenario, visit?: (x: LiveSession) => void, until: (x: LiveSession) => boolean = () => false): LiveSession {
  let x = startLive(s)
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
  // These two cannot wait long enough inside the control zone.
  cases.push(['07', 'south', 5, 0, 5], ['25', 'east', 15, 2, 55])
  const seen = { broke: 0, waited: 0, left: 0 }

  it.each(cases)('has one aircraft on each leg: runway %s, from %s, wind %i kt, call %i in %i s', (...of) => {
    const s = flight(of)
    let overThreshold = 0
    let broke = 0
    const x = flyLive(s, (x) => {
      const id = stepOf(s, x)
      if (id === 'break' && inCircuit(s, x.flight).along >= 0) overThreshold ||= x.flight.t
      if (id === 'break' && x.ordered) broke ||= x.flight.t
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
    if (broke) seen.broke++
    else seen.left++
    if (broke - overThreshold > 1) seen.waited++
    // Never more than a minute and a half along the runway.
    if (broke) expect(broke - overThreshold).toBeLessThan(90)
  })
  it('goes through the three cases: at the threshold, later, or never', () => {
    expect(seen.waited).toBeGreaterThan(5)
    expect(seen.broke - seen.waited).toBeGreaterThan(5)
    expect(seen.left).toBeGreaterThan(0)
  })

  const WAITS: Case = ['07', 'north', 5, 1, 80]
  it('explains why the pilot had to go on along the runway', () => {
    const s = flight(WAITS)
    const x = flyLive(s, undefined, (x) => stepOf(s, x) === 'break' && !x.onAir && inCircuit(s, x.flight).along > 200)
    const said = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'stop'))
    expect(said.faults.at(-1)).toMatchObject({ kind: 'busy', blocker: { callsign: 'Ninja 1' } })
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
    expect([...at.keys()]).not.toContain('leave-break')
  })
  it('joins the usual circuit when the place cannot be free before the end of the control zone', () => {
    const at = flySteps(flight(['07', 'south', 5, 0, 5]))
    expect([...at.keys()]).not.toContain('break')
    expect(at.get('leave-break')).toBeLessThan(6000)
    expect([...at.keys()]).toContain('downwind')
  })
})
