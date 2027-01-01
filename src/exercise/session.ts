/**
 * Runs an exercise step by step. Everything here is a pure function of the session: no clock, no Vue,
 * no randomness. The interface calls `tick` as time goes by, and the other functions on a click.
 */
import type { Later, PilotLine, RadioLine } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { runwayClue } from './clue'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { visitorOf, whoDoes } from './participants'
import { announce, announcedAfter, asksWing, endsHere, firstStep, insteadOf, isEarly, isLeftOut, knowsRunway, laps, scenarioAt, stepAfter, stepAt, stepBack, textsAt, usualIntent, waitingIntent, wholeRoute, type Announced, type Route } from './route'
import { asSeen, lineAt } from './direction'
import { hasWords, isDeparting, memberOf, sentence, startState, type Scenario } from './scenario'
import { blockerAhead, busy, forcedIntent, givesUp, keepsPlace } from './spacing'
import { talksToTower } from './lander'
import { questionAbout, type Question } from './questions'
import { landerOnFinal, runwayBusy, stillLanding, towerWaits, wrongTurn } from './tower'
import { heedReply, talksAlone, type Message } from './live'
import { makeWay, moveOthers, othersStart, replyName, replyProblems, replySentences, rightReply, slipOf, visitorSlip, type PilotNow, type Reply, type Slip } from './slips'
import { answered, freshSaid, listens, nextLed, placed, startLed, untilRead, type Led } from './follow'
import { nextCall, sightOf, turnNow, type Detour, type OtherCall } from './traffic'
import { withTurn } from './turn'
import { flightDone, flyWing, happened, reachedBy, startWing, stillCheckingIn, wingDone, type WingCall, type Wingman } from './wingmen'
import { comesFromFar } from './visitor'

export interface TrailPoint {
  x: number
  y: number
  altitudeFt: number
  /** Distance flown since the start, in metres. */
  distance: number
}

/** A message heard during the flight, for the radio log. */
export interface Said {
  /** `other`: another aircraft. */
  who: 'pilot' | 'tower' | 'other'
  /** Of the one who talks. The pilot, or the tower, when it is not there. */
  callsign?: string
  /** The tower, to this wingman: the pilot has nothing to answer. */
  to?: string
  text: string
  /** Second of flight. */
  t: number
  /** A message of the pilot that was wrong, or not at the right time. */
  refused?: true
  /** A message of the pilot with nothing wrong in it, but something missing: somebody has asked for it. */
  lacking?: true
  /** On the frequency of the pilot's flight, which the others do not hear. */
  flight?: true
  /** On the frequency of the AWACS. */
  magic?: true
  /** Said while the radio of the pilot was on another frequency: see `live.ts`. */
  unheard?: true
}

/** The mistakes made in one step. A step without a mistake has no score. */
export interface Score {
  /** Index of the step in the exercise. */
  step: number
  lap: number
  actionErrors: number
  radioErrors: number
  /** The messages that were wrong: their places among the lines of the step, once each. */
  missed: number[]
}

interface Checkpoint {
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  log: readonly Said[]
  detours: readonly Detour[]
  wing: readonly Wingman[]
  led?: Led
}

export type Phase =
  /** On the way to the next decision or message. */
  | 'flying'
  | 'decision'
  /** Somebody else has talked: the pilot answers, or lets the flight go on. */
  | 'heard'
  /** Flying the wrong action. */
  | 'consequence'
  /** The wrong action is explained. */
  | 'correction'
  /** Waiting for the pilot's message. */
  | 'radio'
  /** All the lines are said. The interface goes on once they have been heard. */
  | 'radioDone'
  | 'finished'

