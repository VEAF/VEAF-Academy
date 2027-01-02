/**
 * The real-time mode: the aircraft flies on its own and never waits for the pilot, who only talks on the
 * radio. Like `session.ts`, everything here is a pure function: no clock, no randomness.
 * The interface calls `tickLive` as time goes by, `speak` when the pilot sends a message, and `lineOver`
 * when a sentence has been heard.
 */
import { airfields } from '../data'
import { blocks, type Block, type Call, type EventName, type Exercise, type ExerciseStep, type Later, type PilotLine, type RadioLine } from '../data/schema'
import { step as fly, STEP_S, type FlightState, type Orders } from '../sim/flight'
import { inside as isInside } from '../sim/geo'
import { isOutOfLastTurn, reached } from './events'
import { giveOrders, startOrders } from './orders'
import { whoDoes, whoIs } from './participants'
import { announce, announcedAfter, asksWing, choicesOf, endsHere, firstStep, insteadOf, intentsOf, onceGone, isEarly, isFork, isLeftOut, knowsRunway, laps, scenarioAt, stepAfter, stepAt, stepBack, textsAt, thenGoTo, usualIntent, waitingIntent, withoutChoice, wholeRoute, withoutLander, type Announced, type Route } from './route'
import { hasWords, MAGIC, othersOf, QUIET_MHZ, sentence, startState, startT, wordsOf, type Scenario } from './scenario'
import { runwayClue } from './clue'
import { asksOf, extendTrail, type TrailPoint } from './session'
import { blockerAhead, busy, forcedIntent, givesUp, keepsPlace, mustWait, type Blocker, type Where } from './spacing'
import { talksToTower } from './lander'
import { isAboutLander, landerOnFinal, reasonGone, runwayBusy, stillLanding, towerWaits, wrongTurn } from './tower'
import { firstHas, nextCall, sightOf, turnNow, turnProblem } from './traffic'
import { asSeen, isUnseen, lineAt } from './direction'
import { afterwards, LATE_REPLY_S, moveOthers, othersStart, REPLY_S, replyProblems, rightReply, slipOf, visitorSlip, type OthersState, type Owed, type PilotNow, type Reply, type Slip } from './slips'
import { answerTo, askAgain, questionAbout, tooEarly, type Question } from './questions'
import { givesTurn, offeredTurns, withTurn } from './turn'
import { composeWait, judgeWait } from './waiting'
import { answered as cueAnswered, comeForward, follow, isAway, leaveRoom, listens, nextLed, sayInWorld, startLed, stopTalk, type Led } from './follow'
import { cueOf, flightDone, flyWing, happened, haveChanged, reachedBy, startWing, stillCheckingIn, whyWait, type Wingman } from './wingmen'

/** What is wrong in a message. Nothing in it: the message is right. */
export interface Problems {
  /** Why each part that does not belong there is wrong. */
  whys: string[]
  /** Roles of the missing elements. */
  missing: string[]
  /** Everything is there, but not in the right order. */
  order: boolean
  /** In a call: this part has to come before that one. */
  misplaced?: { first: Block; then: Block }
}

export interface Message {
  text: string
  /** What the pilot announces that the aircraft will do. */
  intent?: string | null
  /** The place it gives, behind another aircraft. Right or wrong depends on where they are: see `turnProblem`. */
  turn?: string
  /** The labels it is made of, when the pilot composed it and it is not one of the right sentences. */
  parts?: string[]
  problems?: Problems
  /** Right, but with something useless in it: why. */
  advice?: string
  /** Useless, and not the message that is due: see `aside` in the data. */
  aside?: true
  /** Not the message that is due: the pilot says that they wait, for an aircraft on this leg. See `waiting.ts`. */
  waits?: Where
  /** For the airfield, in place of a message for the wingmen: on the common frequency, the frequency is not what is wrong. */
  common?: true
  /** Said on the frequency of the pilot's flight. Absent: on the common one. */
  flight?: true
  /** With two radios: the one that the pilot talks on. Absent: the right one. */
  on?: RadioName
  /** Where the aircraft was when the pilot began to prepare it. */
  begun?: FlightState
  /** The line it was prepared for: the flight may go another way before it is sent. */
  about?: LineId
  /** Sent in a mock exam: the tower has it said again when it is wrong, as nothing else tells the pilot that they are not understood. */
  exam?: true
}

export interface Transmission {
  /** `other`: another aircraft. Its line is not in the script. */
  who: 'pilot' | 'tower' | 'other'
  text: string
  /** Who the other aircraft is. */
  callsign?: string
  parts?: string[]
  /** Index in the script of the line it stands for. -1: another aircraft, or an answer to one. */
  line: number
  /** False for a message of the pilot that was wrong or too early: the tower does not answer it. */
  passed: boolean
  /** Nothing was wrong in it, but something was missing: somebody asks for it. */
  lacking?: true
  /** Second of flight when it began. */
  t: number
  /** The pilot told the others that they waited for this one: right, and never due. */
  waitsFor?: string
  /** On the frequency of the AWACS. */
  magic?: true
  /** Said at the airfield while the radio of the pilot was on another frequency. The tower knows it, the pilot does not. */
  unheard?: true
  /** Said by the app, in a part of the exercise that the pilot skipped. */
  byApp?: true
  /** On the frequency of the pilot's flight. It is never on air: nobody else hears it, and the pilot may talk over it. */
  flight?: true
}

/**
 * Did this message of the pilot fail? `passed` is not enough: a late message, or an answer to another aircraft,
 * passes no line, but may be right. What was said over somebody else was never heard.
 */
export const isRefused = ({ faults }: Pick<LiveSession, 'faults'>, { who, text, t }: Transmission): boolean =>
  who === 'pilot' && faults.some((x) => x.kind !== 'over' && x.message?.text === text && x.flight.t === t)

/** A line of an exercise, wherever it is in the script: the script depends on what the pilot announces. */
export interface LineId {
  /** Index of the step in the exercise. */
  step: number
  lap: number
  /** Index in the lines of the step. */
  nth: number
}

const sameLine = (a: LineId, b: LineId) => a.step === b.step && a.lap === b.lap && a.nth === b.nth

export interface Fault {
  /**
   * `busy`: another aircraft is about to use the place. `over`: said while another pilot was talking.
   * `silent`: another one made a mistake, and the pilot said nothing. `needless`: nobody had made one.
   */
  kind: 'wrong' | 'early' | 'late' | 'busy' | 'over' | 'silent' | 'needless'
  line: number
  /** Absent for an answer to another aircraft: it belongs to no step. */
  id?: LineId
  /** The mistake of the other aircraft that the pilot had to answer. */
  slip?: Slip
  message?: Message
  /** Too early: who the leader of a flight still waits for. */
  waits?: string
  /** Who had the place. */
  blocker?: Blocker
  /** The place that the message had to give then. */
  turn?: string
  /** The message was about an aircraft that was still too far to be seen. */
  unseen?: true
  /** Where the aircraft was. */
  flight: FlightState
  /** Too late, but said in the end. Otherwise it was forgotten. */
  saidLate?: true
  /** The pilot had left the frequency of the AWACS. Or they were still on the wrong one: nobody at the airfield could hear them. */
  radio?: 'left' | OffField
  /** Nothing was wrong in the message, but something was missing: what somebody asked. `unanswered`: the pilot did not answer. */
  question?: Question
  unanswered?: true
  /** Only an oversight: it goes to the results, and nobody stops the pilot for it. */
  quiet?: true
  /** Second of flight to go back to for another try. */
  backToT: number
}

/** Where the radio is, when it is not on the frequency of the airfield: with the AWACS, at another airfield, or with nobody. */
/** `notMagic`, `notField`: with two radios, the one for the AWACS or for the airfield is not on it. */
export type OffField = 'onMagic' | 'elsewhere' | 'nobody' | 'notMagic' | 'notField'

export interface LiveSession extends OthersState, Announced {
  /** `stopped`: no clearance, the exercise ends here. */
  phase: 'flying' | 'stopped' | 'finished'
  flight: FlightState
  orders: Orders
  trail: TrailPoint[]
  pending?: Later
  /** The steps gone through, the present one included. */
  route: Route
  /** Place in the route of the step the aircraft has reached: always the last one. */
  stepIndex: number
  /** Who had the place, when the flight had to go around instead of the break. */
  around?: Blocker
  /** The orders of this step are given. On the ground, they wait for the end of the exchange. */
  ordered: boolean
  /** Index in the script of the next line to be said. */
  lineIndex: number
  /** Since when the next line, one of the pilot's, may be said. Absent: too early. */
  openSinceT?: number
  /** Since when that line is due. A pilot may say it a little ahead: see `ahead` in the data. */
  dueSinceT?: number
  /** The window of that line is over. */
  late: boolean
  /**
   * While somebody talked, the window of this line has opened, and the aircraft is maybe past the place where it ends. Kept
   * from then on: the aircraft may be at that place only at that time.
   */
  window?: { id: LineId; sinceT: number; past: boolean }
  /** The aircraft went past the place where the window of that line ends. It may be open for a moment more: see `leastS`. */
  past?: true
  /** The tower has already given this instruction again: the pilot did not answer. */
  asked?: LineId
  /** What somebody asks about this message, which lacked something. `put`: it has been said. `openT`: when it was heard to its end: the time to answer begins. */
  question?: Question & { id: LineId; line: number; put?: true; openT?: number }
  /** What the tower says next, out of the script: the pilot has called too early, in a mock exam. */
  reply?: string
  /** A wrong message was sent in that window. */
  tried: boolean
  /** Since when the aircraft is at a place it cannot pass without a clearance. */
  waitingSinceT?: number
  /** When the last message of the pilot ended. */
  quietSinceT?: number
  /** When the frequency became free again: a window does not end right then. */
  freeSinceT?: number
  /** Who is talking. Nobody else can. */
  onAir?: Transmission
  log: Transmission[]
  faults: Fault[]
  /** The wingmen of the pilot. Alone: empty. */
  wing: readonly Wingman[]
  /** For a pilot who flies the last wingman: the flight of their leader. */
  led?: Led
  /** The other aircraft have been heard, or not, up to this second. */
  heardT: number
}

export type ScriptLine = { stepIndex: number; id: LineId; opens?: EventName; ahead?: EventName } & (
  | { who: 'tower'; line: Exclude<RadioLine, PilotLine> }
  | { who: 'pilot'; line: PilotLine; call: Call }
)

const scripts = new WeakMap<Scenario, WeakMap<Route, ScriptLine[]>>()

/**
 * Every line of these steps, in order. A longer route only adds lines at the end. Without a route: the
 * whole exercise, when the pilot announces nothing special.
 */
export function script(s: Scenario, route: Route = wholeRoute(s, [firstStep(s)])): ScriptLine[] {
  const ofScenario = scripts.get(s) ?? new WeakMap<Route, ScriptLine[]>()
  scripts.set(s, ofScenario)
  const known = ofScenario.get(route)
  if (known) return known
  const lap = laps(route)
  const lines = route.flatMap((stepId, stepIndex) => {
    const step = stepAt(s, route, stepIndex)
    let calls = 0
    return (textsAt(s, route, stepIndex).radio ?? []).map((line, nth): ScriptLine => {
      const id = { step: stepId, lap: lap[stepIndex]!, nth }
      // `opens` is absent when a line answers the one before it.
      if (line.who !== 'pilot') return { who: line.who, line, id, stepIndex, opens: nth === 0 ? step.radioAt : undefined }
      const call = step.calls?.[calls++]
      if (!call) throw new Error(`Step ${step.id}: message ${calls} has no window`)
      return { who: 'pilot', line, call, id, stepIndex, opens: call.opens, ahead: call.ahead }
    })
  })
  ofScenario.set(route, lines)
  return lines
}

/** The steps of the exercise from its beginning to its end, as far as the pilot has announced it. */
export const wholeRouteOf = (s: Scenario, session: LiveSession): Route => wholeRoute(s, session.route, session)
/** The same for its lines. The first ones are those of the steps gone through. */
const wholeScript = (s: Scenario, session: LiveSession) => script(s, wholeRouteOf(s, session))
/** The place of this message in the script of this flight. Nothing: it is over, or the pilot goes another way. */
export function stillToSay(s: Scenario, session: LiveSession, id: LineId): number | undefined {
  const index = wholeScript(s, session).findIndex((x) => sameLine(x.id, id))
  return index >= session.lineIndex ? index : undefined
}

export function startLive(s: Scenario): LiveSession {
  const flight = startState(s)
  const start: LiveSession = {
    phase: 'flying',
    flight,
    orders: { ...startOrders(s), ...(s.radio && !s.mission && { tuned: QUIET_MHZ }), ...(s.handover && { presets: presetsBefore(s) }) },
    trail: [{ x: flight.x, y: flight.y, altitudeFt: flight.altitudeFt, distance: 0 }],
    route: [firstStep(s)],
    stepIndex: 0,
    ordered: false,
    lineIndex: 0,
    late: false,
    tried: false,
    // The pilot has just taken the frequency: they have heard nobody yet.
    log: [],
    faults: [],
    heardT: 0,
    slips: [],
    detours: othersStart(s, true),
    wing: startWing(s, flight, startOrders(s)),
    owed: [],
  }
  return talk(s, s.leads ? follow(s, start, startLed(s)) : start)
}

