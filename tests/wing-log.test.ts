import { describe, expect, it } from 'vitest'
import { lineNow, lineOver, readyToTalk, rightMessage, SENTENCE_S, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { stepAt } from '../src/exercise/route'
import { loadScenario, type Flight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, isMoving, leaveRadio, messagePassed, startSession, tick, type Session } from '../src/exercise/session'
import { turnNow } from '../src/exercise/traffic'
import { flyWing, type WingCall, type Wingman } from '../src/exercise/wingmen'
import { fromAxis } from '../src/sim/geo'

const LONGEST_S = 4500

/** The texts of a call and of the exchange that follows it. */
const textsOf = ({ text, then = [] }: WingCall) => [text, ...then.map((x) => x.text)]

/** The last wingman, on final, finds somebody on the runway: it never happens by itself. Its call is in `says`. */
function sentAround(s: Scenario, x: Pick<Session, 'wing' | 'flight' | 'orders'>): { wing: readonly Wingman[]; says: WingCall[] } {
  const { runway } = s.world
  const stands = { ...x.flight, ...fromAxis(runway, 500, 0), speedKt: 0, onGround: true }
  const last = x.wing.at(-1)!
  const says: WingCall[] = []
  let wing: readonly Wingman[] = [last]
  for (let i = 0; i < 2000 && wing[0]!.phase === 'final'; i++) {
    const next = flyWing(s, wing, { flight: stands, orders: x.orders })
    wing = next.wing
    says.push(...next.says)
  }
  expect(wing[0]!.phase).toBe('goAround')
  return { wing: [...x.wing.slice(0, -1), wing[0]!], says }
}
const mayGoAround = ({ wing, flight }: Pick<Session, 'wing' | 'flight'>) => flight.onGround && wing.at(-1)?.phase === 'final'

/** Step by step. `heard`: the aircraft flies while somebody talks, as on the screen. What the wingmen say comes from the engine of the flight, one step at a time. */
function stepByStep(s: Scenario, around: boolean, says: Record<string, string>) {
  let x = startSession(s)
  const wanted: string[] = []
  let sent = !around
  /** Second of flight when somebody began to talk. */
  let talkT: number | undefined
  while (x.phase !== 'finished') {
    if (x.flight.t > LONGEST_S) throw new Error('Never ends')
    if (!sent && x.phase === 'flying' && mayGoAround(x)) {
      sent = true
      const { wing, says: before } = sentAround(s, x)
      expect(before.map((c) => c.text)).toEqual([expect.stringContaining('remise de gaz')])
      x = { ...x, wing }
    }
    if (x.phase !== 'radioDone' && x.phase !== 'radio') talkT = undefined
    else talkT ??= x.flight.t
    const heard = talkT !== undefined && x.flight.t - talkT < SENTENCE_S
    // Everything has been heard: the screen goes on.
    if (x.phase === 'radioDone' && !heard) x = leaveRadio(s, x)
    else if (isMoving(s, x, heard)) {
      const after = tick(s, x, heard)
      wanted.push(...flyWing(s, x.wing, { flight: after.flight, orders: x.orders, detours: x.detours, astray: false }).says.flatMap(textsOf))
      x = after
    } else if (x.phase === 'decision') x = chooseAction(s, x, stepAt(s, x.route, x.stepIndex).options.find((o) => o.correct)!.id)
    else if (x.phase === 'radio') {
      x = messagePassed(s, x, says[stepAt(s, x.route, x.stepIndex).id])
      talkT = undefined
    } else x = leaveRadio(s, x)
  }
  return { log: x.log, wanted }
}

/** In real time. */
function realTime(s: Scenario, around: boolean, says: Record<string, string>) {
  let x: LiveSession = startLive(s)
  const wanted: WingCall[] = []
  let sent = !around
  while (x.phase === 'flying') {
    if (x.flight.t > LONGEST_S) throw new Error('Never ends')
    if (!sent && mayGoAround(x)) {
      sent = true
      const { wing, says: before } = sentAround(s, x)
      wanted.push(...before)
      x = { ...x, wing, owed: [...x.owed, ...before] }
    }
    if (x.onAir && x.flight.t - x.onAir.t >= SENTENCE_S) x = lineOver(s, x)
    else if (!x.onAir && readyToTalk(s, x)) {
      const line = lineNow(s, x)
      x = speak(s, x, x.lineIndex, rightMessage(s, line, says[stepAt(s, x.route, x.stepIndex).id], turnNow(s, line, x.flight, x.detours)))
    } else {
      const after = tickLive(s, x)
      wanted.push(...flyWing(s, x.wing, { flight: after.flight, orders: x.orders, detours: x.detours }).says)
      x = after
    }
  }
  return { log: x.log, wanted: wanted.flatMap((c) => textsOf(c).map((text, i) => (i === 0 && c.onceTurned ? [text, c.onceTurned.text] : [text]))) }
}

const flights: [string, string, Partial<Flight>, boolean, Record<string, string>?][] = [
  ...(['auto-information', 'tour-de-piste', 'tour-kobuleti'] as const).flatMap((id) => ([1, 3] as const).flatMap((wingmen) => [false, true].map((around): [string, string, Partial<Flight>, boolean] =>
    [`${id}, ${wingmen} wingmen in${around ? ', the last one goes around' : ''}`, id, { start: 'arrival', from: 'south', wingmen }, around]))),
  ...(['auto-information', 'tour-de-piste'] as const).flatMap((id) => ([1, 3] as const).map((wingmen): [string, string, Partial<Flight>, boolean] =>
    [`${id}, ${wingmen} wingmen out`, id, { start: 'parking', wingmen }, false])),
]
const make = (id: string, flight: Partial<Flight>) => loadScenario(id, undefined, { start: 'arrival', weatherKnown: true, others: [], ...flight })
const BREAKS = { arrival: 'break', 'lead-arrival': 'by:break' }
const count = (log: readonly { text: string }[], texts: string[]) => log.filter((x) => texts.includes(x.text)).length

describe('what the wingmen say, and what the tower answers them, is in the radio log once', () => {
  it.each(flights)('step by step: %s', (_, id, flight, around) => {
    const s = make(id, flight)
    const { log, wanted } = stepByStep(s, around, BREAKS)
    expect(wanted.length).toBeGreaterThan(0)
    expect(wanted.map((text) => [text, count(log, [text])])).toEqual(wanted.map((text) => [text, wanted.filter((x) => x === text).length]))
    if (around) expect(log.some((x) => x.text.includes('finale') && x.callsign?.endsWith(String(s.wingmen + 1)))).toBe(true)
    // The pilot has nothing to answer to what the tower says to a wingman.
    expect(log.filter((x) => x.who === 'tower' && /^Archer \d/.test(x.text)).every((x) => x.to)).toBe(true)
  })
  it.each(flights)('in real time: %s', (_, id, flight, around) => {
    const { log, wanted } = realTime(make(id, flight), around, BREAKS)
    expect(wanted.length).toBeGreaterThan(0)
    expect(wanted.map((texts) => [texts, count(log, texts)])).toEqual(wanted.map((texts) => [texts, wanted.filter((x) => x[0] === texts[0]).length]))
  })
})