/** What stops the flight for the pilot to listen. */
export interface Heard {
  /** What the flight goes on with. */
  phase: Phase
  /** Where it begins in the radio log. */
  from: number
  /** The mistake that was made, if any. The interface does not tell it before the pilot has chosen. */
  slip?: Slip
  /** The pilot has let it go, or answered nobody: they know now. */
  told?: 'silent' | 'needless'
  /** The wrong answers so far: from the first one, the pilot has to find the right one. */
  tried?: readonly Reply[]
}

export interface Session extends Announced {
  /** The steps gone through, the present one included. */
  route: Route
  /** Place of the present step in the route: always the last one. */
  stepIndex: number
  /** Everything said on the frequency. */
  log: readonly Said[]
  /** What the others do because of the pilot. */
  detours: readonly Detour[]
  /** The wingmen of the pilot. Alone: empty. */
  wing: readonly Wingman[]
  /** For a pilot who flies the last wingman: the flight of their leader. */
  led?: Led
  phase: Phase
  heard?: Heard
  /** The mistakes of the others so far. */
  slips: readonly Slip[]
  /** While flying: what comes next. */
  next: 'decision' | 'radio' | 'end'
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  /** Orders to give when the aircraft gets there. */
  pending?: Later
  /** Index in the radio lines of the step: the line being worked on. */
  lineIndex: number
  /** What somebody has asked about the message being worked on, which lacked something. */
  question?: Question
  /** While a mistake is shown or explained. */
  mistake?: { optionId: string; untilT: number; resume: Checkpoint }
  scores: Score[]
}

const TRAIL_EVERY_S = 1

const currentStep = (s: Scenario, session: Session) => stepAt(s, session.route, session.stepIndex)

/**
 * The lines of a step. The pilot chooses in the first message: a later chance to do it is only for the real
 * time. A message that asks for more time is there when the place is taken: `intent` says it. So are the lines
 * that are left out: see `unless`.
 */
export function spokenAt(s: Scenario, route: Route, stepIndex: number, intent?: string | null): RadioLine[] {
  const waits = intent !== undefined && waitingIntent(s, route[stepIndex]!) === intent
  return (textsAt(s, route, stepIndex).radio ?? []).filter((x) => !isLeftOut(x, intent) && (x.who !== 'pilot' || !x.optional || waits))
}

export const radioLines = (s: Scenario, session: Session): RadioLine[] => spokenAt(s, session.route, session.stepIndex, session.intent)

/** What a wingman says, and the exchange with the tower that follows. */
const ofWing = ({ callsign, text, flight, then = [] }: WingCall, t: number): Said[] => [
  { who: 'other', callsign, text, t, ...(flight && { flight }) },
  ...then.map((x): Said => (x.who === 'tower' ? { who: 'tower', to: callsign, text: x.text, t } : { who: 'other', callsign, text: x.text, t })),
]

/** For a pilot who follows: what the others have just said. The tower talks to the leader. */
const saidIn = (s: Scenario, led: Led): Said[] => freshSaid(s, led).map(({ who, callsign, text, t, flight }) =>
  ({ who, text, t, ...(callsign && { callsign }), ...(who === 'tower' && { to: memberOf(s.callsign.short, 1) }), ...(flight && { flight }) }))

const ofOther = ({ callsign, text, t }: OtherCall): Said => ({ who: 'other', callsign, text, t })

export function startSession(s: Scenario): Session {
  const flight = startState(s)
  const led = s.leads && startLed(s)
  return settle(s, {
    route: [firstStep(s)],
    stepIndex: 0,
    // The pilot has just taken the frequency: they have heard nobody yet.
    log: [],
    slips: [],
    detours: othersStart(s),
    wing: startWing(s, flight, startOrders(s)),
    phase: 'flying',
    next: 'decision',
    flight,
    orders: startOrders(s),
    trail: [{ x: flight.x, y: flight.y, altitudeFt: flight.altitudeFt, distance: 0 }],
    lineIndex: 0,
    scores: [],
    ...(led && { ...placed(led), log: saidIn(s, led) }),
  })
}