// --- Time ------------------------------------------------------------------------------------------

/** Picking words takes longer than saying them: time slows down meanwhile. */
const COMPOSING_SPEED = 0.5

/** While the pilot holds the button to get to the next call sooner. */
export const FAST_SPEEDS = [5, 10, 20] as const
export type FastSpeed = (typeof FAST_SPEEDS)[number]
/** Back to the parking with a tower: nothing happens on the way, and the pilot has one more call to make there. */
export const TAXI_SPEED = 10

/** Seconds of flight in one real second. A sentence that is heard lasts its own time: to go faster, the pilot cuts it. */
export function timeRate(now: { paused?: boolean; composing?: boolean; fast?: FastSpeed; talking?: boolean }): number {
  if (now.paused) return 0
  if (now.composing) return COMPOSING_SPEED
  return now.talking ? 1 : now.fast ?? 1
}

/**
 * The pilot goes faster while somebody talks: the sentence stops there, and counts as heard to its end. The others who
 * were waiting to talk follow the rule of a fast flight: `visit` sees each one on air once.
 */
export function cutShort(s: Scenario, session: LiveSession, visit?: (session: LiveSession) => void): LiveSession {
  session = lineOver(s, session, true)
  while (isOthers(session.onAir)) {
    visit?.(session)
    session = lineOver(s, session, true)
  }
  return session
}

/** Does this concern another aircraft, or a wingman, whom the tower also answers? The exercise of the pilot goes on. */
export const isOthers = (said: Transmission | undefined): said is Transmission => said !== undefined && (said.who === 'other' || (said.who === 'tower' && said.line < 0))

/** Seconds that a sentence lasts when nobody hears it: the time to read it. */
export const silentS = ({ text }: Pick<Transmission, 'text'>): number => 1.9 + 0.06 * text.length

/**
 * Lets this much flying time go by, in whole steps, and gives back what is left of it. `visit` sees every
 * step. Somebody starts to talk: it stops there, or a fast flight would go on for seconds under the first words.
 * `fast`: another aircraft does not stop it. Its message goes straight to the log, and `visit` sees it on air once.
 * Without the voices, nobody stops it, and each sentence keeps the frequency busy for `silentS`.
 */
export function flyFor(s: Scenario, session: LiveSession, seconds: number, visit: (session: LiveSession) => void, fast = false, voices = true): number {
  for (; seconds >= STEP_S && session.phase === 'flying'; seconds -= STEP_S) {
    const quiet = !session.onAir
    session = tickLive(s, session, fast)
    visit(session)
    if (!voices) {
      const { onAir, flight } = session
      if (onAir && flight.t - onAir.t >= silentS(onAir)) visit((session = lineOver(s, session, fast)))
      continue
    }
    while (fast && quiet && isOthers(session.onAir)) visit((session = lineOver(s, session, fast)))
    if (quiet && session.onAir) return 0
  }
  return seconds
}

/** The step of the last right message of the pilot. They may have passed it a little ahead of the step. */
function lastSaid(s: Scenario, session: LiveSession): ExerciseStep | undefined {
  const said = session.log.findLast((x) => x.who === 'pilot' && x.passed)
  if (!said) return undefined
  const line = script(s, session.route)[said.line] ?? wholeScript(s, session)[said.line]
  return line && s.exercise.steps[line.id.step]
}

/** One step of the simulation. `fast`: the pilot is not listening, so no other aircraft begins a mistake. */
export function tickLive(s: Scenario, session: LiveSession, fast = false): LiveSession {
  if (session.phase !== 'flying') return session
  s = scenarioAt(s, session.route)
  if (session.led) {
    const next = follow(s, session, nextLed(s, isDone(s, session) ? cueAnswered(session.led) : session.led, fast))
    return isAway(next.led!) ? { ...next, phase: 'finished' } : steer(s, talk(s, { ...next, trail: extendTrail(session.trail, session.flight, next.flight) }, fast))
  }
  const flight = fly(session.flight, session.orders, s.world)
  const { wing, says } = flyWing(s, session.wing, { flight, orders: session.orders, detours: session.detours })
  const common = says.filter((x) => !x.flight)
  const owed = common.length ? [...session.owed, ...common] : session.owed
  const between = says.filter((x) => x.flight).map((x): Transmission => ({ ...x, who: 'other', line: -1, passed: false, t: flight.t, ...(!hearsWing(s, session) && { unheard: true as const }) }))
  const log = between.length ? [...session.log, ...between] : session.log
  const flown = { ...session, flight, wing, owed, log, trail: extendTrail(session.trail, session.flight, flight) }
  // Back from a mission: nobody at the airfield sees the pilot yet.
  if (flight.t < 0) return steer(s, talk(s, flown, fast))
  return steer(s, talk(s, moveOthers(s, flown, flight, knowsRunway(s, session.route), lastSaid(s, session)), fast))
}

/** What the leader waits for is said, or the pilot has let its time go by. */
function isDone(s: Scenario, session: LiveSession): boolean {
  const cue = session.led!.world.wing.at(-1)!.cue
  if (!cue) return false
  const index = wholeScript(s, session).findIndex((x) => x.opens && cueOf[x.opens] === cue)
  return session.lineIndex > index || (session.lineIndex === index && session.late)
}

// --- The aircraft ----------------------------------------------------------------------------------

/** The clearance is the last thing that the tower says in a step, with one number or the other: see `turn`. */
function clears(session: LiveSession, stepIndex: number, lines: ScriptLine[]): (index: number) => boolean {
  const last = lines.findLastIndex((x) => x.who === 'tower' && x.stepIndex === stepIndex && !leftOut(session, x))
  return (index) => index >= 0 && (index === last || (hasTurn(lines[last]) && lines[index]?.stepIndex === stepIndex && hasTurn(lines[index])))
}
const hasTurn = (x?: ScriptLine) => x?.who === 'tower' && x.line.turn !== undefined
const answered = (session: LiveSession, stepIndex: number, lines: ScriptLine[]): boolean => {
  const isClearance = clears(session, stepIndex, lines)
  return session.log.some((x) => x.who === 'tower' && isClearance(x.line))
}

/** Is the pilot saying the last thing before the clearance? It comes before the aircraft is in the zone. */
function aboutToClear(session: LiveSession, stepIndex: number, lines: ScriptLine[]): boolean {
  const { onAir } = session
  if (onAir?.who !== 'pilot' || !onAir.passed) return false
  const next = lines.findIndex((x, i) => i > onAir.line && !leftOut(session, x))
  return clears(session, stepIndex, lines)(next)
}

/** Is this step the one of a pilot who waits out of the zone? */
const waitsThere = ({ options }: ExerciseStep) => options.some((x) => x.correct && x.orders.some((y) => y.do === 'waitOutside'))

/** Where the clearance for this step comes from: the step before, or an older one. */
function askedIn(s: Scenario, { route, stepIndex }: LiveSession, from?: string): number {
  const index = from ? route.findLastIndex((x) => s.exercise.steps[x]!.id === from) : stepIndex
  // Another step may have taken its place: see `ifPassed`.
  return index < 0 ? stepIndex : index
}

/** An aircraft that turns out of the zone goes to the downwind leg as soon as the tower lets it in: the way there begins anywhere. */
function leavesCircle(s: Scenario, session: LiveSession, { needsClearance, options }: ExerciseStep, lines: ScriptLine[]): boolean {
  const toDownwind = options.some((x) => x.correct && x.orders.some((y) => y.do === 'goTo' && y.place === 'downwind'))
  return toDownwind && needsClearance !== undefined && session.orders.lateral.mode === 'fullTurn' && answered(session, askedIn(s, session, needsClearance.from), lines)
}

/** The second when the tower told the pilot to wait out of the zone, and whether it has called back since. Nothing: it has not told them. */
export function toldToWait(s: Scenario, session: LiveSession): { sinceT: number; over: boolean } | undefined {
  s = scenarioAt(s, session.route)
  const { route, stepIndex } = session
  const after = stepAfter(s, route[stepIndex]!, session.intent, route)
  const flown = route.findIndex((x, i) => i <= stepIndex && waitsThere(s.exercise.steps[x]!))
  const place = flown >= 0 ? flown : after !== undefined && waitsThere(s.exercise.steps[after]!) ? stepIndex + 1 : undefined
  if (place === undefined) return undefined
  const lines = script(s, route)
  const told = lines.findLastIndex((x) => x.who === 'tower' && x.stepIndex === place - 1 && !leftOut(session, x))
  const sinceT = session.log.find((x) => x.who === 'tower' && x.line === told)?.t
  return sinceT === undefined ? undefined : { sinceT, over: place < stepIndex || (place === stepIndex && answered(session, stepIndex, lines)) }
}

/** On its way down from above the control zone, to the highest altitude of the arrivals: the pilot has nothing to decide. */
export function descendsToZone({ transitMaxFt, zone }: Scenario, { phase, flight, orders: { vertical } }: LiveSession): boolean {
  if (phase !== 'flying' || !zone || transitMaxFt === undefined || vertical.mode !== 'altitude' || flight.altitudeFt <= transitMaxFt + 50) return false
  const { ft, later } = vertical
  return (later && flight.t >= later.t ? later.ft : ft) === transitMaxFt && !isInside(zone.corners, flight)
}

/** Why the aircraft stays out of the zone. `tower`: since when it has been told to. `clearance`: nobody has let it in yet. */
export function whyOutside(s: Scenario, session: LiveSession): { why: 'tower'; sinceT: number } | { why: 'clearance' } | undefined {
  if (session.phase !== 'flying') return undefined
  const told = toldToWait(s, session)
  if (told && !told.over) return { why: 'tower', sinceT: told.sinceT }
  return session.waitingSinceT !== undefined && session.orders.lateral.mode === 'fullTurn' ? { why: 'clearance' } : undefined
}

/** Gives the right orders at each step. */
function steer(s: Scenario, session: LiveSession): LiveSession {
  if (session.phase !== 'flying') return session
  const { flight, pending } = session
  if (pending && reachedBy(s, session, pending.at)) {
    session = { ...session, orders: giveOrders(s, flight, session.orders, pending.orders), pending: pending.then }
  }
  const step = stepAt(s, session.route, session.stepIndex)
  const lines = script(s, session.route)
  if (!session.ordered) {
    // On the ground, nobody rolls before the end of the exchange, or before its time is over. A message
    // whose time has not come yet does not hold the aircraft.
    const line = lines[session.lineIndex]
    const due = line && (session.openSinceT !== undefined || !line.opens || line.opens === 'now')
    const talking = (session.onAir && !isOthers(session.onAir)) || (due && !session.late)
    // Somebody else is about to use the place: only a message that passed lets the aircraft go.
    const waiting = step.waitsFor && line?.stepIndex === session.stepIndex
    // Once they have said their break, it is theirs. While a message is on air: a moment later.
    // On the short final, the pilot has nothing to say: they land, or they go around.
    const lands = step.waitsFor === 'landing'
    const instead = waiting || lands ? givesUp(s, step, flight, session.orders, session.detours) : undefined
    if (instead && lands) return session.onAir ? session : { ...session, route: insteadOf(s, session.route, instead) }
    if (instead && !session.onAir) {
      const around = blockerAhead(s, step, flight, session.orders, session.detours)!
      const text = keepsPlace(s, around)
      return { ...goTo(session, session.lineIndex), route: insteadOf(s, session.route, instead), around, ...(text && { owed: [...session.owed, { callsign: around.callsign, text }] }) }
    }
    if ((flight.onGround || waiting) && talking) return session
    if (waiting && busy(s, step.waitsFor!, flight, session.orders, session.detours)) return session
    const right = step.options.find((o) => o.correct)
    if (!right) throw new Error(`Step ${step.id} has no right answer`)
    // The wingmen are asked by the words of the leader, and never without them: see `speak`. The pilot changes the frequency: see `tune`.
    const mine = right.orders.filter((x) => x.do !== 'checkIn' && x.do !== 'tune')
    session = { ...session, ordered: true, orders: giveOrders(s, flight, session.orders, mine, session.intent), pending: right.then }
  }
  const present = session.route[session.stepIndex]!
  // The way depends on what the pilot is about to say: not before their time is over.
  const open = script(s, session.route)[session.lineIndex]
  const undecided = open?.who === 'pilot' && choicesOf(open.line).length > 0 && !open.line.optional && open.stepIndex === session.stepIndex && session.openSinceT !== undefined
  if (isFork(s, present) && undecided && !session.late && !session.onAir?.passed) return session
  // The leader waits for the wingmen, then says that the runway is free, or that everybody is off the ground.
  if ((step.radioAt === 'flightClear' || step.radioAt === 'flightAirborne') && open?.stepIndex === session.stepIndex && !session.late) return session
  // Back from a mission, the aircraft flies straight on: each step waits for the end of its exchange, or of its time.
  if (flight.t < 0 && open && open.stepIndex <= session.stepIndex && !session.late) return session
  const after = stepAfter(s, present, session.intent, session.route)
  const next = after === undefined ? undefined : s.exercise.steps[after]
  // The next step may be the one that changes the runway.
  const then = after === undefined ? s : scenarioAt(s, [...session.route, after])
  // Not while a message of this step, or of one before it, is still to come: the tower may give the way.
  if (next?.onTheWay && !session.onAir && !(open && open.stepIndex <= session.stepIndex)) {
    session = { ...session, orders: giveOrders(then, flight, session.orders, next.onTheWay, session.intent) }
  }
  // In the air, nothing waits for the end of an exchange but the radio itself.
  if (next && isHandover(s, next) && (session.onAir ? !isOthers(session.onAir) : open && open.stepIndex <= session.stepIndex && !session.late)) return session
  if (after === undefined || !next || !(happened(then, session, next.decideAt) || leavesCircle(s, session, next, lines))) return session
  if (next.needsClearance) {
    const { from, waitS, meanwhile, instead } = next.needsClearance
    const asked = askedIn(s, session, from)
    const talking = session.onAir && !isOthers(session.onAir)
    // The clearance is being said, or about to be. In the air, there is no time to hear the end of it: who has to wait turns at once.
    const cleared = answered(session, asked, lines)
    if (talking && (cleared ? !meanwhile || !waitsThere(next) : (!meanwhile && !instead) || (!waitsThere(next) && aboutToClear(session, asked, lines)))) return session
    if (!cleared) {
      // Once: a pilot who never calls does not turn there forever.
      if (instead && !session.route.some((i) => s.exercise.steps[i]!.id === instead)) return { ...session, route: thenGoTo(s, session.route, instead), stepIndex: session.stepIndex + 1, ordered: false }
      // The tower waits for the runway: the pilot is not the one who keeps everybody waiting.
      if (!talking && flight.onGround && ((step.radioAt === 'firstClear' && !firstHas(s, 'firstClear', flight.t, session.detours)) || (open && stillLanding(s, open.line, flight.t, session.detours)))) return { ...session, waitingSinceT: undefined }
      const since = session.waitingSinceT ?? flight.t
      if (talking) return { ...session, orders: giveOrders(s, flight, session.orders, meanwhile!, session.intent), waitingSinceT: since }
      if (meanwhile) session = { ...session, orders: giveOrders(s, flight, session.orders, meanwhile, session.intent) }
      return { ...session, waitingSinceT: since, phase: flight.t - since >= waitS ? 'stopped' : 'flying' }
    }
  }
  return {
    ...session,
    route: [...session.route, after],
    stepIndex: session.stepIndex + 1,
    ...announcedAfter(s, present, session),
    ordered: false,
    waitingSinceT: undefined,
  }
}

