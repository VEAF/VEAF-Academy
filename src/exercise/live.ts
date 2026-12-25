/**
 * The real-time mode: the aircraft flies the circuit on its own and never waits for the pilot, who only
 * talks to the tower. Like `session.ts`, everything here is a pure function: no clock, no randomness.
 * The interface calls `tickLive` as time goes by, `speak` when the pilot sends a message, and `lineOver`
 * when a sentence has been heard.
 */
import type { Call, EventName, OrderData, PilotLine, RadioLine } from '../data/schema'
import { step as fly, type FlightState, type Orders } from '../sim/flight'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { sentence, startState, type Scenario } from './scenario'
import { extendTrail, type TrailPoint } from './session'

/** What is wrong in a message. Nothing in it: the message is right. */
export interface Problems {
  /** Why each part that does not belong there is wrong. */
  whys: string[]
  /** Roles of the missing elements. */
  missing: string[]
  /** Everything is there, but not in the right order. */
  order: boolean
}

export interface Message {
  text: string
  /** The labels it is made of, when the pilot composed it and it is wrong. */
  parts?: string[]
  problems?: Problems
}

export interface Transmission {
  who: 'pilot' | 'tower'
  text: string
  parts?: string[]
  /** Index in the script of the line it stands for. */
  line: number
  /** False for a message of the pilot that was wrong or too early: the tower does not answer it. */
  passed: boolean
  /** Second of flight when it began. */
  t: number
  /** Said by the app, in a part of the exercise that the pilot skipped. */
  byApp?: true
}

export interface Fault {
  kind: 'wrong' | 'early' | 'late'
  line: number
  message?: Message
  /** Too late, but said in the end. Otherwise it was forgotten. */
  saidLate?: true
  /** Second of flight to go back to for another try. */
  backToT: number
}

export interface LiveSession {
  /** `stopped`: no clearance, the exercise ends here. */
  phase: 'flying' | 'stopped' | 'finished'
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  pending?: { at: EventName; orders: OrderData[] }
  /** The step the aircraft has reached. */
  stepIndex: number
  /** The orders of this step are given. On the ground, they wait for the end of the exchange. */
  ordered: boolean
  /** Index in the script of the next line to be said. */
  lineIndex: number
  /** Since when the next line, one of the pilot's, may be said. Absent: too early. */
  openSinceT?: number
  /** The window of that line is over. */
  late: boolean
  /** A wrong message was sent in that window. */
  tried: boolean
  /** Since when the aircraft is at a place it cannot pass without a clearance. */
  waitingSinceT?: number
  /** Who is talking. Nobody else can. */
  onAir?: Transmission
  log: Transmission[]
  faults: Fault[]
}

export type ScriptLine = { stepIndex: number; opens?: EventName } & (
  | { who: 'tower'; line: Extract<RadioLine, { who: 'tower' }> }
  | { who: 'pilot'; line: PilotLine; call: Call }
)

const scripts = new WeakMap<Scenario, ScriptLine[]>()

/** Every line of the exercise, in order. `opens` is absent when a line answers the one before it. */
export function script(s: Scenario): ScriptLine[] {
  const known = scripts.get(s)
  if (known) return known
  const lines = s.exercise.steps.flatMap((step, stepIndex) => {
    let calls = 0
    return (s.texts.steps[step.id]?.radio ?? []).map((line, i): ScriptLine => {
      if (line.who === 'tower') return { who: 'tower', line, stepIndex, opens: i === 0 ? step.radioAt : undefined }
      const call = step.calls?.[calls++]
      if (!call) throw new Error(`Step ${step.id}: message ${calls} has no window`)
      return { who: 'pilot', line, call, stepIndex, opens: call.opens }
    })
  })
  scripts.set(s, lines)
  return lines
}

export function startLive(s: Scenario): LiveSession {
  const flight = startState(s)
  return talk(s, {
    phase: 'flying',
    flight,
    orders: startOrders(s),
    trail: [{ x: flight.x, y: flight.y, altitudeFt: flight.altitudeFt, distance: 0 }],
    stepIndex: 0,
    ordered: false,
    lineIndex: 0,
    late: false,
    tried: false,
    log: [],
    faults: [],
  })
}

// --- Time ------------------------------------------------------------------------------------------

export const SPEEDS = [1, 0.5, 0.25] as const
/** Picking words takes longer than saying them: time slows down meanwhile. */
const COMPOSING_SPEED = 0.5

/** While the pilot holds the button to get to the next call sooner. */
export const FAST_SPEED = 4

/** Seconds of flight in one real second. A sentence always lasts its own time: nothing is fast while somebody talks. */
export function timeRate(chosen: number, now: { composing?: boolean; fast?: boolean; talking?: boolean }): number {
  if (now.composing) return Math.min(chosen, COMPOSING_SPEED)
  return now.fast && !now.talking ? FAST_SPEED : chosen
}

/** One step of the simulation. */
export function tickLive(s: Scenario, session: LiveSession): LiveSession {
  if (session.phase !== 'flying') return session
  const flight = fly(session.flight, session.orders, s.world)
  return steer(s, talk(s, { ...session, flight, trail: extendTrail(session.trail, session.flight, flight) }))
}