export function extendTrail(trail: TrailPoint[], before: FlightState, after: FlightState): TrailPoint[] {
  if (Math.floor(after.t / TRAIL_EVERY_S) === Math.floor(before.t / TRAIL_EVERY_S)) return trail
  const last = trail.at(-1)
  const gone = last ? Math.hypot(after.x - last.x, after.y - last.y) : 0
  if (last && gone < 0.5) return trail
  return [...trail, { x: after.x, y: after.y, altitudeFt: after.altitudeFt, distance: (last?.distance ?? 0) + gone }]
}

/** Without the weather, the runway in use comes from the others: until one of them has said it, there is nothing to ask the pilot. A leader first talks to the wingmen. */
export const listensForRunway = (s: Scenario, session: Session): boolean => {
  const { route, stepIndex, phase, next, log } = session
  return (s.mission ? stepAt(s, route, stepIndex).decideAt === 'inbound' && session.flight.t >= 0 : stepIndex === Number(asksWing(stepAt(s, route, 0)))) && phase === 'flying' && next === 'decision' && !s.weatherKnown && (whoDoes(s, 'laps') !== undefined || s.heardRunway === true || (s.stops === true && comesFromFar(visitorOf(s)))) && !runwayClue(s, log)
}

/** Stops the aircraft if it has reached the point where the pilot has something to do. */
function settle(whole: Scenario, session: Session): Session {
  const s = scenarioAt(whole, session.route)
  if (session.phase === 'consequence') {
    return session.mistake && session.flight.t >= session.mistake.untilT ? { ...session, phase: 'correction' } : session
  }
  if (session.phase !== 'flying') return session
  if (session.pending && reachedBy(s, session, session.pending.at)) {
    const orders = giveOrders(s, session.flight, session.orders, session.pending.orders)
    session = { ...session, orders, pending: session.pending.then }
  }
  const step = currentStep(s, session)
  if (session.next === 'end') {
    const present = session.route[session.stepIndex]!
    const anywhere = stepBack(s, present) !== undefined || endsHere(s, present)
    const over = anywhere && !isDeparting(s) ? wingDone(session.wing) : flightDone(s, session)
    return over ? { ...session, phase: 'finished' } : session
  }
  if (session.next === 'decision') {
    if (listensForRunway(s, session)) return session
    // Nor does the pilot call before the tower can answer, on the ground. In the air, the aircraft goes on.
    if (session.flight.onGround && opening(radioLines(s, session)).some((x) => stillLanding(s, x, session.flight.t, session.detours))) return session
    // The app waits in place of the pilot: a decision that needs a free place comes once it is free.
    const instead = givesUp(s, step, session.flight, session.orders, session.detours)
    if (instead) {
      const { callsign, where } = blockerAhead(s, step, session.flight, session.orders, session.detours)!
      // Who is on the runway by mistake does not claim it.
      const text = step.waitsFor === 'landing' ? undefined : keepsPlace(s, { callsign, where })
      const now: Session = { ...session, route: insteadOf(s, session.route, instead), ...(text && { log: [...session.log, { who: 'other', callsign, text, t: session.flight.t }] }) }
      return text && s.stops ? { ...now, phase: 'heard', heard: { phase: 'flying', from: session.log.length } } : settle(whole, now)
    }
    const waits = step.waitsFor && busy(s, step.waitsFor, session.flight, session.orders, session.detours)
    return happened(s, session, step.decideAt) && !waits ? { ...session, phase: 'decision' } : session
  }
  if (!step.radioAt || !textsAt(s, session.route, session.stepIndex).radio) return nextStep(whole, session)
  if (!happened(s, session, step.radioAt)) return session
  // Somebody else is on the common frequency: the pilot waits for the end.
  if (session.led?.world.onAir && radioLines(s, session).some((x) => x.who === 'pilot' && !x.flight)) return session
  // Somebody has the place: the pilot has to say that they wait. The app judges it here, as in real time.
  const forced = forcedIntent(s, step, session.flight, session.orders, session.detours)
  if (forced) session = { ...session, ...announce(session, forced, forced) }
  return radioLines(s, session).length ? waitForPilot(s, session) : nextStep(whole, session)
}