// --- The radio -------------------------------------------------------------------------------------

const opened = (s: Scenario, session: LiveSession, x: ScriptLine, event: EventName) =>
  (session.stepIndex > x.stepIndex || (session.stepIndex === x.stepIndex && (session.ordered || event === 'now'))) &&
  happened(s, session, event)

/** Is the aircraft arriving where this message is due, in the step before or in the same one? */
const nearly = (s: Scenario, session: LiveSession, x: ScriptLine) =>
  x.ahead !== undefined && (x.stepIndex === session.stepIndex + 1 || (x.stepIndex === session.stepIndex && session.ordered)) && happened(s, session, x.ahead)

/** Is this line left out, because of what the pilot has announced? */
const leftOut = ({ intent }: Announced, { line }: ScriptLine) => isLeftOut(line, intent)
/** Has the pilot already said what this message is about? */
const saidBefore = (s: Scenario, { log }: LiveSession, { line }: ScriptLine): boolean =>
  line.unlessSaid !== undefined && log.some((x) => x.who === 'pilot' && (x.passed || x.lacking) && hasWords(s, x.text, line.unlessSaid!))
/** An answer to something that the tower has left out. */
function unasked(s: Scenario, session: LiveSession, x: ScriptLine): boolean {
  if (x.who !== 'pilot' || !x.line.ifAsked) return false
  const lines = wholeScript(s, session)
  const { from, to } = asksOf(lines, lines.findIndex((z) => sameLine(z.id, x.id)))
  return session.lineIndex >= to && !session.log.some((y) => y.who === 'tower' && y.line >= from && y.line < to)
}
/** The tower has given the other number in this step: neither this one nor its read-back will be heard. */
function otherTurn(s: Scenario, { route, log }: LiveSession, x: ScriptLine): boolean {
  const radio = s.texts.steps[s.exercise.steps[x.id.step]!.id]?.radio ?? []
  if (!radio.some((y) => y.who === 'tower' && y.turn)) return false
  const lines = script(s, route)
  const own = x.who === 'tower' ? x.id.nth : x.id.nth - 1
  return radio[own]?.who === 'tower' && log.some(({ who, line }) => who === 'tower' && hasTurn(lines[line]) && lines[line]!.stepIndex === x.stepIndex && lines[line]!.id.nth !== own)
}
/** Nobody waits for this line: the pilot has announced something else, or has already said it, or the tower has not asked for it. */
const needless = (s: Scenario, session: LiveSession, x: ScriptLine) => leftOut(session, x) || saidBefore(s, session, x) || otherTurn(s, session, x) || unasked(s, session, x)
/** The window ends there. */
const isPast = (s: Scenario, { flight, orders, detours }: LiveSession, at: EventName) =>
  at === 'firstPassed' ? firstHas(s, at, flight.t, detours) : reached(s, flight, orders, at)

const goTo = (session: LiveSession, lineIndex: number): LiveSession => ({
  ...session, lineIndex, openSinceT: undefined, dueSinceT: undefined, past: undefined, late: false, tried: false, question: undefined,
})

/** Is this the last step, with the aircraft where the exercise ends? */
function atTheEnd(s: Scenario, session: LiveSession): boolean {
  const step = session.route[session.stepIndex]!
  if (stepAfter(s, step, session.intent, session.route) !== undefined) return false
  const { endsPast } = s.exercise.steps[step]!
  if (endsPast && !reached(s, session.flight, session.orders, endsPast)) return false
  if (stepBack(s, step) !== undefined || endsHere(s, step)) return true
  return !s.exercise.endsAt || (session.ordered && flightDone(s, session))
}

/** Every message is passed: the pilot has nothing left to do but look at the aircraft. */
export const nothingLeft = (s: Scenario, session: LiveSession): boolean =>
  session.phase === 'flying' && (!session.onAir || isOthers(session.onAir)) && session.lineIndex >= wholeScript(s, session).length

/** Back to the parking, until it is time for the last message: a long taxi, where nothing happens. */
export function taxiesHome(s: Scenario, session: LiveSession): boolean {
  s = scenarioAt(s, session.route)
  const step = stepAt(s, session.route, session.stepIndex)
  // Without a controller, the last message is a step of its own.
  const next = stepAfter(s, session.route[session.stepIndex]!, session.intent, session.route)
  const thenCalls = next !== undefined && s.exercise.steps[next]!.decideAt === 'flightParked' && (wholeScript(s, session)[session.lineIndex]?.stepIndex ?? 0) > session.stepIndex
  return (step.radioAt === 'flightParked' || thenCalls) && session.ordered && session.phase === 'flying' && !session.onAir && session.openSinceT === undefined && !happened(s, session, 'flightParked')
}

/** The exercise ended out of the zone, and the pilot flies back to the airfield. */
export function comeBack(s: Scenario, session: LiveSession): LiveSession {
  const back = stepBack(s, session.route[session.stepIndex]!)
  if (session.phase !== 'finished' || back === undefined) return session
  const next = goTo(session, script(s, session.route).length)
  const others = { slip: undefined, owed: [], sees: undefined }
  return { ...next, ...others, phase: 'flying', route: [...session.route, back], stepIndex: session.stepIndex + 1, intent: undefined, kept: undefined, ordered: false }
}

/** Goes to the results without waiting for the aircraft. */
export const finishNow = (s: Scenario, session: LiveSession): LiveSession =>
  nothingLeft(s, session) ? { ...session, phase: 'finished' } : session

/** While somebody talks: what the window of the next line has reached. What is on air right now is not the next line any more. */
function watchWindow(s: Scenario, session: LiveSession): LiveSession {
  const lines = wholeScript(s, session)
  const { onAir } = session
  const index = lines.findIndex((x, i) => i >= (onAir?.passed ? onAir.line + 1 : session.lineIndex) && !needless(s, session, x))
  const now = lines[index]
  if (now?.who !== 'pilot') return session
  const { closes } = now.call
  const known = session.window && sameLine(session.window.id, now.id) ? session.window : undefined
  if (known?.past || (known && !('at' in closes))) return session
  const here = index === session.lineIndex && session.openSinceT !== undefined
  const open = known !== undefined || here
  if (!open && !opened(s, session, now, now.opens ?? 'now') && !nearly(s, session, now)) return session
  const past = 'at' in closes && ((here && session.past === true) || isPast(s, session, closes.at))
  return known?.past === past ? session : { ...session, window: { id: now.id, sinceT: known?.sinceT ?? (here ? session.openSinceT! : session.flight.t), past } }
}