// --- The aircraft ----------------------------------------------------------------------------------

const answered = (session: LiveSession, stepIndex: number, lines: ScriptLine[]) =>
  session.log.some((x) => x.who === 'tower' && lines[x.line]?.stepIndex === stepIndex)

/** Gives the right orders at each step. */
function steer(s: Scenario, session: LiveSession): LiveSession {
  if (session.phase !== 'flying') return session
  const { flight, pending } = session
  if (pending && reached(s, flight, pending.at)) {
    session = { ...session, orders: giveOrders(s, flight, session.orders, pending.orders), pending: undefined }
  }
  const step = s.exercise.steps[session.stepIndex]!
  if (!session.ordered) {
    // On the ground, nobody rolls before the end of the exchange, or before its time is over.
    const talking = session.onAir || (!session.late && script(s)[session.lineIndex]?.stepIndex === session.stepIndex)
    if (flight.onGround && talking) return session
    const right = step.options.find((o) => o.correct)
    if (!right) throw new Error(`Step ${step.id} has no right answer`)
    session = { ...session, ordered: true, orders: giveOrders(s, flight, session.orders, right.orders), pending: right.then }
  }
  const next = s.exercise.steps[session.stepIndex + 1]
  if (!next || !reached(s, flight, next.decideAt)) return session
  if (next.needsClearance) {
    const { from, waitS } = next.needsClearance
    const lines = script(s)
    const asked = s.exercise.steps.findIndex((x) => x.id === from)
    // The clearance is being said, or about to be.
    if (session.onAir) return session
    if (!answered(session, asked, lines)) {
      const since = session.waitingSinceT ?? flight.t
      return { ...session, waitingSinceT: since, phase: flight.t - since >= waitS ? 'stopped' : 'flying' }
    }
  }
  return { ...session, stepIndex: session.stepIndex + 1, ordered: false, waitingSinceT: undefined }
}

// --- The radio -------------------------------------------------------------------------------------

const opened = (s: Scenario, session: LiveSession, x: ScriptLine, event: EventName) =>
  (session.stepIndex > x.stepIndex || (session.stepIndex === x.stepIndex && (session.ordered || event === 'now'))) &&
  reached(s, session.flight, event)

const goTo = (session: LiveSession, lineIndex: number): LiveSession => ({
  ...session, lineIndex, openSinceT: undefined, late: false, tried: false,
})

/** Moves the exchange on: the tower speaks when it has to, windows open and close. */
function talk(s: Scenario, session: LiveSession): LiveSession {
  if (session.phase !== 'flying' || session.onAir) return session
  const lines = script(s)
  // The aircraft is already at the place of a later exchange: this one will never be finished.
  // Except when the pilot still has time to talk: the later window opens right after.
  const stillTime = session.openSinceT !== undefined && !session.late
  const later = stillTime ? -1 : lines.findIndex((x, i) => i > session.lineIndex && x.opens && opened(s, session, x, x.opens))
  if (later >= 0) session = goTo(session, later)

  const now = lines[session.lineIndex]
  if (!now) return { ...session, phase: 'finished' }
  const { t } = session.flight
  if (session.openSinceT === undefined) {
    if (now.opens && !opened(s, session, now, now.opens)) return session
    if (now.who === 'tower') {
      return transmit(session, { who: 'tower', text: s.interpolate(now.line.text), line: session.lineIndex, passed: true, t })
    }
    session = { ...session, openSinceT: t }
  }
  if (now.who !== 'pilot' || session.late) return session
  const { closes } = now.call
  const over = 'at' in closes ? reached(s, session.flight, closes.at) : t - session.openSinceT! >= closes.afterS
  if (!over) return session
  session = { ...session, late: true }
  if (!session.tried) {
    // Back to a little before the window, or to what the tower had just asked.
    const asked = now.opens ? undefined : session.log.findLast((x) => x.who === 'tower')
    const backToT = asked?.t ?? Math.max(session.openSinceT! - BEFORE_S, 0)
    session = { ...session, faults: [...session.faults, { kind: 'late', line: session.lineIndex, backToT }] }
  }
  return session.lineIndex === lines.length - 1 ? { ...session, phase: 'finished' } : session
}

const BEFORE_S = 5

const transmit = (session: LiveSession, onAir: Transmission): LiveSession => ({ ...session, onAir, log: [...session.log, onAir] })

/** The sentence on air has been heard to its end. */
export function lineOver(s: Scenario, session: LiveSession): LiveSession {
  const said = session.onAir
  if (!said) return session
  const quiet = { ...session, onAir: undefined }
  return talk(s, said.passed ? goTo(quiet, said.line + 1) : quiet)
}

/** Index in the script of the message the pilot has to pass next, whether it is time or not. */
export function nextMessage(s: Scenario, session: LiveSession): number | undefined {
  if (session.phase !== 'flying') return undefined
  const from = session.onAir?.passed ? session.onAir.line + 1 : session.lineIndex
  const index = script(s).findIndex((x, i) => i >= from && x.who === 'pilot')
  return index < 0 ? undefined : index
}