/** What the pilot waits for before their first message. Where the tower says why they wait, they talk first. */
const opening = (lines: readonly RadioLine[]) => (lines.some((x) => x.who === 'tower' && x.while) ? lines.slice(0, lines.findIndex((x) => x.who === 'pilot') + 1) : lines)

/** The lines of the tower that this message may be for: the last ones before it, one after the other. Two messages of the pilot may answer the same ones. */
export function asksOf(lines: readonly Pick<RadioLine, 'who'>[], index: number): { from: number; to: number } {
  const to = lines.slice(0, index).findLastIndex((x) => x.who === 'tower') + 1
  return { from: lines.slice(0, to).findLastIndex((x) => x.who === 'pilot') + 1, to }
}

/** Skips the lines of the tower, and of another aircraft: they are heard, not answered on their own. One that is not on the final yet does not say so: time goes on until then. */
function waitForPilot(s: Scenario, session: Session): Session {
  const lines = radioLines(s, session)
  let { lineIndex, log } = session
  const { flight, detours } = session
  for (let line = lines[lineIndex]; line; line = lines[++lineIndex]) {
    const words = line.unlessSaid
    if (words && log.some((x) => x.who === 'pilot' && !x.refused && hasWords(s, x.text, words))) continue
    if (line.who === 'pilot') {
      const asks = asksOf(lines, lineIndex)
      if (line.ifAsked && !lines.slice(asks.from, asks.to).some((ask) => ask.who === 'tower' && log.some((x) => x.who === 'tower' && x.text === s.interpolate(ask.text)))) continue
      if (!words) break
      // The pilot says that they see it once they do.
      if (sightOf(s, flight, detours)?.seen !== false) break
      return { ...session, lineIndex, log, phase: 'flying', next: 'radio' }
    }
    if (wrongTurn(s, line, flight, detours) || runwayBusy(s, line, flight.t, detours) === 'gone') continue
    const lander = landerOnFinal(s, line, flight.t, detours, log)
    if (line.inBase && lander === 'gone') continue
    if (lander === 'wait' || towerWaits(s, line, flight.t, detours, log)) return { ...session, lineIndex, log, phase: 'flying', next: 'radio' }
    log = [...log, { who: line.who, text: s.interpolate(line.text), t: flight.t, ...(line.magic && { magic: true as const }) }]
  }
  return { ...session, lineIndex, log, phase: lineIndex < lines.length ? 'radio' : 'radioDone' }
}

function nextStep(s: Scenario, session: Session): Session {
  const step = session.route[session.stepIndex]!
  const after = stepAfter(s, step, session.intent, session.route)
  if (after === undefined) return settle(s, { ...session, phase: 'flying', next: 'end' })
  const route = [...session.route, after]
  return settle(s, {
    ...session,
    orders: giveOrders(scenarioAt(s, route), session.flight, session.orders, s.exercise.steps[after]!.onTheWay ?? [], session.intent),
    route,
    stepIndex: session.stepIndex + 1,
    ...announcedAfter(s, step, session),
    phase: 'flying',
    next: 'decision',
    lineIndex: 0,
  })
}

/** The steps of the exercise from its beginning to its end, as far as the pilot has announced it. */
export const wholeRouteOf = (s: Scenario, session: Session): Route => wholeRoute(s, session.route, session)

/**
 * The step to show. The engine is on the next step as soon as a message is over, but for the pilot
 * that step begins with its decision: until then, the aircraft is still taking off, for instance.
 */
export const shownStep = ({ phase, heard, next, stepIndex }: Session): number =>
  (heard?.phase ?? phase) === 'flying' && next === 'decision' ? Math.max(stepIndex - 1, 0) : stepIndex