/** Moves the exchange on: the tower speaks when it has to, windows open and close. */
function talk(s: Scenario, session: LiveSession, fast = false): LiveSession {
  if (session.phase !== 'flying') return session
  if (session.onAir) return watchWindow(s, session)
  const { question, reply } = session
  if (reply) return transmit({ ...session, reply: undefined }, { who: 'tower', text: reply, line: -1, passed: false, t: session.flight.t })
  if (question && !question.put) {
    const { who, callsign, text, line } = question
    const said = { text, passed: false, t: session.flight.t }
    return transmit({ ...session, question: { ...question, put: true } }, who === 'tower' ? { ...said, who, line, ...(isMagic(s, session, line) && { magic: true as const }) } : { ...said, who, callsign, line: -1 })
  }
  session = closeSlip(s, session)
  const there = session.owed.find((x) => x.changed)
  if (there) {
    const marks = there.magic && { magic: true as const }
    const heard = otherSays({ ...session, owed: session.owed.filter((x) => x !== there) }, there.callsign, there.text)
    const onAir = { ...heard.onAir!, ...marks }
    if (there.magic ? stationOn(s, session, 'uhf') === 'magic' : stationOn(s, session, 'vhf') === 'field') return { ...heard, onAir, log: [...heard.log.slice(0, -1), onAir] }
    session = { ...heard, onAir: undefined, log: [...heard.log.slice(0, -1), { ...onAir, unheard: true }] }
  }
  if (changesRadio(s) && !hearsField(s, session) && session.flight.t >= 0) session = talkWithoutPilot(s, session)
  const talking = s.leads ? undefined : othersTalk(s, session, fast)
  if (talking) return watchWindow(s, talking)
  // With the steps to come: the next message may be passed a little ahead of its step.
  const lines = wholeScript(s, session)
  // The aircraft is already at the place of a later exchange: this one will never be finished.
  // Except when the pilot still has time to talk: the later window opens right after.
  // Or when it was their turn while somebody else was talking.
  const missed = session.window && lines[session.lineIndex] && sameLine(session.window.id, lines[session.lineIndex]!.id)
  const stillTime = (session.openSinceT !== undefined || missed) && !session.late
  // A message that may be left out does not count, unless somebody has the place: then the pilot has to ask for more time.
  const counts = (x: ScriptLine) => !leftOut(session, x) && (x.who !== 'pilot' || !x.line.optional || (x.stepIndex === session.stepIndex && forcedIntent(s, stepAt(s, session.route, x.stepIndex), session.flight, session.orders, session.detours) !== undefined))
  const later = stillTime ? -1 : lines.findIndex((x, i) => i > session.lineIndex && x.opens && counts(x) && (opened(s, session, x, x.opens) || (session.late && nearly(s, session, x))))
  if (later >= 0) session = goTo(session, later)

  const now = lines[session.lineIndex]
  if (now && needless(s, session, now)) return talk(s, goTo(session, session.lineIndex + 1), fast)
  if (now?.who === 'pilot' && now.line.unlessSaid && firstHas(s, 'firstPassed', session.flight.t, session.detours)) {
    // Too late. The tower does without it, and it counts only if the pilot had the time.
    const { flight, openSinceT = flight.t } = session
    const fault: Fault = { kind: 'late', quiet: true, line: session.lineIndex, id: now.id, flight, backToT: Math.max(openSinceT - 1, startT(s)) }
    const counts = !session.tried && flight.t - openSinceT >= HESITATES_S
    return talk(s, goTo(counts ? { ...session, faults: [...session.faults, fault] } : session, session.lineIndex + 1), fast)
  }
  // Only for a pilot who has not said what they do next, and nobody blames them for leaving it out.
  if (now?.who === 'pilot' && now.line.optional) {
    const { closes } = now.call
    const here = session.stepIndex === now.stepIndex
    // The one who asks for more time has something else to announce too: it does not count here.
    const waits = waitingIntent(s, wholeRouteOf(s, session)[now.stepIndex]!)
    const said = waits ? session.intent === waits : session.intent !== undefined && !session.early
    // Who asked for a 360 at the last moment is already where the message of that 360 closes: it has not begun. The flights of before stay as they were.
    const closed = 'at' in closes && (!waits || !whoDoes(s, 'moves') || opened(s, session, now, now.opens ?? 'now')) && reached(s, session.flight, session.orders, closes.at)
    const past = (here && said) || session.stepIndex > now.stepIndex || closed
    if (past) {
      // Unless they had to: somebody has the place, and the aircraft goes there.
      const step = stepAt(s, wholeRouteOf(s, session), now.stepIndex)
      const forced = !said && here && forcedIntent(s, step, session.flight, session.orders, session.detours) !== undefined
      if (forced && justFree(session)) return session.openSinceT === undefined ? { ...session, openSinceT: session.flight.t } : session
      const fault: Fault = { kind: 'busy', line: session.lineIndex, id: now.id, blocker: blockerAhead(s, step, session.flight, session.orders, session.detours), flight: session.flight, backToT: session.openSinceT ?? Math.max(session.flight.t - STALE_S, startT(s)) }
      return talk(s, goTo(forced ? { ...session, faults: [...session.faults, fault] } : session, session.lineIndex + 1), fast)
    }
  }
  // Nothing more to say in this step.
  if (!now) return atTheEnd(s, session) ? { ...session, phase: 'finished' } : session
  const { t } = session.flight
  const seen = session.window && sameLine(session.window.id, now.id) ? session.window : undefined
  const due = !now.opens || opened(s, session, now, now.opens)
  if (session.openSinceT === undefined) {
    if (!due && !seen && !nearly(s, session, now)) return session
    if (now.who !== 'pilot') {
      if (wrongTurn(s, now.line, session.flight, session.detours) || runwayBusy(s, now.line, t, session.detours) === 'gone') return talk(s, goTo(session, session.lineIndex + 1), fast)
      const lander = landerOnFinal(s, now.line, t, session.detours, session.log)
      // The pilot is not the one who keeps everybody waiting.
      const waiting = { ...session, waitingSinceT: undefined }
      if (lander === 'wait' || towerWaits(s, now.line, t, session.detours, session.log)) return waiting
      // The aircraft that was the reason has landed since: the tower has nothing against it any more.
      const usual = reasonGone(s, now.line, t, session.detours)
      if (usual) return now.stepIndex === session.stepIndex ? talk(s, { ...waiting, route: onceGone(s, session.route, usual) }, fast) : waiting
      // A pilot who took their time: the runway has to be free, then it is a departure like any other.
      const { ifPassed } = stepAt(s, session.route, session.stepIndex)
      if (lander === 'gone') {
        if (now.line.inBase) return talk(s, goTo(waiting, session.lineIndex + 1), fast)
        if (!firstHas(s, 'firstClear', t, session.detours)) return waiting
        const base = lines.findIndex((x) => x.stepIndex === now.stepIndex && x.who === 'tower' && x.line.inBase)
        // The pilot has not heard of it at all: up to there, the usual step has the same lines.
        if (!session.log.some((x) => x.line === base)) return talk(s, { ...goTo(waiting, base), route: withoutLander(s, session.route) }, fast)
        if (!ifPassed || now.stepIndex !== session.stepIndex) return waiting
        const rest = lines.filter((x) => x.stepIndex <= now.stepIndex).length
        return talk(s, { ...goTo(waiting, rest), route: thenGoTo(s, session.route, ifPassed), stepIndex: session.stepIndex + 1, ordered: false }, fast)
      }
      if (now.line.whileComes && ifPassed && now.stepIndex === session.stepIndex && firstHas(s, 'firstPassed', t, session.detours)) {
        if (!firstHas(s, 'firstClear', t, session.detours)) return waiting
        return talk(s, { ...goTo(waiting, session.lineIndex + 1), route: thenGoTo(s, session.route, ifPassed), stepIndex: session.stepIndex + 1, ordered: false }, fast)
      }
      return transmit(session, { who: now.who, text: s.interpolate(now.line.text), line: session.lineIndex, passed: true, t, ...(now.line.magic && { magic: true as const }) })
    }
    session = { ...session, openSinceT: t }
  }
  // The time to talk is counted once the place is free.
  const { waitsFor } = stepAt(s, wholeRouteOf(s, session), now.stepIndex)
  // Nor while the pilot has to answer somebody else.
  if (session.slip || (waitsFor && busy(s, waitsFor, session.flight, session.orders, session.detours))) session = { ...session, dueSinceT: undefined }
  else if (due && session.dueSinceT === undefined) session = { ...session, dueSinceT: t }
  const last = session.lineIndex === lines.length - 1 && atTheEnd(s, session)
  // A pilot who never asked: the tower has nothing to answer, and the exercise ends there.
  const overHere = last || (Boolean(now.opens) && now.stepIndex === session.stepIndex && stepBack(s, session.route[session.stepIndex]!) === undefined && atTheEnd(s, session))
  if (session.late && overHere) return { ...session, phase: 'finished' }
  if (now.who !== 'pilot' || session.late) return session
  // Until the other aircraft has passed, the pilot looks for it: nobody waits for them.
  if (now.line.unlessSaid) return { ...session, waitingSinceT: undefined }
  // The one who has asked waits for the answer: the pilot is not on their way without a clearance.
  if (question) session = { ...session, waitingSinceT: undefined }
  const { closes } = now.call
  if ('at' in closes && !session.past && (seen?.past || isPast(s, session, closes.at))) session = { ...session, past: true }
  // A fast aircraft is soon past the place: the pilot has the time to talk all the same.
  const over = question ? question.openT !== undefined && t - question.openT >= REPLY_S : 'at' in closes ? session.past && t - (seen?.sinceT ?? session.openSinceT!) >= (closes.leastS ?? 0) : session.dueSinceT !== undefined && t - session.dueSinceT >= closes.afterS
  if (!over || (justFree(session) && !now.line.flight)) return session
  session = { ...session, late: true, question: undefined }
  const again = session.asked && sameLine(session.asked, now.id)
  const repeats = now.call.repeats && !again
  // Not answered: the tower says it again, and only the results tell it. Still not answered: then the pilot is told. The same after a question.
  const loud = again && session.faults.some((x) => x.quiet && x.id && sameLine(x.id, now.id))
  if (loud) session = { ...session, faults: session.faults.map((x) => (x.id && sameLine(x.id, now.id) ? { ...x, quiet: undefined, ...(question && x.question && { unanswered: true as const }) } : x)) }
  else if (!session.tried && !again) {
    // Back to a little before the window, or to what the tower had just asked. Never before the last message: it would have to be said again.
    const asked = now.opens ? undefined : session.log.findLast((x) => x.who === 'tower' && x.line >= 0)
    const backToT = asked?.t ?? Math.max(session.openSinceT! - BEFORE_S, session.quietSinceT ?? startT(s))
    session = { ...session, faults: [...session.faults, { kind: 'late', ...(repeats && { quiet: true }), line: session.lineIndex, id: now.id, turn: turnNow(s, now.line, session.flight, session.detours), ...(isUnseen(s, now.line, session.flight, session.detours) && { unseen: true }), ...(offField(s, session, now.line) && { radio: offField(s, session, now.line) }), flight: session.flight, backToT }] }
  }
  if (repeats) {
    // Not what it has said to somebody else.
    const said = session.log.findLast((x) => x.who === 'tower' && x.line >= 0)
    if (said) return transmit({ ...goTo(session, session.lineIndex), asked: now.id }, { ...said, t })
  }
  return overHere || (!s.mission && isHandover(s, s.exercise.steps[now.id.step]!)) ? { ...session, phase: 'finished' } : session
}

const BEFORE_S = 5
/** Who waited for the end of somebody else's message has the time to begin their own, in seconds. */
const AFTER_S = 5
const justFree = ({ freeSinceT, flight }: LiveSession) => freeSinceT !== undefined && flight.t - freeSinceT < AFTER_S
/** A pilot who could not say something in time does not say it. */
const STALE_S = 8

const transmit = (session: LiveSession, onAir: Transmission): LiveSession => ({ ...session, onAir, log: [...session.log, onAir] })

// --- The other aircraft ----------------------------------------------------------------------------

/**
 * Is the pilot talking with the tower, or about to call it? Up to the end of the exchange, the wingmen keep quiet: between a
 * clearance and its read-back, they would be in the way.
 */
function withTower(s: Scenario, session: LiveSession): boolean {
  if (!s.exercise.controlled) return false
  const now = wholeScript(s, session).find((x, i) => i >= session.lineIndex && !needless(s, session, x))
  if (!now || session.late || (now.who === 'pilot' && now.line.flight)) return false
  return !now.opens || session.openSinceT !== undefined
}

/** A silence before the aircraft that lands first talks, in seconds. */
const PAUSE_S = 3
/** A pilot who has not begun to call after that long leaves the frequency to the others. */
const HESITATES_S = 8

/** Who talks to the tower, as the aircraft that lands first, cuts neither an exchange of the pilot with the tower, nor one with the wingmen. */
function towerMayTalk(s: Scenario, session: LiveSession): boolean {
  const { t } = session.flight
  if (!(whoDoes(s, 'lands') ?? whoDoes(s, 'beside') ?? whoDoes(s, 'departs') ?? whoDoes(s, 'passes')) || stillCheckingIn(session) || t - Math.max(0, session.freeSinceT ?? 0, session.quietSinceT ?? 0, session.log.at(-1)?.t ?? 0) < PAUSE_S) return false
  const now = wholeScript(s, session)[session.lineIndex]
  if (!withTower(s, session) || (now && isAboutLander(now.line))) return true
  return Boolean(now?.who === 'pilot' && now.opens && session.openSinceT !== undefined && t - session.openSinceT >= HESITATES_S)
}

/** The leader has broken: from there, they talk for their own aircraft, except to say that the whole flight has landed. */
export function talksAlone(s: Scenario, { route, stepIndex, ordered }: Pick<LiveSession, 'route' | 'stepIndex' | 'ordered'>): boolean {
  if (!s.wingmen) return false
  const breaks = (i: number) => stepAt(s, route, i).options.some((x) => x.correct && x.orders.some((order) => order.do === 'break'))
  return route.some((_, i) => (i < stepIndex || (i === stepIndex && ordered)) && breaks(i))
}

/** What the others see of the pilot. */
function pilotNow(s: Scenario, session: LiveSession): PilotNow {
  const right = stepAt(s, session.route, session.stepIndex).options.find((x) => x.correct)!
  const said = session.log.findLast((x) => x.who === 'pilot' && x.passed)
  const line = said && script(s, session.route)[said.line]
  return {
    flight: session.flight,
    does: (order) => session.ordered && right.orders.some((x) => x.do === order),
    free: (session.openSinceT === undefined || session.late) && nextMessage(s, session) !== undefined && knowsRunway(s, session.route),
    alone: talksAlone(s, session),
    saidFinal: line?.who === 'pilot' && 'at' in line.call.closes && line.call.closes.at === 'shortFinal',
  }
}

const otherSays = (session: LiveSession, callsign: string, text: string): LiveSession =>
  transmit(session, { who: 'other', callsign, text, line: -1, passed: false, t: session.flight.t })

/**
 * Another aircraft that has something to say now says it. Nothing: nobody has. While the time is `fast`, a mistake
 * waits for a later call, and who finds the pilot on the runway sees it by themselves.
 */
function othersTalk(s: Scenario, session: LiveSession, fast: boolean): LiveSession | undefined {
  if (changesRadio(s) && !hearsField(s, session)) return farFrom(session)
  return somebodyTalks(s, session, fast)
}
function somebodyTalks(s: Scenario, session: LiveSession, fast: boolean): LiveSession | undefined {
  const { owed: [owed, ...later], flight } = session
  // The pilot has to answer: nobody cuts that.
  if (session.question) return undefined
  if (leaveRoom(s, session) && !owed?.goesOn) return undefined
  if (owed) {
    // Before the first answer of the tower, there is no exchange to disturb.
    if (withTower(s, session) && !owed.goesOn && !(owed.checksIn && session.log.every((x) => x.who !== 'tower' || x.magic))) return undefined
    const { callsign, path, onceTurned, then, afterS } = owed
    // The frequency is silent, but it is still their exchange: the tower does not turn to the pilot.
    if (afterS && flight.t - (session.freeSinceT ?? 0) < afterS) return session
    const by = onceTurned && session.wing.find((x) => x.n === onceTurned.n)
    const text = by && isOutOfLastTurn(s, by.flight) ? onceTurned.text : owed.text
    if (owed.who === 'tower') return transmit({ ...session, owed: later }, { who: 'tower', text, line: -1, passed: false, t: flight.t })
    const next = [...(then ?? []).map((x): Owed => ({ callsign, ...x })), ...later]
    return otherSays({ ...session, owed: next, ...(path && { detours: [...session.detours, { callsign, t: flight.t, path }] }) }, callsign, text)
  }
  // The pilot has to answer: whoever has a call to make waits.
  if (session.slip) return undefined
  const pilot = pilotNow(s, session)
  const call = nextCall(s, Math.max(session.heardT, flight.t - STALE_S), session, session.detours, session.wing)
  if (call) {
    const slip = slipOf(s, call, pilot, session.putOff)
    const heard = { ...session, heardT: call.t }
    if (fast && slip) {
      const { kind, callsign, lenient } = slip
      const later = kind === 'turn' || kind === 'wrongRunway' ? { putOff: kind } : !lenient && { sees: callsign }
      return otherSays({ ...heard, ...later }, callsign, call.text)
    }
    return otherSays({ ...heard, slip, ...(slip && slip.kind === session.putOff && { putOff: undefined }) }, call.callsign, slip?.heard ?? call.text)
  }
  const talks = towerMayTalk(s, session) && talksToTower(s, flight.t, session.detours, session.log)
  if (talks) {
    const { callsign, exchange: [first, ...then] } = talks
    const now: LiveSession = { ...session, dueSinceT: undefined, owed: then.map((x): Owed => ({ callsign, ...x, goesOn: true })) }
    // The tower talks first when it clears an aircraft that waits at the holding point.
    return first!.who === 'tower' ? transmit(now, { who: 'tower', text: first!.text, line: -1, passed: false, t: flight.t }) : otherSays(now, callsign, first!.text)
  }
  const visit = fast ? undefined : visitorSlip(s, session, pilot)
  if (!visit) return undefined
  const { slip, detour } = visit
  return otherSays({ ...session, slip, ...(detour && { detours: [...session.detours, detour] }) }, slip.callsign, slip.heard)
}

