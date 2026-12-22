/**
 * Runs an exercise step by step. Everything here is a pure function of the session: no clock, no Vue,
 * no randomness. The interface calls `tick` as time goes by, and the other functions on a click.
 */
import type { EventName, OrderData, PilotLine, RadioLine } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { startState, type Scenario } from './scenario'

export interface TrailPoint {
  x: number
  y: number
  altitudeFt: number
  /** Distance flown since the start, in metres. */
  distance: number
}

export interface Score {
  actionErrors: number
  radioErrors: number
}

interface Checkpoint {
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
}

export type Phase =
  /** On the way to the next decision or message. */
  | 'flying'
  | 'decision'
  /** Flying the wrong action. */
  | 'consequence'
  /** The wrong action is explained. */
  | 'correction'
  /** Waiting for the pilot's message. */
  | 'radio'
  /** All the lines are said. The interface goes on once they have been heard. */
  | 'radioDone'
  | 'finished'

export interface Session {
  stepIndex: number
  phase: Phase
  /** While flying: what comes next. */
  next: 'decision' | 'radio'
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  /** Orders to give when the aircraft gets there. */
  pending?: { at: EventName; orders: OrderData[] }
  /** Index in the radio lines of the step: the line being worked on. */
  lineIndex: number
  /** While a mistake is shown or explained. */
  mistake?: { optionId: string; untilT: number; resume: Checkpoint }
  scores: Score[]
}

const TRAIL_EVERY_S = 1

const currentStep = (s: Scenario, session: Session) => {
  const step = s.exercise.steps[session.stepIndex]
  if (!step) throw new Error(`No step ${session.stepIndex}`)
  return step
}

export const radioLines = (s: Scenario, session: Session): RadioLine[] =>
  s.texts.steps[currentStep(s, session).id]?.radio ?? []

export function startSession(s: Scenario): Session {
  const flight = startState(s)
  return settle(s, {
    stepIndex: 0,
    phase: 'flying',
    next: 'decision',
    flight,
    orders: startOrders(s),
    trail: [{ x: flight.x, y: flight.y, altitudeFt: flight.altitudeFt, distance: 0 }],
    lineIndex: 0,
    scores: s.exercise.steps.map(() => ({ actionErrors: 0, radioErrors: 0 })),
  })
}

export function extendTrail(trail: TrailPoint[], before: FlightState, after: FlightState): TrailPoint[] {
  if (Math.floor(after.t / TRAIL_EVERY_S) === Math.floor(before.t / TRAIL_EVERY_S)) return trail
  const last = trail.at(-1)
  const gone = last ? Math.hypot(after.x - last.x, after.y - last.y) : 0
  if (last && gone < 0.5) return trail
  return [...trail, { x: after.x, y: after.y, altitudeFt: after.altitudeFt, distance: (last?.distance ?? 0) + gone }]
}

/** Stops the aircraft if it has reached the point where the pilot has something to do. */
function settle(s: Scenario, session: Session): Session {
  if (session.phase === 'consequence') {
    return session.mistake && session.flight.t >= session.mistake.untilT ? { ...session, phase: 'correction' } : session
  }
  if (session.phase !== 'flying') return session
  if (session.pending && reached(s, session.flight, session.pending.at)) {
    const orders = giveOrders(s, session.flight, session.orders, session.pending.orders)
    session = { ...session, orders, pending: undefined }
  }
  const step = currentStep(s, session)
  if (session.next === 'decision') {
    return reached(s, session.flight, step.decideAt) ? { ...session, phase: 'decision' } : session
  }
  if (step.radioAt) return reached(s, session.flight, step.radioAt) ? startRadio(s, session) : session
  return nextStep(s, session)
}

function startRadio(s: Scenario, session: Session): Session {
  return waitForPilot(s, { ...session, lineIndex: 0 })
}

/** Skips the lines of the tower: they are heard, not answered on their own. */
function waitForPilot(s: Scenario, session: Session): Session {
  const lines = radioLines(s, session)
  let lineIndex = session.lineIndex
  while (lineIndex < lines.length && lines[lineIndex]?.who === 'tower') lineIndex++
  return { ...session, lineIndex, phase: lineIndex < lines.length ? 'radio' : 'radioDone' }
}