/** Between two moments that need the pilot. */
const onItsWay = (session: Session) => session.phase === 'flying' || session.phase === 'consequence'

/**
 * Is the aircraft moving? It waits while the pilot looks for their sentence, however long that takes. In the air it
 * flies during the messages that are heard, up to the place of the next decision. On the ground it waits: nobody
 * rolls before the end of a clearance. `heard`: somebody is talking now.
 */
export function isMoving(s: Scenario, session: Session, heard = false): boolean {
  s = scenarioAt(s, session.route)
  if (onItsWay(session)) return true
  if (session.phase !== 'radioDone' && !(session.phase === 'radio' && heard)) return false
  const after = stepAfter(s, session.route[session.stepIndex]!, session.intent, session.route)
  const next = after === undefined ? undefined : s.exercise.steps[after]
  return !session.flight.onGround && !(next && (session.led ? happened(s, session, next.decideAt) : reached(s, session.flight, session.orders, next.decideAt)))
}

/** After a message, the aircraft that lands first leaves this much silence, in seconds of flight. They go fast here: a second or two for the pilot. */
const PAUSE_S = 10

/** One step of the simulation. `heard`: see `isMoving`. */
export function tick(whole: Scenario, session: Session, heard = false): Session {
  const s = scenarioAt(whole, session.route)
  if (!isMoving(s, session, heard)) return session
  if (session.led) return tickLed(s, session, session.led)
  const flight = fly(session.flight, session.orders, s.world)
  const flown = flyWing(s, session.wing, { flight, orders: session.orders, astray: session.phase === 'consequence', detours: session.detours })
  const { wing } = flown
  const astray = session.phase === 'consequence'
  const before = { detours: session.detours, owed: [], slips: session.slips, orders: session.orders, wing, route: session.route }
  // Back from a mission: nobody at the airfield is heard yet, nor sees the pilot.
  const far = flight.t < 0
  // Without a stop, nobody could answer: those who come to make a mistake do not move.
  const others = far ? before : s.stops ? moveOthers(s, before, flight, knowsRunway(s, session.route)) : makeWay(s, before, flight) ?? before
  let { detours } = others
  const said: Said[] = [
    ...flown.says.flatMap((x) => ofWing(x, flight.t)),
    ...others.owed.map(({ callsign, text }): Said => ({ who: 'other', callsign, text, t: flight.t })),
  ]
  const call = far ? undefined : nextCall(s, session.flight.t, { flight, orders: session.orders }, detours, wing)
  // A mistake only comes where the flight stops for it: not while a wrong action is shown, nor once the pilot has said everything.
  const pilot = s.stops && s.slips && !astray && session.next !== 'end' ? pilotNow(s, session, flight) : undefined
  let slip = pilot && call && slipOf(s, call, pilot)
  const visit = pilot && !said.length && !call ? visitorSlip(s, { ...others, slips: session.slips }, pilot) : undefined
  if (visit) {
    slip = visit.slip
    if (visit.detour) detours = [...detours, visit.detour]
    said.push({ who: 'other', callsign: slip.callsign, text: slip.heard, t: flight.t })
  }
  const talks = session.phase === 'flying' && !said.length && !call && !stillCheckingIn(session) && flight.t - (session.log.at(-1)?.t ?? 0) >= PAUSE_S
    ? talksToTower(s, flight.t, detours, session.log) : undefined
  const exchange = (talks?.exchange ?? []).map(({ who, text }): Said => ({ who, text, t: flight.t, ...(who === 'other' && { callsign: talks!.callsign }) }))
  const log = call || said.length || exchange.length ? [...session.log, ...said, ...(call ? [ofOther(slip ? { ...call, text: slip.heard } : call)] : []), ...exchange] : session.log
  const now: Session = { ...session, flight, log, detours, wing, trail: extendTrail(session.trail, session.flight, flight) }
  const theyTalk = others.owed.length || call || visit || exchange.length
  if (!theyTalk || !s.stops || astray || session.next === 'end' || !knowsRunway(s, session.route)) return settle(whole, now)
  return { ...now, phase: 'heard', heard: { phase: session.phase, from: session.log.length, ...(slip && { slip }) } }
}