/** The time to answer is over: the pilot learns what they missed, and the other aircraft keeps clear by itself. */
function closeSlip(s: Scenario, session: LiveSession): LiveSession {
  const { slip, flight } = session
  if (!slip || (!slip.answered && (slip.openT === undefined || flight.t - slip.openT < REPLY_S))) return session
  session = { ...session, slip: undefined, slips: [...session.slips, { ...slip, closedT: flight.t }] }
  if (slip.answered || slip.lenient) return session
  if (slip.kind === 'runway') session = { ...session, sees: slip.callsign }
  if (slip.kind === 'final' && !isDeaf(s, slip.callsign)) session = { ...session, owed: [...session.owed, { callsign: slip.callsign, text: afterwards.hold(s, slip.callsign) }] }
  if (slip.tried) return session
  return { ...session, faults: [...session.faults, { kind: 'silent', line: -1, slip, flight, backToT: Math.max(slip.t - 1, startT(s)) }] }
}

/** Does this one go on whatever the pilot says? */
const isDeaf = (s: Scenario, callsign: string): boolean => {
  const plan = whoIs(s, callsign)?.plan
  return plan?.does === 'visits' && plan.deaf === true
}

/** What the other aircraft does with the right answer. Nothing: it has not heard it. */
export function heedReply(s: Scenario, { kind, callsign, corrected }: Slip): Owed | undefined {
  if (isDeaf(s, callsign)) return undefined
  if (kind === 'runway') return { callsign, text: afterwards.goAround(s, callsign), path: 'goAround' }
  if (kind === 'final') return { callsign, text: afterwards.hold(s, callsign) }
  return { callsign, text: afterwards.correct(s, corrected!) }
}

/** The pilot answers the mistake of another aircraft. Their own messages do not move: neither passed, nor skipped. */
export function reply(s: Scenario, session: LiveSession, message: Reply, byApp?: true): LiveSession {
  if (session.phase !== 'flying' || !s.slips) return session
  s = scenarioAt(s, session.route)
  const { flight, onAir } = session
  const { t } = flight
  if (isOthers(onAir)) {
    const fault: Fault = { kind: 'over', line: -1, slip: session.slip, message, flight, backToT: Math.max(onAir.t - 1, startT(s)) }
    return { ...session, faults: [...session.faults, fault] }
  }
  if (onAir) return session
  const said: Transmission = { who: 'pilot', text: message.text, line: -1, passed: false, t, ...(message.parts && { parts: message.parts }), ...(byApp && { byApp }) }
  const { slip } = session
  if (!slip) {
    const missed = session.slips.at(-1)
    // Too late for the other aircraft, but it is the right one.
    if (missed && !missed.answered && t - missed.closedT! < LATE_REPLY_S && !replyProblems(s, missed, flight, message).length) {
      const faults = session.faults.map((x): Fault => (x.kind === 'silent' && x.slip?.t === missed.t ? { ...x, saidLate: true } : x))
      return transmit({ ...session, faults }, said)
    }
    return transmit({ ...session, faults: [...session.faults, { kind: 'needless', line: -1, message, flight, backToT: Math.max(t - 1, startT(s)) }] }, said)
  }
  const whys = replyProblems(s, slip, flight, message)
  const heeds = heedReply(s, slip)
  if (!whys.length) return transmit({ ...session, slip: { ...slip, answered: true, ...(message.advice && { advice: message.advice }), ...(byApp && { byApp }) }, owed: [...(heeds ? [heeds] : []), ...session.owed] }, said)
  const fault: Fault = { kind: 'wrong', line: -1, slip, message: { ...message, problems: { missing: [], order: false, whys } }, flight, backToT: Math.max(slip.t - 1, startT(s)) }
  return transmit({ ...session, slip: { ...slip, tried: true }, faults: [...session.faults, fault] }, said)
}

// --- The frequency: back from a mission, or with a radio to set --------------------------------------

/** May this pilot be on another frequency than the one of the airfield? */
const changesRadio = (s: Scenario): boolean => s.mission !== undefined || s.radio === true || s.handover === true
/** Is the radio on the frequency of the airfield, with the aircraft near enough to hear it? */
const hearsField = (s: Scenario, session: LiveSession) => session.orders.tuned === undefined && session.flight.t >= 0 && (!s.handover || stationOn(s, session, 'vhf') === 'field')
/** The others talk all the same: the tower waits for them, and the pilot has missed it. */
function talkWithoutPilot(s: Scenario, session: LiveSession): LiveSession {
  const now = somebodyTalks(s, session, true)
  return now?.onAir ? { ...now, onAir: undefined, log: [...now.log.slice(0, -1), { ...now.onAir, unheard: true }] } : session
}
/** Before the airfield is near enough, only the wingmen are heard, once they have changed too. */
function farFrom(session: LiveSession): LiveSession | undefined {
  if (session.flight.t >= 0) return undefined
  const [owed, ...rest] = session.owed.filter((x) => x.checksIn)
  if (!owed || session.orders.tuned !== undefined) return undefined
  return otherSays({ ...session, owed: rest }, owed.callsign, owed.text)
}
const isMagic = (s: Scenario, session: LiveSession, line: number) => wholeScript(s, session)[line]?.line.magic === true
/** Why nobody at the airfield can hear this message. Nothing: they can, or it is for somebody else. */
const offField = (s: Scenario, session: LiveSession, line: PilotLine): OffField | undefined => {
  const { tuned } = session.orders
  if (s.handover) return line.flight ? undefined : line.magic ? (stationOn(s, session, 'uhf') === 'magic' ? undefined : 'notMagic') : stationOn(s, session, 'vhf') === 'field' ? undefined : 'notField'
  return !changesRadio(s) || tuned === undefined || line.magic || line.flight ? undefined : tuned === MAGIC ? 'onMagic' : Object.hasOwn(airfields, tuned) ? 'elsewhere' : 'nobody'
}

/** Would the next message reach nobody, with the radio as it is? */
export function isUnheardThere(s: Scenario, session: LiveSession): boolean {
  const now = wholeScript(scenarioAt(s, session.route), session)[session.lineIndex]
  return now?.who === 'pilot' && offField(s, session, now.line) !== undefined
}
/** The same, in words. */
export const whyUnheard = ({ texts }: Scenario, why: NonNullable<Fault['radio']> | 'leftMagic' | 'checkIn'): string =>
  (why === 'notMagic' || why === 'notField' ? texts.handover?.[why] : why === 'elsewhere' || why === 'nobody' ? texts.radio?.[why] : texts.mission?.[why]) ?? ''

/** May the pilot change their frequency? Not while somebody talks, and not once the airfield has answered: they stay with it. */
export const mayTune = (s: Scenario, session: LiveSession): boolean =>
  changesRadio(s) && !s.handover && session.phase === 'flying' && !session.onAir && !session.question && !session.reply && !calledField(s, session)
/** Has somebody at the airfield heard the pilot? From there, the radio stays where it is. */
export const calledField = (s: Scenario, session: LiveSession) => {
  const lines = wholeScript(s, session)
  return session.log.some((x) => x.who === 'pilot' && x.passed && !x.flight && lines[x.line]?.line.magic === undefined)
}

// --- Two radios: from the airfield to the AWACS, and back --------------------------------------------

export const radioNames = ['vhf', 'uhf'] as const
export type RadioName = (typeof radioNames)[number]
type Presets = NonNullable<Orders['presets']>
type HandoverData = NonNullable<Exercise['handover']>['value']
/** The VHF on the frequency of the airfield, the UHF for the flight. */
const atField = ({ uhf, vhf }: HandoverData): Presets => ({ uhf: uhf.flight, vhf: vhf.field })
/** With the AWACS: the other way round. */
const withAwacs = ({ uhf, vhf }: HandoverData): Presets => ({ uhf: uhf.magic, vhf: vhf.flight })
const presetsBefore = (s: Scenario): Presets => (s.mission ? withAwacs : atField)(s.exercise.handover!.value)
const presetsAfter = (s: Scenario): Presets => (s.mission ? atField : withAwacs)(s.exercise.handover!.value)
/** The radio of the flight, once everybody has changed. */
const flightRadioAfter = (s: Scenario): RadioName => (s.mission ? 'uhf' : 'vhf')
/** Who is on this radio, with its preset as it is. Nothing: nobody. */
export function stationOn(s: Scenario, { orders: { presets } }: Pick<LiveSession, 'orders'>, radio: RadioName): 'field' | 'flight' | 'magic' | undefined {
  const known = Object.entries(s.exercise.handover!.value[radio]) as ['field' | 'flight' | 'magic', number][]
  return known.find(([, x]) => x === presets![radio])?.[0]
}
/** Does somebody talk on the frequency of this radio? */
export const isTaken = (s: Scenario, session: LiveSession, radio: RadioName): boolean =>
  session.onAir !== undefined && stationOn(s, session, radio) === (session.onAir.magic ? 'magic' : 'field')
/** The radio of the wingmen for the flight: they change it once the last one has answered. */
const radioOfWing = (s: Scenario, { wing }: LiveSession): RadioName => (haveChanged(wing) === (s.mission !== undefined) ? 'uhf' : 'vhf')
/** Does the pilot hear what is said on the frequency of the flight? */
const hearsWing = (s: Scenario, session: LiveSession): boolean => !s.handover || stationOn(s, session, radioOfWing(s, session)) === 'flight'
/** The steps of the change of frequency, but the first call to the airfield on the way back: it is the one of any arrival. */
const isHandover = (s: Scenario, { id }: ExerciseStep): boolean => {
  if (!s.handover) return false
  const { step, call, back } = s.exercise.handover!.value
  return id === step || id === call || id === back
}

/**
 * May the pilot change a preset? Not before they have left the airfield, or the AWACS on the way back. Once the airfield has heard
 * them, the radio that is on it stays there.
 */
export function mayChange(s: Scenario, session: LiveSession, radio?: RadioName): boolean {
  if (!s.handover || session.phase !== 'flying') return false
  if (!s.mission) return isHandover(s, stepAt(s, session.route, session.stepIndex))
  if (calledField(s, session)) return radio === flightRadioAfter(s)
  return !wholeScript(s, session)[session.lineIndex]?.line.magic && !session.onAir?.magic
}
export function change(s: Scenario, session: LiveSession, radio: RadioName, preset: number): LiveSession {
  if (!mayChange(s, session, radio) || session.orders.presets![radio] === preset) return session
  return { ...session, orders: { ...session.orders, presets: { ...session.orders.presets!, [radio]: preset } } }
}
/** The app changes both, for a pilot that it flies: once the wingmen have answered. */
export const isTimeToChange = (s: Scenario, session: LiveSession): boolean =>
  s.handover === true && haveChanged(session.wing) && radioNames.some((x) => mayChange(s, session, x) && session.orders.presets![x] !== presetsAfter(s)[x])
export const changeBoth = (s: Scenario, session: LiveSession): LiveSession => radioNames.reduce((now, x) => change(s, now, x, presetsAfter(s)[x]), session)

/** Is it the first message to those who are on the new frequency? */
const isFirstCall = (s: Scenario, session: LiveSession, line: PilotLine): boolean =>
  s.handover === true && !line.flight && (s.mission ? !line.magic && !calledField(s, session) : line.magic === true)

/** Why this message is not heard by those it is for, on this radio. Nothing: they hear it. */
function offRadio(s: Scenario, session: LiveSession, line: PilotLine, on: RadioName): string | undefined {
  const { nobody, notYet, forFlight, forField, forMagic } = s.texts.handover!
  const station = stationOn(s, session, on)
  if (!station || (station === 'flight' && line.flight && on !== radioOfWing(s, session))) return s.interpolate(station ? notYet : nobody)
  if (line.flight) return station === 'flight' ? undefined : s.interpolate(forFlight)
  if (line.magic) return station === 'magic' ? undefined : s.interpolate(forMagic)
  return station === 'field' ? undefined : s.interpolate(forField)
}

/** The pilot puts their radio on another frequency. `to`: as in `Orders.tuned`. */
export function tune(s: Scenario, session: LiveSession, to?: string): LiveSession {
  s = scenarioAt(s, session.route)
  if (!mayTune(s, session) || to === session.orders.tuned) return session
  const { flight } = session
  const lines = wholeScript(s, session)
  const now = lines[session.lineIndex]
  const next: LiveSession = { ...session, orders: { ...session.orders, tuned: to } }
  if (session.orders.tuned === MAGIC && now?.line.magic) {
    // What was still to be said there never will be.
    const fault: Fault = { kind: 'late', radio: 'left', line: session.lineIndex, id: now.id, flight, backToT: Math.max(flight.t - 1, session.openSinceT ?? startT(s)) }
    const before = session.faults.findLastIndex((x) => x.kind === 'late' && x.id && sameLine(x.id, now.id))
    const faults = before < 0 ? [...session.faults, fault] : session.faults.map((x, i) => (i === before ? { ...x, quiet: undefined } : x))
    return goTo({ ...next, faults, asked: undefined }, lines.findIndex((x) => !x.line.magic))
  }
  return to === undefined ? hearsLate(s, next) : next
}