function nextStep(s: Scenario, session: Session): Session {
  if (session.stepIndex + 1 >= s.exercise.steps.length) return { ...session, phase: 'finished' }
  return settle(s, { ...session, stepIndex: session.stepIndex + 1, phase: 'flying', next: 'decision', lineIndex: 0 })
}

/**
 * The step to show. The engine is on the next step as soon as a message is over, but for the pilot
 * that step begins with its decision: until then, the aircraft is still taking off, for instance.
 */
export const shownStep = ({ phase, next, stepIndex }: Session): number =>
  phase === 'flying' && next === 'decision' ? Math.max(stepIndex - 1, 0) : stepIndex

/** Between two moments that need the pilot. */
const onItsWay = (session: Session) => session.phase === 'flying' || session.phase === 'consequence'

/**
 * Is the aircraft moving? In the air it keeps flying during the messages, up to the place of the next
 * decision. On the ground it waits: nobody rolls before the end of a clearance.
 */
export function isMoving(s: Scenario, session: Session): boolean {
  if (onItsWay(session)) return true
  if (session.phase !== 'radio' && session.phase !== 'radioDone') return false
  const next = s.exercise.steps[session.stepIndex + 1]
  return !session.flight.onGround && !(next && reached(s, session.flight, next.decideAt))
}

/** One step of the simulation. */
export function tick(s: Scenario, session: Session): Session {
  if (!isMoving(s, session)) return session
  const flight = fly(session.flight, session.orders, s.world)
  return settle(s, { ...session, flight, trail: extendTrail(session.trail, session.flight, flight) })
}

/** Longest time between two decisions, in simulated seconds. Beyond that, the data are wrong. */
const PATIENCE_S = 600

/** Goes straight to the next moment that needs the pilot. `visit` sees what happens on the way. */
export function skipAhead(s: Scenario, session: Session, visit?: (session: Session) => void): Session {
  for (let i = 0; i < PATIENCE_S / STEP_S && onItsWay(session); i++) {
    session = tick(s, session)
    visit?.(session)
  }
  if (onItsWay(session)) throw new Error(`Step ${currentStep(s, session).id}: the aircraft never gets there`)
  return session
}

function countError(session: Session, kind: keyof Score): Score[] {
  return session.scores.map((score, i) => (i === session.stepIndex ? { ...score, [kind]: score[kind] + 1 } : score))
}

export function chooseAction(s: Scenario, session: Session, optionId: string): Session {
  if (session.phase !== 'decision') return session
  const option = currentStep(s, session).options.find((o) => o.id === optionId)
  if (!option) throw new Error(`No option ${optionId}`)
  const { flight, trail } = session
  const orders = giveOrders(s, flight, session.orders, option.orders)
  if (option.correct) {
    return settle(s, { ...session, orders, pending: option.then, phase: 'flying', next: 'radio' })
  }
  return {
    ...session,
    orders,
    phase: 'consequence',
    mistake: {
      optionId,
      untilT: flight.t + (option.showForS ?? 30),
      resume: { flight, orders: session.orders, trail },
    },
    scores: countError(session, 'actionErrors'),
  }
}

/** After a mistake: back to where the decision was taken. */
export function backToDecision(session: Session): Session {
  if (session.phase !== 'correction' || !session.mistake) return session
  return { ...session, ...session.mistake.resume, phase: 'decision', mistake: undefined }
}

export function currentLine(s: Scenario, session: Session): PilotLine | undefined {
  const line = session.phase === 'radio' ? radioLines(s, session)[session.lineIndex] : undefined
  return line?.who === 'pilot' ? line : undefined
}

/** The message was not right. The pilot tries again. */
export function messageMissed(session: Session): Session {
  return session.phase === 'radio' ? { ...session, scores: countError(session, 'radioErrors') } : session
}

export function messagePassed(s: Scenario, session: Session): Session {
  if (session.phase !== 'radio') return session
  return waitForPilot(s, { ...session, lineIndex: session.lineIndex + 1 })
}

export function leaveRadio(s: Scenario, session: Session): Session {
  return session.phase === 'radioDone' ? nextStep(s, session) : session
}

/** Same seed, same order. Keeps the right answer from always being the first one. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items]
  let state = (seed >>> 0) + 0x9e3779b9
  for (let i = result.length - 1; i > 0; i--) {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0
    state = Math.imul(state ^ (state >>> 12), 0x297a2d39) >>> 0
    const j = state % (i + 1)
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}