/** The same for a pilot who follows. After a mistake, the flight goes on without them for a moment. */
function tickLed(s: Scenario, session: Session, before: Led): Session {
  const led = untilRead(s, nextLed(s, before))
  const now = { ...session, ...placed(led), ...(session.phase === 'consequence' && { flight: fly(session.flight, session.orders, s.world), orders: session.orders }) }
  const said = saidIn(s, led)
  return settle(s, { ...now, log: said.length ? [...session.log, ...said] : session.log, trail: extendTrail(session.trail, session.flight, now.flight) })
}

// --- What the others say ---------------------------------------------------------------------------

/** The step that the pilot has decided, if any. */
const onStep = (session: Session) => ({ stepIndex: shownStep(session), ordered: session.next !== 'decision' || session.stepIndex > 0 })

/** What the others see of the pilot, on that step. */
function pilotNow(s: Scenario, session: Session, flight: FlightState): PilotNow {
  const { stepIndex, ordered: decided } = onStep(session)
  const right = stepAt(s, session.route, stepIndex).options.find((x) => x.correct)!
  const lines = spokenAt(s, session.route, stepIndex, stepIndex === session.stepIndex ? session.intent : undefined)
  const said = lines.slice(0, stepIndex === session.stepIndex ? session.lineIndex : undefined).findLast((x) => x.who === 'pilot')
  const nth = textsAt(s, session.route, stepIndex).radio?.filter((x) => x.who === 'pilot').findIndex((x) => x === said) ?? -1
  const closes = stepAt(s, session.route, stepIndex).calls?.[nth]?.closes
  return {
    flight,
    does: (order) => decided && right.orders.some((x) => x.do === order),
    // The flight waits for the pilot: an answer takes no time away from their own message. Only an exchange is not cut.
    free: session.phase === 'flying' && knowsRunway(s, session.route),
    alone: talksAlone(s, { route: session.route, stepIndex, ordered: decided }),
    saidFinal: closes !== undefined && 'at' in closes && closes.at === 'shortFinal',
  }
}

/** The exchange that has stopped the flight: what the others have just said. */
export const heardNow = (s: Scenario, { heard, log }: Session): Said[] =>
  (heard ? log.slice(heard.from).filter((x) => x.who !== 'pilot' && !x.flight && x.callsign?.split(' ')[0] !== s.callsign.short) : [])

/** Has somebody made a mistake that the pilot must not let go? The interface does not tell it. */
export const mustAnswer = ({ heard }: Session): boolean => heard?.slip !== undefined && !heard.slip.lenient

/** What the pilot may answer: the same list, whether somebody was wrong or not. None with a tower. */
export function mayAnswer(s: Scenario, session: Session): Reply[] {
  if (!s.slips) return []
  const { log, route } = session
  return replySentences(s, replyName(s, log), talksAlone(s, { route, ...onStep(session) }))
}

/** What to say to the one who has just made a mistake. */
export const rightAnswer = (s: Scenario, { heard, route, flight }: Session): Reply | undefined =>
  heard?.slip && rightReply(scenarioAt(s, route), heard.slip, flight)

const goOnFrom = (s: Scenario, session: Session, { phase, slip }: Heard): Session =>
  settle(s, { ...session, phase, heard: undefined, ...(slip && { slips: [...session.slips, slip] }) })