/** Who changes late has not heard the others. When only they can give the runway in use, one of them says it once more. */
function hearsLate(s: Scenario, session: LiveSession): LiveSession {
  const clue = runwayClue(s, session.log) ? undefined : session.log.findLast((x) => x.unheard && runwayClue(s, [{ ...x, unheard: undefined }]))
  return clue ? { ...session, owed: [...session.owed, { callsign: clue.callsign!, text: clue.text }] } : session
}

/** Has the pilot nothing more to say before they change? */
export function isTimeToTune(s: Scenario, session: LiveSession): boolean {
  if (session.orders.tuned === undefined || !mayTune(s, session)) return false
  const now = wholeScript(scenarioAt(s, session.route), session)[session.lineIndex]
  return now !== undefined && !now.line.magic && (!s.mission || s.exercise.steps[now.id.step]!.decideAt !== 'now')
}

/** The sentence on air has been heard to its end. `fast`: see `tickLive`. */
export function lineOver(s: Scenario, session: LiveSession, fast = false): LiveSession {
  const said = session.onAir
  if (!said) return session
  s = scenarioAt(s, session.route)
  const { slip, question } = session
  const { t } = session.flight
  // The time to answer begins at the end of what the other one says, and stops while the pilot talks.
  const openT = slip && (slip.openT === undefined ? t : slip.openT + t - said.t)
  // A pilot who was wrong has only what is left of the window. A fast flight does not wait for anybody.
  const waited = t > said.t && (said.who !== 'pilot' || said.passed)
  // The time to answer does not run while somebody else talks.
  const dueSinceT = session.dueSinceT !== undefined && said.who !== 'pilot' ? session.dueSinceT + t - said.t : session.dueSinceT
  const quiet = { ...session, dueSinceT, onAir: undefined, ...(waited && { freeSinceT: t }), ...(slip && { slip: { ...slip, openT } }), ...(question?.put && question.openT === undefined && { question: { ...question, openT: t } }), ...(said.who === 'pilot' && { quietSinceT: t }) }
  const next = said.passed ? goTo(quiet, said.line + 1) : quiet
  return talk(s, session.led ? follow(s, next, stopTalk(s, session.led, fast)) : next, fast)
}

/** Index in the script of the message the pilot has to pass next, whether it is time or not. */
export function nextMessage(s: Scenario, session: LiveSession): number | undefined {
  if (session.phase !== 'flying') return undefined
  const from = session.onAir?.passed ? session.onAir.line + 1 : session.lineIndex
  const index = wholeScript(s, session).findIndex((x, i) => i >= from && x.who === 'pilot' && !needless(s, session, x))
  return index < 0 ? undefined : index
}

export function pilotLine(s: Scenario, index: number, route?: Route): PilotLine {
  const x = script(s, route)[index]
  if (x?.who !== 'pilot') throw new Error(`Line ${index} is not for the pilot`)
  return x.line
}

/** The first words of this message, when it is also right without them. */
const spareWords = (s: Scenario, { elements: [first] }: PilotLine): string | undefined =>
  first && 'text' in first && first.spare ? `${s.interpolate(first.text)}, ` : undefined

const withoutSpare = (s: Scenario, line: PilotLine, text: string): string => {
  const words = spareWords(s, line)
  return words && text.startsWith(words) ? text.slice(words.length) : text
}

/** The sentence for the pilot to read: « (Kobuleti,) Archer… » when the first words may be left out. */
export function shownText(s: Scenario, line: PilotLine, text: string): string {
  const words = spareWords(s, line)
  return words && text.startsWith(words) ? `(${words.trim()}) ${text.slice(words.length)}` : text
}

/** The sentence of the list with these words, or with the same ones but for the spare ones. */
function sentenceOf(s: Scenario, line: PilotLine, said: Message): Message | undefined {
  const { text } = said
  const all = sentences(s, line)
  const bare = all.find((x) => withoutSpare(s, line, x.text) === text)
  return all.find((x) => x.text === text) ?? (bare && { ...bare, text })
}

/** This message, or the next one, for the aircraft as it is now. */
export function lineNow(s: Scenario, session: LiveSession, index = session.lineIndex): PilotLine {
  s = scenarioAt(s, session.route)
  return lineAt(s, asSeen(s, pilotLine(s, index, wholeRouteOf(s, session)), session.flight, session.detours), session.flight)
}

/** The message as it is judged now: the aircraft has moved since the pilot prepared it. */
export function judged(s: Scenario, line: PilotLine, flight: FlightState, message: Message): Message {
  if (!line.direction) return message
  const here = lineAt(s, line, flight, message.text, message.begun)
  return (message.parts ? compose(s, here, message.parts) : sentenceOf(s, here, message)) ?? message
}

/**
 * A pilot who could have left a message out may have meant the one after it. Its time is over: they did.
 * Nothing: the sentence does not belong there.
 */
function meantNext(s: Scenario, session: LiveSession, index: number, message: Message): { index: number; message: Message } | undefined {
  const lines = wholeScript(s, session)
  const now = lines[index]
  const over = index < session.lineIndex
  if (now?.who !== 'pilot' || !now.line.optional || !(message.problems || over)) return undefined
  const next = lines.findIndex((x, i) => i > index && x.who === 'pilot')
  const line = lines[next]
  if (line?.who !== 'pilot') return undefined
  const here = lineAt(s, line.line, session.flight, message.text, message.begun)
  const again = message.parts ? compose(s, here, message.parts) : sentenceOf(s, here, message)
  return again && (over || !again.problems) ? { index: next, message: again } : undefined
}

/** Which message this is, for a sentence that is ready before it is sent. */
export const lineIdAt = (s: Scenario, session: LiveSession, index: number): LineId | undefined => wholeScript(s, session)[index]?.id

/** The flight goes another way since the pilot prepared this message: it is not the one that has taken its place in the script. */
function nowElsewhere(s: Scenario, session: LiveSession, index: number, { about, ...message }: Message & { about: LineId }): LiveSession {
  const { flight } = session
  const blocker = blockerAhead(s, s.exercise.steps[about.step]!, flight, session.orders, session.detours) ?? session.around
  const backToT = Math.min(message.begun?.t ?? flight.t, flight.t - 1)
  const fault: Fault = { kind: blocker ? 'busy' : 'late', line: index, id: about, message, ...(blocker && { blocker }), flight, backToT }
  const said: Transmission = { who: 'pilot', text: message.text, line: index, passed: false, t: flight.t, ...(message.parts && { parts: message.parts }) }
  const next = { ...session, faults: [...session.faults, fault] }
  return message.flight ? { ...next, log: [...session.log, { ...said, flight: true }], quietSinceT: flight.t } : transmit(next, said)
}

/** The last wingman answers as soon as those before them have: see `comeForward`. */
function inTurn(s: Scenario, session: LiveSession, index: number, { about }: Message): LiveSession {
  const now = wholeScript(s, session)[session.lineIndex]
  const cue = now?.opens && cueOf[now.opens]
  if (!session.led || !cue || session.phase !== 'flying' || session.onAir || session.openSinceT !== undefined || now.stepIndex !== session.stepIndex) return session
  if (about ? !sameLine(about, now.id) : index !== session.lineIndex) return session
  const led = comeForward(s, session.led, cue)
  const { t } = session.flight
  return led ? { ...session, led, openSinceT: t, dueSinceT: t } : session
}

/** `index` is the message the pilot meant: the exchange may have moved on while they were composing. */
export function speak(s: Scenario, session: LiveSession, index: number, message: Message, byApp?: true): LiveSession {
  s = scenarioAt(s, session.route)
  const next = spoken(s, inTurn(s, session, index, message), index, message, byApp)
  if (!next.led) return next
  // The leader and the others hear it too, and wait for its end.
  if (next.onAir?.who === 'pilot' && next.onAir !== session.onAir) return { ...next, led: sayInWorld(s, next.led, next.onAir.text) }
  const between = next.log.length > session.log.length && next.log.at(-1)!.flight
  return between ? { ...next, led: listens(next.led, next.log.at(-1)!.text) } : next
}

function spoken(s: Scenario, session: LiveSession, index: number, message: Message, byApp?: true): LiveSession {
  const { about, exam } = message
  if (about && session.phase === 'flying' && !session.onAir) {
    const now = wholeScript(s, session).findIndex((x) => sameLine(x.id, about))
    if (now < 0) return nowElsewhere(s, session, index, { ...message, about })
    index = now
  }
  const meant = meantNext(s, session, index, message)
  if (meant) ({ index, message } = meant)
  const id = wholeScript(s, session)[index]?.id
  if (session.phase !== 'flying' || !id) return session
  const { flight } = session
  const { t } = flight
  // With two radios, what is on the one they use says who hears them.
  const on = s.handover ? message.on : undefined
  const between = on ? stationOn(s, session, on) === 'flight' || undefined : message.flight
  // Two voices at the same time: nobody understands the message, and it may be sent again. Not on another frequency.
  if (isOthers(session.onAir) && !between && (!on || isTaken(s, session, on))) {
    const fault: Fault = { kind: 'over', line: index, id, message, flight: session.flight, backToT: Math.max(session.onAir.t - 1, startT(s)) }
    return { ...session, faults: [...session.faults, fault] }
  }
  if (session.onAir && !isOthers(session.onAir)) return session
  const step = stepAt(s, wholeRouteOf(s, session), wholeScript(s, session)[index]!.stepIndex)
  const wait = mustWait(s, step, session.flight, session.orders, message.intent, session.detours)
  const open = index === session.lineIndex && session.openSinceT !== undefined
  const line = pilotLine(s, index, wholeRouteOf(s, session))
  const { question } = session
  const answer = question && open && !between ? answerTo(s, line, question, session, message) : undefined
  message = { ...(answer ?? judged(s, line, flight, message)), ...(message.begun && { begun: message.begun }) }
  // Not wrong, but the message that is due is still to be said.
  if (message.aside && line.aside && reached(s, flight, session.orders, line.aside.opens)) {
    return transmit(session, { who: 'pilot', text: message.text, line: index, passed: false, t, ...(message.parts && { parts: message.parts }) })
  }
  // Never due: right, useless or wrong, it never takes the place of the usual message, even once that one is late. Before its window, it is too early like the usual one, unless it is wrong.
  const past = index < session.lineIndex
  const waited = message.waits && !between ? judgeWait(s, session, line, message) : undefined
  if (waited && (open || past || waited.why || message.problems)) {
    const { blocker, why, advice } = waited
    const whys = [...(message.problems?.whys ?? []), ...(why ? [why] : [])]
    const problems = why || message.problems ? { missing: [], order: false, ...message.problems, whys } : undefined
    const said: Transmission = { who: 'pilot', text: message.text, line: index, passed: false, t, ...(message.parts && { parts: message.parts }), ...(blocker && !problems && !advice && { waitsFor: blocker.callsign }) }
    const fault: Fault | undefined = problems && { kind: 'wrong', line: index, id, message: { ...message, problems }, ...(blocker && { blocker }), flight, backToT: Math.max(t - 1, open ? session.openSinceT! : startT(s)) }
    return transmit(fault ? { ...session, faults: [...session.faults, fault] } : session, said)
  }
  // Too early, the aircraft is not in its place yet: only the moment is wrong.
  const why = !answer && (open || index < session.lineIndex) ? turnProblem(s, line, flight, message.turn, session.detours, message.begun) : undefined
  if (why) message = { ...message, problems: { missing: [], order: false, ...message.problems, whys: [...(message.problems?.whys ?? []), why] } }
  if (!on && between !== line.flight && s.texts.wingmen && !(message.common && !between)) {
    const wrongOne = s.texts.wingmen.wrongFrequency[between ? 'flight' : 'common']
    message = { ...message, problems: { missing: [], order: false, ...message.problems, whys: [wrongOne, ...(message.problems?.whys ?? [])] } }
  }
  const off = on && offRadio(s, session, line, on)
  if (off) message = { ...message, problems: { missing: [], order: false, ...message.problems, whys: [off, ...(message.problems?.whys ?? [])] } }
  // On another frequency, nobody hears it, even when its words are right.
  const unheard = off ? 'nobody' as const : !s.handover && changesRadio(s) && (between ? (line.flight && asksWing(step) && session.orders.tuned !== undefined ? 'checkIn' : undefined) : line.magic ? (session.orders.tuned === MAGIC ? undefined : 'leftMagic') : offField(s, session, line))
  if (unheard && !off) message = { ...message, problems: { missing: [], order: false, ...message.problems, whys: [s.interpolate(whyUnheard(s, unheard)), ...(message.problems?.whys ?? [])] } }
  const turn = turnNow(s, line, flight, session.detours)
  // Once for a message: who is asked, and forgets again, reads what was missing.
  const mayAsk = open && !unheard && !question && !(line.magic && !s.exercise.controlled) && !session.late && !session.slip && !between && !why && !wait
  const asks = mayAsk ? questionAbout(s, line, { flight, detours: session.detours, log: session.log, answered: towerAnswers(s, session, index) }, message) : undefined
  // Every time: without an answer, the exam would end there, and the pilot would not know why.
  const again = exam && open && !unheard && !asks && !between && !session.slip && message.problems ? askAgain(s, line, towerAnswers(s, session, index), session.log.findLast((x) => x.who === 'tower' && x.line >= 0 && x.line < index)?.text) : undefined
  const said: Transmission = {
    who: 'pilot', text: message.text, line: index, passed: open && !message.problems && !wait, t,
    ...(message.parts && { parts: message.parts }), ...(byApp && { byApp }), ...(between && { flight: between }), ...(asks && { lacking: true as const }),
  }
  let { faults } = session
  // A message in its window is tried again in its window: before, it would be too early.
  const backToT = Math.max(t - 1, open ? session.openSinceT! : startT(s))
  if (message.problems) faults = [...faults, { kind: 'wrong', line: index, id, message, turn, ...(asks && { question: asks, quiet: true as const }), ...(isUnseen(s, line, flight, session.detours) && { unseen: true }), flight, backToT }]
  else if (open && wait) faults = [...faults, { kind: 'busy', line: index, id, message, blocker: blockerAhead(s, step, flight, session.orders, session.detours), flight, backToT }]
  // They have heard it. But the wingmen are on the other radio, without their leader.
  else if (said.passed && isFirstCall(s, session, line) && session.orders.presets![flightRadioAfter(s)] !== presetsAfter(s)[flightRadioAfter(s)]) faults = [...faults, { kind: 'wrong', line: index, id, message: { ...message, problems: { missing: [], order: false, whys: [s.interpolate(s.texts.handover!.alone)] } }, flight, backToT }]
  // An exchange that is over was already counted as late.
  else if (!open && index >= session.lineIndex) faults = [...faults, { kind: 'early', line: index, id, message, turn, waits: whyWait(s, session, step.decideAt), ...(waited?.blocker && { blocker: waited.blocker }), flight, backToT }]
  else if (session.late || index < session.lineIndex || (session.asked && sameLine(session.asked, id))) {
    // By identity: the same index was another message, in a lap that the pilot flew again otherwise.
    const last = faults.findLastIndex((x) => x.id && sameLine(x.id, id) && x.kind === 'late')
    faults = faults.map((x, i) => (i === last ? { ...x, saidLate: true } : x))
  }
  const tried = session.tried || (open && (Boolean(message.problems) || wait))
  // The aircraft does what is announced. A message that did not pass announces nothing.
  const announced = said.passed && message.intent ? announce(session, message.intent, waitingIntent(s, id.step), isEarly(line)) : {}
  // The words themselves give this order, on time or late: until then, the wingmen keep quiet.
  const orders = between && !message.problems && asksWing(step) ? giveOrders(s, flight, session.orders, [{ do: 'checkIn' }])
    : s.handover && s.exercise.steps[id.step]!.id === s.exercise.handover!.value[s.mission ? 'back' : 'step'] && between && open && !message.problems ? { ...session.orders, handoverT: t } : session.orders
  // From here, a silence is told at once: see `talk`.
  const put = asks ?? again
  const reply = exam && !open && !unheard && !between && index >= session.lineIndex ? tooEarly(s, s.exercise.steps[id.step]!.id, id.nth, !message.problems) : undefined
  const asked = put ? { question: { ...put, id, line: index }, asked: id } : question && open && !said.passed ? { question: undefined, asked: undefined } : {}
  const next = { ...session, faults, tried, orders, ...announced, ...asked, ...(reply && { reply }) }
  if (!between) return transmit(next, said)
  // The common frequency stays free.
  const heard = { ...next, log: [...session.log, said], quietSinceT: t }
  return said.passed ? goTo(heard, index + 1) : heard
}