export function pilotLine(s: Scenario, index: number): PilotLine {
  const x = script(s)[index]
  if (x?.who !== 'pilot') throw new Error(`Line ${index} is not for the pilot`)
  return x.line
}

/** `index` is the message the pilot meant: the exchange may have moved on while they were composing. */
export function speak(session: LiveSession, index: number, message: Message, byApp?: true): LiveSession {
  if (session.phase !== 'flying' || session.onAir) return session
  const { t } = session.flight
  const open = index === session.lineIndex && session.openSinceT !== undefined
  const said: Transmission = {
    who: 'pilot', text: message.text, line: index, passed: open && !message.problems, t,
    ...(message.parts && { parts: message.parts }), ...(byApp && { byApp }),
  }
  let { faults } = session
  const backToT = Math.max(t - 1, 0)
  if (message.problems) faults = [...faults, { kind: 'wrong', line: index, message, backToT }]
  // An exchange that is over was already counted as late.
  else if (!open && index >= session.lineIndex) faults = [...faults, { kind: 'early', line: index, message, backToT }]
  else if (session.late || index < session.lineIndex) {
    const last = faults.findLastIndex((x) => x.line === index && x.kind === 'late')
    faults = faults.map((x, i) => (i === last ? { ...x, saidLate: true } : x))
  }
  const tried = session.tried || (open && Boolean(message.problems))
  return transmit({ ...session, faults, tried }, said)
}

// --- What the pilot can say ------------------------------------------------------------------------

export const rightMessage = (s: Scenario, line: PilotLine): Message => ({ text: s.interpolate(sentence(line)) })

/** Level 1: the right sentence first, then the wrong ones. */
export const sentences = (s: Scenario, line: PilotLine): Message[] => [
  rightMessage(s, line),
  ...line.wrong.map((w) => ({
    text: s.interpolate(w.text),
    problems: { whys: [s.interpolate(w.why)], missing: [], order: false },
  })),
]

/** Level 2: the labels, the right ones first and in order, then the traps. */
export const labels = (s: Scenario, line: PilotLine): string[] => [...line.elements, ...line.traps].map((x) => s.interpolate(x.text))

/** The message made of these labels, in this order. */
export function compose(s: Scenario, line: PilotLine, parts: string[]): Message {
  const wanted = line.elements.map((x) => s.interpolate(x.text))
  const whys = line.traps.filter((x) => parts.includes(s.interpolate(x.text))).map((x) => s.interpolate(x.why))
  const missing = line.elements.filter((x) => !parts.includes(s.interpolate(x.text))).map((x) => x.role)
  const order = !whys.length && !missing.length && parts.some((x, i) => x !== wanted[i])
  if (!whys.length && !missing.length && !order) return rightMessage(s, line)
  // Only a name keeps its capital letter inside the sentence, and names come from the variables.
  const names = [...line.elements, ...line.traps].filter((x) => x.text.startsWith('{')).map((x) => s.interpolate(x.text))
  const inside = parts.map((x) => (names.includes(x) ? x : x.charAt(0).toLowerCase() + x.slice(1))).join(', ') + '.'
  return { text: inside.charAt(0).toUpperCase() + inside.slice(1), parts, problems: { whys, missing, order } }
}

// --- Results ---------------------------------------------------------------------------------------

export interface Result {
  line: number
  stepIndex: number
  /** `unsaid`: nothing to blame, for instance because the tower never asked for it. */
  outcome: 'right' | 'faulty' | 'skipped' | 'unsaid'
  faults: Fault[]
}

/** What became of each message of the pilot. */
export function results(s: Scenario, session: LiveSession): Result[] {
  return script(s).flatMap((x, line) => {
    if (x.who !== 'pilot') return []
    const faults = session.faults.filter((f) => f.line === line)
    const passed = session.log.find((said) => said.who === 'pilot' && said.line === line && said.passed)
    const outcome = faults.length ? 'faulty' : !passed ? 'unsaid' : passed.byApp ? 'skipped' : 'right'
    return [{ line, stepIndex: x.stepIndex, outcome, faults }]
  })
}

// --- A flight without a mistake --------------------------------------------------------------------

/** How long a sentence lasts when nobody listens to it, in seconds. */
const SENTENCE_S = 4
/** Longer than any exercise, in seconds of flight. Beyond that, the data are wrong. */
const PATIENCE_S = 3600

/** Flies the rest of the exercise, and passes each message as soon as it is due. */
export function flyLiveOn(s: Scenario, session: LiveSession, visit?: (session: LiveSession) => void): LiveSession {
  const now = (next: LiveSession) => {
    session = next
    visit?.(next)
  }
  const until = session.flight.t + PATIENCE_S
  while (session.phase === 'flying') {
    if (session.flight.t > until) throw new Error('The exercise never ends')
    const said = session.onAir
    if (said && session.flight.t - said.t >= SENTENCE_S) now(lineOver(s, session))
    else if (!said && session.openSinceT !== undefined) {
      now(speak(session, session.lineIndex, rightMessage(s, pilotLine(s, session.lineIndex)), true))
    } else now(tickLive(s, session))
  }
  return session
}