/** The pilot has nothing to answer. If somebody was wrong, they learn it, and answer after all. */
export function keepQuiet(s: Scenario, session: Session): Session {
  const { heard } = session
  if (session.phase !== 'heard' || !heard || heard.told === 'silent' || heard.tried) return session
  if (!mustAnswer(session) || heard.told) return goOnFrom(s, session, heard)
  return { ...session, heard: { ...heard, told: 'silent' }, scores: countError(session, 'radioErrors') }
}

/** What is wrong with this answer. Nobody was wrong: everything. No words for it, with a tower: the pilot had nothing to say. */
export function answerProblems(s: Scenario, session: Session, message?: Reply): string[] | undefined {
  const slip = session.heard?.slip
  return slip && message && replyProblems(scenarioAt(s, session.route), slip, session.flight, message)
}

/** The pilot answers what they have just heard. `message`: absent with a tower, where they have no words for it. */
export function answerOther(whole: Scenario, session: Session, message?: Reply): Session {
  const { heard, flight: { t } } = session
  if (session.phase !== 'heard' || !heard || heard.told === 'needless') return session
  const s = scenarioAt(whole, session.route)
  const { slip } = heard
  const problems = answerProblems(whole, session, message)
  if (!slip || !message || problems?.length) {
    const log = message ? [...session.log, { who: 'pilot', text: message.text, t, refused: true } as const] : session.log
    return { ...session, log, heard: { ...heard, ...(!slip ? { told: 'needless' } : message && { tried: [...(heard.tried ?? []), message] }) }, scores: countError(session, 'radioErrors') }
  }
  // The other one does it at once, and says so.
  const heeds = heedReply(s, slip)
  return goOnFrom(whole, {
    ...session,
    log: [...session.log, { who: 'pilot', text: message.text, t }, ...(heeds ? [{ who: 'other', callsign: heeds.callsign, text: heeds.text, t } as const] : [])],
    ...(heeds?.path && { detours: [...session.detours, { callsign: heeds.callsign, t, path: heeds.path }] }),
  }, { ...heard, slip: { ...slip, answered: true } })
}

/** Longest time between two decisions, in simulated seconds. Beyond that, the data are wrong. */
const PATIENCE_S = 600
/** A wingman has nothing to decide while the leader waits out of the zone. */
const FOLLOWS_S = 1800

/** Goes straight to the next moment that needs the pilot. `visit` sees what happens on the way. */
export function skipAhead(s: Scenario, session: Session, visit?: (session: Session) => void): Session {
  for (let i = 0; i < (session.led ? FOLLOWS_S : PATIENCE_S) / STEP_S && onItsWay(session); i++) {
    session = tick(s, session)
    visit?.(session)
  }
  if (onItsWay(session)) throw new Error(`Step ${currentStep(s, session).id}: the aircraft never gets there`)
  return session
}

function countError(session: Session, kind: 'actionErrors' | 'radioErrors', nth?: number): Score[] {
  const at = shownStep(session)
  const step = session.route[at]!
  const lap = laps(session.route)[at]!
  const here = session.scores.find((x) => x.step === step && x.lap === lap) ?? { step, lap, actionErrors: 0, radioErrors: 0, missed: [] }
  const others = session.scores.filter((x) => x.step !== step || x.lap !== lap)
  return [...others, { ...here, [kind]: here[kind] + 1, missed: nth === undefined || here.missed.includes(nth) ? here.missed : [...here.missed, nth] }].toSorted((a, b) => a.lap - b.lap || a.step - b.step)
}

export function chooseAction(s: Scenario, session: Session, optionId: string): Session {
  if (session.phase !== 'decision') return session
  const option = currentStep(s, session).options.find((o) => o.id === optionId)
  if (!option) throw new Error(`No option ${optionId}`)
  const { flight, trail, log, detours, wing, led } = session
  const orders = giveOrders(scenarioAt(s, session.route), flight, session.orders, option.orders, session.intent)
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
      resume: { flight, orders: session.orders, trail, log, detours, wing, ...(led && { led }) },
    },
    scores: countError(session, 'actionErrors'),
  }
}