/** Does the tower talk right after this message? */
const towerAnswers = (s: Scenario, session: LiveSession, index: number): boolean => {
  const lines = wholeScript(s, session)
  return lines[index + 1]?.who === 'tower' && lines[index + 1]!.stepIndex === lines[index]!.stepIndex
}

// --- What the pilot can say ------------------------------------------------------------------------

/** With this intention, when the message announces one. `turn`: the place it gives, see `turnNow`. */
export function rightMessage(s: Scenario, line: PilotLine, intent?: string | null, turn?: string): Message {
  const said = usualIntent(line, intent)
  return { text: withTurn(s.interpolate(sentence(line, said)), turn), ...(said !== undefined && { intent: said }), ...(turn && { turn }), ...(line.flight && { flight: line.flight }) }
}

/** The wingmen have their own frequency. Whether a message goes there or not: the choice alone would tell. */
export const talksToFlight = (s: Scenario): boolean => s.wingmen > 0

/** Every right way to pass this message: one for each thing the pilot may announce. */
export function rightMessages(s: Scenario, line: PilotLine, turn?: string): Message[] {
  const intents = intentsOf(line)
  return intents.length ? intents.map((x) => rightMessage(s, line, x, turn)) : [rightMessage(s, line, undefined, turn)]
}

/**
 * Level 1: the right sentences first, then the wrong ones. Where the pilot gives their place, each one is there
 * without it, then with it, and one of them with somebody else ahead. Which is right depends on the others.
 */
export function sentences(s: Scenario, line: PilotLine): Message[] {
  const wrong = line.wrong.map((w) => ({
    turn: w.turn, message: { text: s.interpolate(w.text), problems: { whys: [s.interpolate(w.why)], missing: [], order: false }, ...(w.common && { common: true }) } as Message,
  }))
  const rights = rightMessages(s, line)
  const placed = [...(givesTurn(s, line) ? rights : []), ...wrong.filter((x) => x.turn).map((x) => x.message)]
  const turns = offeredTurns(s, line)
  const withPlace = turns.flatMap((turn, i) =>
    (i < turns.length - 1 ? placed : placed.slice(0, 1)).map((x): Message => ({ ...x, text: withTurn(x.text, turn), turn })),
  )
  return [...rights, ...alsoRight(s, line), ...withPlace, ...wrong.map((x) => x.message), ...(line.aside ? [compose(s, line, line.aside.elements.map((x) => s.interpolate(x)))] : [])]
}

/** Words that change nothing to what a sentence says: « je roule point d'attente », « je roule au point d'attente ». Nor does their order: « je quitte la zone par le nord et la fréquence ». */
const SMALL = new Set(['à', 'au', 'aux', 'le', 'la', 'les', 'en', 'de', 'du', 'pour'])
const gistOf = ({ text }: Message) => text.toLowerCase().split(/[\s,.]+/).filter((x) => x && !SMALL.has(x)).sort().join(' ')

/** What the list shows: of two right sentences that are nearly the same, the first one. Both still pass, composed from the labels. */
export function shownSentences(s: Scenario, line: PilotLine): Message[] {
  const all = sentences(s, line)
  const right = all.filter((x) => !x.problems)
  return all.filter((x) => x.problems || right.find((y) => gistOf(y) === gistOf(x)) === x)
}

/** Other words for the same message. */
export function alsoRight(s: Scenario, line: PilotLine): Message[] {
  return (line.also ?? []).map((x) => {
    // It announces the same thing as the choice whose words it has. Without that, the tower would answer to all of them.
    const said = choicesOf(line).find(({ text }) => x.includes(text))
    return { text: s.interpolate(x), ...(said && { intent: said.intent }) }
  })
}

/** Level 2: the labels, the right ones first and in order, then the traps, then what is only useless. */
export const labels = (s: Scenario, line: PilotLine): string[] =>
  [...[...elementTexts(line), ...line.traps.map((x) => x.text), ...(line.extra ?? []).map((x) => x.text), ...(isAnswer(s, line) ? ['{station}'] : [])].map((x) => s.interpolate(x)), ...offeredTurns(s, line)]

/** An answer to the tower: what the pilot repeats, then who they are. Any other message is a call, made of `blocks`. */
export function isAnswer(s: Scenario, { elements }: PilotLine): boolean {
  const last = elements.findLast((x) => !('anywhere' in x && x.anywhere))
  return Boolean(s.exercise.controlled && last && 'text' in last && ['{callsign}', '{self}'].includes(last.text)) && elements.every((x) => !x.block)
}
/** Several remarks on the same message. */
const remarks = (...all: (string | undefined)[]) => all.filter(Boolean).join(' ')

const elementTexts = (line: PilotLine): string[] => [...line.elements.flatMap((x) => ('text' in x ? [x.text, ...othersOf(x).map((o) => o.text)] : x.choices.flatMap((c) => [c.text, ...(c.then ? [c.then.text] : [])]))), ...(line.otherWay?.elements ?? []).map((x) => x.text)]

/** Polite words: at any place but the first one, or not at all. */
const politeWords = (s: Scenario, { elements, extra = [] }: PilotLine): string[] =>
  [...elements, ...extra].flatMap((x) => (('anywhere' in x && x.anywhere) || 'first' in x ? [s.interpolate(x.text)] : []))

/**
 * The first part of a call that comes too late, and the one said before it. Inside a part, any order is right.
 * `places`: the place of the pilot behind another aircraft. It ends the call, or it is a part of the situation.
 */
function misplaced(s: Scenario, { elements }: PilotLine, parts: string[], places: string[]): Problems['misplaced'] {
  const blockOf = new Map(elements.flatMap((x) => ('text' in x ? [x.text] : x.choices.flatMap((c) => [c.text, ...(c.then ? [c.then.text] : [])])).map((label) => [s.interpolate(label), x.block] as const)))
  let last = 'station' as Block
  for (const part of parts) {
    const block: Block = blockOf.get(part) ?? (places.includes(part) && last !== 'intentions' ? 'situation' : last)
    if (blocks.indexOf(block) < blocks.indexOf(last)) return { first: block, then: last }
    last = block
  }
  return undefined
}

/** Does a part of this call come too late? */
export const isMisplaced = (s: Scenario, line: PilotLine, parts: string[]): boolean => line.elements.some((x) => x.block) && misplaced(s, line, parts, offeredTurns(s, line).filter((x) => parts.includes(x))) !== undefined

/** The message made of these labels, in this order. */
export function compose(s: Scenario, line: PilotLine, parts: string[]): Message {
  const waits = composeWait(s, line, parts)
  if (waits) return waits
  const station = s.interpolate('{station}')
  if (isAnswer(s, line) && parts.length > 1 && parts.includes(station)) {
    // Judged without it: the tower knows that the pilot answers. In the middle, nobody says it.
    const rest = compose(s, line, parts.filter((x) => x !== station))
    const outside = [parts[0], parts.at(-1)].includes(station)
    const text = asSentence(s, line, parts)
    if (rest.problems || !outside) return { ...rest, text, parts, advice: undefined, problems: rest.problems ?? { whys: [], missing: [], order: true } }
    return { ...rest, text, parts, advice: remarks(rest.advice, s.interpolate(s.texts.answers!.station)) }
  }
  const polite = politeWords(s, line)
  const said = parts.filter((x) => !polite.includes(x))
  // « Kutaisi » is right in its place, though the app does not say it here.
  const added = (line.extra ?? []).flatMap((x) => ('block' in x && parts.includes(s.interpolate(x.text)) ? [{ role: x.text, ...x }] : []))
  if (added.length) {
    const elements = [...added.map(({ role, text, block }) => ({ role, text, block })), ...line.elements]
    const all = compose(s, { ...line, elements, extra: line.extra!.filter((x) => !('block' in x)) }, parts)
    const [first, second] = added.flatMap((x) => x.one ?? [])
    return second ? { text: all.text, parts, problems: { missing: [], order: false, ...all.problems, whys: [...(all.problems?.whys ?? []), s.interpolate(first!)] } } : all
  }
  if (!polite.length) return composedEitherWay(s, line, parts)
  // In their usual place, the sentence has its own sound.
  const usual = composedEitherWay(s, line, parts)
  // « Reçu » begins the answer. Before the other polite words comes whom the pilot calls, or who they are.
  const first = (line.extra ?? []).flatMap((x) => ('first' in x ? [s.interpolate(x.text)] : []))
  const begins = parts[0] === s.interpolate('{callsign}') ? 1 : 0
  const misplacedWord = parts.some((x, i) => (first.includes(x) ? i !== begins : i === 0 && polite.includes(x)))
  if (!usual.problems && !misplacedWord) return usual
  const rest = composedEitherWay(s, { ...line, elements: line.elements.filter((x) => !('anywhere' in x)), extra: line.extra?.filter((x) => 'why' in x) }, said)
  const text = asSentence(s, line, parts)
  if (!rest.problems && misplacedWord) return { text, parts, ...(rest.turn && { turn: rest.turn }), problems: { whys: [], missing: [], order: true } }
  return { ...rest, text, parts }
}

/** A message that may be cut in two ways: judged by the one that has the most of its own labels. */
function composedEitherWay(s: Scenario, { otherWay, ...usual }: PilotLine, parts: string[]): Message {
  if (!otherWay) return composed(s, usual, parts)
  const other: PilotLine = { ...usual, elements: [...usual.elements.filter((x) => x.block !== 'intentions'), ...otherWay.elements] }
  /** The labels of this way that the other one does not have, among those of the pilot. */
  const own = (way: PilotLine, than: PilotLine) => elementTexts(way).filter((x) => !elementTexts(than).includes(x) && parts.includes(s.interpolate(x)))
  const isOther = own(other, usual).length > own(usual, other).length
  const [mine, theirs] = isOther ? [other, usual] : [usual, other]
  const said = composed(s, { ...mine, traps: [...own(theirs, mine).map((text) => ({ text, why: otherWay.twice })), ...mine.traps] }, parts)
  // Each label is a sound: the whole sentence has none.
  return isOther ? { ...said, parts } : said
}