/** After a mistake: back to where the decision was taken. */
export function backToDecision(session: Session): Session {
  if (session.phase !== 'correction' || !session.mistake) return session
  return { ...session, ...session.mistake.resume, phase: 'decision', mistake: undefined }
}

/** Which line of its step the pilot is about to say, among those that other choices would have left out. */
export function lineOfStep(s: Scenario, session: Session): number | undefined {
  const line = radioLines(s, session)[session.lineIndex]
  const index = textsAt(s, session.route, session.stepIndex).radio?.findIndex((x) => x === line) ?? -1
  return index < 0 ? undefined : index
}

export function currentLine(s: Scenario, session: Session): PilotLine | undefined {
  const line = session.phase === 'radio' ? radioLines(s, session)[session.lineIndex] : undefined
  return line?.who === 'pilot' ? line : undefined
}

/** The message was not right. The pilot tries again. `words`: what they said, when the app knows it. `flight`: on the frequency of the flight. `nth`: which line of the step, see `lineOfStep`. */
export function messageMissed(session: Session, words?: string, flight?: true, nth?: number): Session {
  if (session.phase !== 'radio') return session
  const log = words ? [...session.log, { who: 'pilot', text: words, t: session.flight.t, refused: true, ...(flight && { flight }) } as const] : session.log
  return { ...session, log, scores: countError(session, 'radioErrors', nth) }
}

/** What somebody asks after this message. Nothing: it is only wrong, or they have already asked. */
export function questionFor(whole: Scenario, session: Session, message: Message): Question | undefined {
  const s = scenarioAt(whole, session.route)
  const line = currentLine(s, session)
  if (!line || session.question) return undefined
  return questionAbout(s, line, { ...session, answered: radioLines(s, session)[session.lineIndex + 1]?.who === 'tower' }, message)
}

/** The message lacked something: it counts, and somebody asks for it. The pilot answers. */
export function messageAsked(s: Scenario, session: Session, message: Message, nth?: number): Session {
  const question = session.phase === 'radio' ? questionFor(s, session, message) : undefined
  if (!question) return messageMissed(session, message.text, undefined, nth)
  const { t } = session.flight
  const { who, callsign, text } = question
  return { ...session, question, log: [...session.log, { who: 'pilot', text: message.text, t, lacking: true }, { who, text, t, ...(callsign && { callsign }) }], scores: countError(session, 'radioErrors', nth) }
}

/** `intent`: what the pilot announced, for a message that decides what the aircraft does. `words`: what they said. */
export function messagePassed(s: Scenario, session: Session, intent?: string | null, words?: string): Session {
  s = scenarioAt(s, session.route)
  const line = currentLine(s, session)
  if (!line) return session
  const here = lineAt(s, asSeen(s, line, session.flight, session.detours), session.flight)
  const said = usualIntent(here, intent === undefined ? session.intent : intent)
  const text = words ?? withTurn(s.interpolate(sentence(here, said)), turnNow(s, line, session.flight, session.detours))
  return waitForPilot(s, {
    ...session,
    question: undefined,
    lineIndex: session.lineIndex + 1,
    ...(session.led && { led: listens(answered(session.led), text) }),
    ...(said && announce(session, said, waitingIntent(s, session.route[session.stepIndex]!), isEarly(line))),
    log: [...session.log, { who: 'pilot', text, t: session.flight.t, ...(line.flight && { flight: line.flight }) }],
  })
}

/** The exercise ended out of the zone, and the pilot flies back to the airfield. */
export function comeBack(s: Scenario, session: Session): Session {
  const back = stepBack(s, session.route[session.stepIndex]!)
  if (session.phase !== 'finished' || back === undefined) return session
  return settle(s, {
    ...session, route: [...session.route, back], stepIndex: session.stepIndex + 1, intent: undefined, kept: undefined, phase: 'flying', next: 'decision', lineIndex: 0,
  })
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