function composed(s: Scenario, line: PilotLine, parts: string[]): Message {
  const said = parts.filter((x) => x !== s.interpolate('{station}'))
  if (line.aside && said.length === line.aside.elements.length && line.aside.elements.every((x) => said.includes(s.interpolate(x)))) {
    return { text: asSentence(s, line, parts), parts, advice: s.interpolate(line.aside.why), aside: true }
  }
  const useless = (line.extra ?? []).flatMap((x) => ('why' in x ? [x] : [])).map((x) => ({ ...x, label: s.interpolate(x.text) })).filter((x) => parts.includes(x.label))
  if (useless.length) {
    // Judged without it. The sentence is still the one of the pilot.
    const rest = composed(s, line, parts.filter((x) => useless.every((u) => u.label !== x)))
    return { ...rest, text: asSentence(s, line, parts), parts, ...(!rest.problems && { advice: remarks(rest.advice, ...useless.map((x) => s.interpolate(x.why))) }) }
  }
  const has = (text: string) => parts.includes(s.interpolate(text))
  // Two of them in the same message are one too many: see below.
  const saidOf = (x: PilotLine['elements'][number]) => othersOf(x).filter((o) => has(o.text))
  const other = line.elements.find((x) => 'text' in x && !has(x.text) && saidOf(x).length === 1)
  if (other) {
    const [own] = saidOf(other)
    // The other words are as right as the usual ones. Each label is a sound: the whole sentence has none.
    const elements = line.elements.map((x) => (x === other && 'text' in x ? { ...x, text: own!.text, or: undefined } : x))
    const said = composed(s, { ...line, elements }, parts)
    const why = own!.why
    return { ...said, parts, ...(why && !said.problems && { advice: remarks(said.advice, s.interpolate(why)) }) }
  }
  // Whether the place itself is right depends on where the others are: see `turnProblem`.
  const offered = offeredTurns(s, line)
  const turns = parts.filter((x) => offered.includes(x))
  const turn = turns[0]
  const announced = choicesOf(line).filter((x) => has(x.text))
  const intent = announced[0]?.intent ?? withoutChoice(line) ?? (line.elements.some((x) => 'optional' in x && x.optional) ? null : undefined)
  const left = line.elements.flatMap((x) => ('text' in x && x.spare && !has(x.text) ? [s.interpolate(x.text)] : []))
  // What goes with one choice only. Its place is after it, and it may be left out.
  const then = choicesOf(line).flatMap((x) => (x.then ? [{ ...x.then, intent: x.intent }] : []))
  left.push(...then.filter((x) => x.intent === intent && !has(x.text)).map((x) => s.interpolate(x.text)))
  const usual = [...wordsOf(line, intent).map(s.interpolate).filter((x) => !left.includes(x)), ...turns]
  const whys = line.traps.filter((x) => has(x.text)).map((x) => s.interpolate(x.why))
  whys.push(...line.elements.flatMap((x) => ('text' in x && saidOf(x).length + Number(has(x.text)) > 1 ? [s.interpolate(saidOf(x)[0]!.twice)] : [])))
  if (announced.length > 1) line.elements.forEach((x) => 'choices' in x && whys.push(s.interpolate(x.whyOne)))
  whys.push(...then.filter((x) => has(x.text) && !announced.some((y) => y.intent === x.intent)).map((x) => s.interpolate(x.alone)))
  if (turn && typeof line.turn === 'object') whys.push(s.interpolate(line.turn.trap))
  if (turns.length > 1 && s.texts.turn) whys.push(s.texts.turn.twice)
  // Said in its place: the reason is enough.
  const replaced = line.traps.filter((x) => has(x.text)).map((x) => x.instead)
  const lacking = line.elements.filter((x) => !replaced.includes(x.role) && ('text' in x ? !x.spare && !has(x.text) : !announced.length && !x.optional && !x.without))
  whys.push(...lacking.flatMap((x) => ('needed' in x && x.needed ? [s.interpolate(x.needed)] : [])))
  const missing = lacking.map((x) => x.role)
  // A message that may be left out is not the one to complete.
  if (line.optional && whys.length) missing.length = 0
  const isUsual = parts.every((x, i) => x === usual[i])
  const isCall = line.elements.some((x) => x.block)
  const answers = isAnswer(s, line)
  const wrongBlock = isCall ? misplaced(s, line, parts, turns) : undefined
  // An answer to the tower ends with the callsign: before it, any order is right. At the beginning, it is only a remark.
  const name = usual.at(-1)!
  const nameFirst = answers && parts.length > 1 && parts[0] === name
  const inOrder = isCall ? !wrongBlock : answers ? nameFirst || parts.at(-1) === name : isUsual
  const advice = nameFirst ? s.interpolate(s.texts.answers!.nameFirst) : undefined
  const order = !whys.length && !missing.length && !inOrder
  if (!whys.length && !missing.length && !order) {
    const right = rightMessage(s, line, intent, turn)
    // In another order, the sentence is the one of the pilot, to read and to hear.
    if (!isUsual) return { ...right, text: (answers && inOtherOrder(s, line, parts, name)) || asSentence(s, line, parts), parts, ...(advice && { advice }) }
    if (!left.length) return right
    // Without the name of the airfield, the sentence is cut like the whole one, around the callsign. Without others, each label is a sound.
    const text = withoutSpare(s, line, right.text)
    return left.length === 1 && text !== right.text && left.includes(s.interpolate('{station}')) ? { ...right, text } : { ...right, text: asSentence(s, line, parts), parts }
  }
  const common = line.traps.some((x) => x.common && has(x.text))
  return { text: asSentence(s, line, parts), parts, ...(turn && { turn }), ...(common && { common }), problems: { whys, missing, order, ...(order && wrongBlock && { misplaced: wrongBlock }) } }
}

/** Only the words, without what a voice does not say. */
const spokenWords = (text: string) => text.toLowerCase().replace(/[,.]/g, ' ').split(/\s+/).filter(Boolean).join(' ')

/** The sentence, when these labels make one of the `orders` of this line, with the callsign first or last. */
function inOtherOrder(s: Scenario, { orders = [] }: PilotLine, parts: string[], name: string): string | undefined {
  const first = parts[0] === name
  if (!first && parts.at(-1) !== name) return undefined
  const rest = spokenWords((first ? parts.slice(1) : parts.slice(0, -1)).join(' '))
  const order = orders.map(s.interpolate).find((x) => spokenWords(x) === rest)
  if (!order) return undefined
  return first ? `${name}, ${/^[A-Z]{2}/.test(order) ? order : order.charAt(0).toLowerCase() + order.slice(1)}.` : `${order}, ${name}.`
}

function asSentence(s: Scenario, line: PilotLine, parts: string[]): string {
  // Only a name keeps its capital letter inside the sentence, and names come from the variables.
  const names = ['{station}', ...elementTexts(line), ...line.traps.map((x) => x.text), ...(line.extra ?? []).map((x) => x.text)].filter((x) => x.startsWith('{')).map(s.interpolate)
  // « QNH » keeps its own too.
  const inside = parts.map((x) => (names.includes(x) || /^[A-Z]{2}/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1))).join(', ') + '.'
  return inside.charAt(0).toUpperCase() + inside.slice(1)
}

// --- Results ---------------------------------------------------------------------------------------

/** The aircraft that the tower has asked the pilot to look for, until they say that they see it, or until it has passed. */
export function lookedFor(s: Scenario, session: LiveSession): ReturnType<typeof sightOf> | undefined {
  s = scenarioAt(s, session.route)
  const { flight, detours, lineIndex, phase } = session
  if (phase !== 'flying' || !whoDoes(s, 'lands')) return undefined
  const lines = wholeScript(s, session)
  const asks = lines.findIndex(({ who, line }, i) => who === 'tower' && (line.inBase || line.comes) && session.log.some((x) => x.line === i))
  const sees = lines.findIndex(({ who, line }) => who === 'pilot' && line.unlessSaid)
  if (asks < 0 || lineIndex <= asks || lineIndex > sees || firstHas(s, 'firstPassed', flight.t, detours)) return undefined
  return needless(s, session, lines[sees]!) ? undefined : sightOf(s, flight, detours)
}

export interface Result {
  id: LineId
  /** Index in the script. Absent for a mistake made in a part of the flight that the pilot did again otherwise. */
  line?: number
  /** `unsaid`: nothing to blame, for instance because the tower never asked for it. */
  outcome: 'right' | 'faulty' | 'skipped' | 'unsaid'
  faults: Fault[]
  /** After the mistakes, the pilot said it right, by themselves. */
  recovered?: true
}

/** What became of each message of the pilot. */
export function results(s: Scenario, session: LiveSession): Result[] {
  const lines = wholeScript(s, session)
  // The answers to the others are apart: see `replyResults`.
  const all = session.faults.filter((x): x is Fault & { id: LineId } => x.id !== undefined)
  const said = lines.flatMap((x, line): Result[] => {
    if (x.who !== 'pilot') return []
    const faults = all.filter((f) => sameLine(f.id, x.id))
    if ((x.line.optional || needless(s, session, x)) && !faults.length && !session.log.some((said) => said.line === line)) return []
    const passed = session.log.find((said) => said.who === 'pilot' && said.line === line && said.passed)
    const outcome = faults.length ? 'faulty' : !passed ? 'unsaid' : passed.byApp ? 'skipped' : 'right'
    const recovered = faults.length > 0 && ((passed && !passed.byApp) || faults.some((f) => f.saidLate))
    return [{ id: x.id, line, outcome, faults, ...(recovered && { recovered }) }]
  })
  const elsewhere = all.filter((f) => !lines.some((x) => sameLine(x.id, f.id)))
  const first = elsewhere.filter((f, i) => elsewhere.findIndex((x) => sameLine(x.id, f.id)) === i)
  return [...said, ...first.map(({ id }): Result => ({ id, outcome: 'faulty', faults: elsewhere.filter((x) => sameLine(x.id, id)) }))]
}

/** The message a mistake or a result is about. */
export function lineOf(s: Scenario, { step, lap, nth }: LineId): PilotLine {
  // A step that comes back does so after a look at the airfield, when nothing else gave the runway.
  const texts = (lap > 1 && s.textsOnceSeen) || s.texts
  const line = texts.steps[s.exercise.steps[step]!.id]?.radio?.[nth]
  if (line?.who !== 'pilot') throw new Error(`Line ${nth} of the step ${step} is not for the pilot`)
  return line
}

// --- A flight without a mistake --------------------------------------------------------------------

/** How long a sentence lasts when nobody listens to it, in seconds. */
export const SENTENCE_S = 4
/** Longer than any exercise, in seconds of flight. Beyond that, the data are wrong. */
export const PATIENCE_S = 3600

/** Would the next message be right at this instant, and is it worth saying? The silence of an aircraft that has to answer the tower is not a free frequency. */
export function readyToTalk(s: Scenario, session: LiveSession): boolean {
  s = scenarioAt(s, session.route)
  const route = wholeRouteOf(s, session)
  const line = script(s, route)[session.lineIndex]
  if (line?.who !== 'pilot' || session.onAir || session.owed[0]?.afterS || session.openSinceT === undefined) return false
  const step = stepAt(s, route, line.stepIndex)
  if (line.line.optional) return forcedIntent(s, step, session.flight, session.orders, session.detours) !== undefined
  return !step.waitsFor || !busy(s, step.waitsFor, session.flight, session.orders, session.detours)
}

/** Is it time for the next message? A pilot may call a little ahead; the app waits for the place itself, or until the pilot sees what they say. */
export function isTime(s: Scenario, session: LiveSession): boolean {
  if (session.dueSinceT === undefined || !readyToTalk(s, session)) return false
  return !lineNow(s, session).unlessSaid || lookedFor(s, session)?.seen !== false
}

/** What the app announces in place of the pilot. */
export function dueIntent(s: Scenario, session: LiveSession): string | null | undefined {
  s = scenarioAt(s, session.route)
  const route = wholeRouteOf(s, session)
  const line = script(s, route)[session.lineIndex]
  return (line && forcedIntent(s, stepAt(s, route, line.stepIndex), session.flight, session.orders, session.detours)) ?? session.intent
}

/** What the app says now in place of the pilot. `intent`: what it announces, where the message lets it choose. */
export function nextWords(s: Scenario, session: LiveSession, intent = dueIntent(s, session), line = lineNow(s, session)): Message {
  s = scenarioAt(s, session.route)
  return rightMessage(s, line, intent, turnNow(s, line, session.flight, session.detours))
}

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
    else if (isTimeToTune(s, session)) now(tune(s, session))
    else if (isTimeToChange(s, session)) now(changeBoth(s, session))
    else if (!said && session.slip && !session.slip.lenient) now(reply(s, session, rightReply(s, session.slip, session.flight), true))
    else if (!said && session.openSinceT !== undefined && readyToTalk(s, session)) now(speak(s, session, session.lineIndex, nextWords(s, session), true))
    else now(tickLive(s, session))
  }
  return session
}

