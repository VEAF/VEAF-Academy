/**
 * The mistakes of the other aircraft, and what the pilot answers. Four of them: somebody on the final while the
 * pilot is on the runway (`runway`), somebody who lines up while the pilot is on the final (`final`), the wrong
 * runway (`wrongRunway`), and a call on the downwind leg without the place behind the pilot (`turn`).
 * What may happen is drawn by the interface, in `Slips`. Everything here is a pure function of it and of the
 * flight, so the same past always gives the same mistake.
 */
import { blocks, slipKinds, type Block, type ExerciseStep, type OrderData, type SlipKind } from '../data/schema'
import type { FlightState, Orders } from '../sim/flight'
import { fromAxis, NM_TO_M } from '../sim/geo'
import type { Fault, Message, Transmission } from './live'
import type { Spoken } from './corrections'
import { placeFrom } from './direction'
import { reached } from './events'
import { clearsDeparture } from './departing'
import { besideStarts, passingAfter, passingStarts } from './flown'
import { landerStarts } from './lander'
import { startOrders } from './orders'
import { visitorOf, whoDoes, whoIs } from './participants'
import { inCircuit, onOtherRunway, otherNames, sentence, theirsOf, type Scenario } from './scenario'
import { blocker, busy, giveWay, hasPassed, holdsRunway, isOnTheWay, keepsOnGround, movingWay } from './spacing'
import { othersAt, outOfSight, withoutMoves, type Detour, type OtherCall } from './traffic'
import { legNow, toGo, withTurn, type Leg } from './turn'
import type { Route } from './route'
import { comesFromFar, visitorMoves, visitorStart } from './visitor'
import type { Wingman } from './wingmen'

/** One mistake of another aircraft. */
export interface Slip {
  kind: SlipKind
  callsign: string
  /** What they said, and when they began. */
  heard: string
  t: number
  /** Where the pilot was then. */
  flight: FlightState
  /** The same call without the mistake, when saying it again is enough. */
  corrected?: string
  /** The pilot had left their flight for a break: they answer for one aircraft. */
  alone?: true
  /** An answer is right, but nobody is blamed without it: the pilot is about to leave the runway. */
  lenient?: true
  /** When they had finished talking: the time to answer begins. */
  openT?: number
  /** The pilot has already answered, but not well. */
  tried?: true
  /** The pilot has given the right answer. */
  answered?: true
  /** The app gave it, in place of the pilot. */
  byApp?: true
  closedT?: number
  /** Something to say better next time in a right answer. */
  advice?: string
}

/** What another aircraft has to say. `path`: where it goes then. */
export interface Owed {
  callsign: string
  text: string
  path?: Detour['path']
  /** From a wingman: see `WingCall`. */
  onceTurned?: { n: number; text: string }
  checksIn?: number
  magic?: true
  changed?: true
  /** Absent: this aircraft. */
  who?: 'tower' | 'other'
  /** Then, the answer of the tower to this wingman, and its read-back. */
  then?: readonly Spoken[]
  /** The end of an exchange with the tower, that nobody cuts. */
  goesOn?: true
  /** This much silence first, in seconds. */
  afterS?: number
}

/** What a session keeps about the other aircraft. */
export interface OthersState {
  /** The mistake that waits for an answer. */
  slip?: Slip
  /** Those of before. */
  slips: readonly Slip[]
  detours: readonly Detour[]
  /** What the others say as soon as the frequency is free, in this order. */
  owed: readonly Owed[]
  /** Nobody told this one that the runway is taken: it goes around by itself, late. */
  sees?: string
  /** A mistake that was due while the time was fast: made in a later call. */
  putOff?: PutOff
}
/** The mistakes that a later call can make just as well. */
export type PutOff = Extract<SlipKind, 'turn' | 'wrongRunway'>

/** Time to answer, in seconds of flight, like an answer to the tower. */
export const REPLY_S = 12
/** A little late, the answer is not one more mistake. */
export const LATE_REPLY_S = 15
/** An aircraft that nobody warned goes around there, from the threshold: never close to the pilot. */
const SEES_M = 1.5 * NM_TO_M
/** The next aircraft on the final must be at least this far, for somebody new to use the runway. */
const CLEAR_M = 8 * NM_TO_M
/** Closer than that to the runway, the pilot has no time to answer. */
const TIME_TO_ANSWER_M = 2200
/** The pilot flies at least that far while somebody taxis from the parking to the holding point. */
const TIME_TO_TAXI_M = 5.5 * NM_TO_M
/** Faster than that, the pilot is about to leave the ground. */
const ROLLING_KT = 40

const textsOf = (s: Scenario) => {
  const { replies } = s.texts
  if (!replies) throw new Error(`${s.exercise.id} has no answer to the others`)
  return replies
}

// --- What the pilot can say ------------------------------------------------------------------------

/** An answer to another aircraft. `says`: which mistake it speaks of. */
export interface Reply extends Message {
  says?: { kind: SlipKind; leg?: Leg; name?: string }
  /** The answer is right, but could be better. */
  advice?: string
}

const legs: Leg[] = ['downwind', 'base', 'final']

/**
 * The aircraft named in the answers: the last one that talked, right or wrong, so the list tells nothing.
 * Not the helicopter: nobody has anything to answer to it.
 * Nobody yet: somebody who may be there.
 */
/** One of the wingmen of the pilot. */
const isMine = (s: Scenario, callsign = '') => callsign.split(' ')[0] === s.callsign.short

export function replyName(s: Scenario, log: readonly Pick<Transmission, 'who' | 'callsign'>[] = []): string {
  const last = log.findLast((x) => x.who === 'other' && whoIs(s, x.callsign ?? '')?.plan.does !== 'toParking' && !isMine(s, x.callsign))?.callsign ?? whoDoes(s, 'laps')?.callsign.short
  return last ?? otherNames.find((x) => x.short !== s.callsign.short)!.short
}

/** `alone`: the leader has left the flight for a break, and talks for one aircraft. */
const fillReply = (s: Scenario, text: string, leg: Leg | undefined, other: string, alone?: boolean) =>
  s.fill(alone ? text.replaceAll('{callsign}', '{self}') : text, { other, ...(leg && { leg: textsOf(s).legs[leg] }) })

/** Each right answer to some mistake. The place of the pilot makes three of them. */
const everyRight: { kind: SlipKind; leg?: Leg }[] =
  slipKinds.flatMap((kind): { kind: SlipKind; leg?: Leg }[] => (kind === 'turn' ? legs.map((leg) => ({ kind, leg })) : [{ kind }]))

/** Level 1. `other`: see `replyName`. The list is the same with and without a mistake. */
export function replySentences(s: Scenario, other = replyName(s), alone?: boolean): Reply[] {
  const { right, wrong } = textsOf(s)
  const fill = (text: string, leg?: Leg) => fillReply(s, text, leg, other, alone)
  return [
    ...everyRight.map((says): Reply => ({ text: fill(right[says.kind].text, says.leg), says: { ...says, name: other } })),
    ...wrong.map((x): Reply => ({ text: fill(x.text), problems: { whys: [fill(x.why)], missing: [], order: false } })),
  ]
}

/** A piece of an answer, with its part of the call. */
interface Piece { text: string; block?: Block }
const labelsFor = (s: Scenario, { kind, leg }: { kind: SlipKind; leg?: Leg }, other: string, alone?: boolean): Piece[] =>
  textsOf(s).right[kind].labels.map((x) => ({ ...x, text: fillReply(s, x.text, leg, other, alone) }))

/** Level 2: every piece of every right answer. */
export const replyLabels = (s: Scenario, other = replyName(s), alone?: boolean): string[] => [...new Set(everyRight.flatMap((x) => labelsFor(s, x, other, alone).map(({ text }) => text)))]

const noOf = (s: Scenario) => textsOf(s).right.runway.labels.find((x) => !x.block)!.text

/** The answer made of these labels. « Négatif » is right anywhere, but it stops the other one sooner as the first word. */
export function composeReply(s: Scenario, parts: string[], other = replyName(s), alone?: boolean): Reply {
  const no = noOf(s)
  const says = everyRight.find((x) => !partsProblems(s, parts, labelsFor(s, x, other, alone)).length)
  // No comma in « Négatif Bengal », nor in « Archer sur la piste ».
  const text = parts.reduce((all, x, i) => all + (i === 0 ? '' : (parts[i - 1] === no && x === other) || [s.callsign.short, s.interpolate('{self}')].includes(parts[i - 1]!) ? ' ' : ', ') + x, '') + '.'
  const said = { text: text.charAt(0).toUpperCase() + text.slice(1), parts }
  // What exactly is wrong depends on the mistake of the other one: see `replyProblems`.
  if (!says) return { ...said, problems: { whys: [], missing: [], order: false } }
  return { ...said, says: { ...says, name: other }, ...(parts.indexOf(no) > 0 && { advice: s.interpolate(textsOf(s).noFirst) }) }
}

/** What keeps these labels from being this answer: something missing, something too many, or a part of the call too early. */
function partsProblems(s: Scenario, parts: string[], pieces: Piece[]): string[] {
  const words = pieces.map((x) => x.text)
  const { missing, extra, misplaced } = textsOf(s)
  const no = noOf(s)
  const list = (x: string[]) => x.map((label) => `«\u00a0${label}\u00a0»`).join(', ')
  const lacks = words.filter((x) => !parts.includes(x))
  const more = parts.filter((x) => x !== no && !words.includes(x))
  if (lacks.length || more.length) {
    return [...(lacks.length ? [s.fill(missing, { labels: list(lacks) })] : []), ...(more.length ? [s.fill(extra, { labels: list(more) })] : [])]
  }
  // Inside a part, any order is right.
  const mine = parts.flatMap((label) => pieces.filter((x) => x.text === label && x.block).map((x) => ({ label, at: blocks.indexOf(x.block!) })))
  const early = mine.find((x, i) => mine.slice(i + 1).some((y) => y.at < x.at))
  if (!early) return []
  const before = mine.filter((x) => x.at < early.at && mine.indexOf(x) > mine.indexOf(early)).toSorted((a, b) => a.at - b.at)[0]!
  return [s.fill(misplaced, { label: early.label, before: before.label })]
}

/** What the pilot has to say. Their place is the one they have now, or had when the other one talked. */
export function rightReply(s: Scenario, slip: Slip, flight = slip.flight): Reply {
  const leg = slip.kind === 'turn' ? legNow(s, flight) ?? legNow(s, slip.flight) : undefined
  return { text: fillReply(s, textsOf(s).right[slip.kind].text, leg, slip.callsign, slip.alone), says: { kind: slip.kind, leg, name: slip.callsign } }
}

/** Why the other one is wrong. */
export const whySlip = (s: Scenario, slip: Slip): string => fillReply(s, textsOf(s).right[slip.kind].why, undefined, slip.callsign)

export const needlessWhy = (s: Scenario): string => textsOf(s).needless

/** What is wrong with this answer to this mistake. Empty: it is right. */
export function replyProblems(s: Scenario, slip: Slip, flight: FlightState, { says, problems, parts }: Reply): string[] {
  const { otherwise, wrongName, wrongLeg } = textsOf(s)
  if (problems) return parts ? partsProblems(s, parts, labelsFor(s, rightReply(s, slip, flight).says!, slip.callsign, slip.alone)) : problems.whys
  if (says?.kind !== slip.kind) return [otherwise]
  if (says.name && says.name !== slip.callsign) return [wrongName]
  if (says.leg && ![legNow(s, slip.flight), legNow(s, flight)].includes(says.leg)) return [fillReply(s, wrongLeg, says.leg, slip.callsign)]
  return []
}

// --- When the others make a mistake ----------------------------------------------------------------

/** What the flight of the pilot looks like to the others. */
export interface PilotNow {
  flight: FlightState
  /** The orders of the present step. */
  does: (order: OrderData['do']) => boolean
  /** Nothing to say, or not yet: the answer takes no time away from the pilot's own message. */
  free: boolean
  /** See `Slip`. */
  alone: boolean
  /** Has the pilot told everybody that they are on the final? */
  saidFinal: boolean
}

const onRunway = (s: Scenario, flight: FlightState) => reached(s, flight, startOrders(s), 'onRunway')
const staysOnRunway = ({ flight, does }: PilotNow) => does('lineUp') || does('brake') || (does('takeoff') && flight.speedKt < ROLLING_KT)

/** What is wrong in this call, if anything, with what is really said. `putOff`: a mistake that still has to be made. */
export function slipOf(s: Scenario, call: OtherCall, pilot: PilotNow, putOff?: PutOff): Slip | undefined {
  // On the other runway, nobody expects an answer from the pilot.
  if (!s.slips || s.apart) return undefined
  const { flight } = pilot
  const base = { callsign: call.callsign, t: flight.t, flight, ...(pilot.alone && { alone: true as const }) }
  const step = s.exercise.steps.find((x) => x.id === call.step)
  // A helicopter, or a wingman.
  if (!step) return undefined
  const comes = whoIs(s, call.callsign)?.plan
  // A flight does not go around for a pilot who is in its way.
  if (comes?.does === 'moves' && comes.wingmen) return undefined
  if (step.calls![0]!.opens === 'finalLevel' && onRunway(s, flight)) {
    return { ...base, kind: 'runway', heard: call.text, ...(!staysOnRunway(pilot) && { lenient: true }) }
  }
  // Nothing is drawn where the pilot may answer, and nobody makes a mistake.
  const drawn = s.slips.calls[call.nth % s.slips.calls.length] ?? { runway: false, turn: false }
  // Who came for one mistake only makes that one.
  if (!pilot.free || !['laps', 'moves'].includes(comes?.does ?? '')) return undefined
  const ahead = toGo(s, flight)
  if ((drawn.turn || putOff === 'turn') && call.turn?.includes(s.callsign.short) && ahead !== undefined && ahead > TIME_TO_ANSWER_M) {
    return { ...base, kind: 'turn', heard: call.text.replace(`, ${call.turn}`, ''), corrected: call.text }
  }
  const runway = new RegExp(`\\b${s.runway}\\b`)
  if ((drawn.runway || putOff === 'wrongRunway') && runway.test(call.text)) {
    return { ...base, kind: 'wrongRunway', heard: onOtherRunway(s, call.text), corrected: call.text }
  }
  return undefined
}

/** The words of a call that belongs to the step with these orders, for another aircraft. */
function callOf(s: Scenario, callsign: string, does: (order: OrderData) => boolean, intent?: string): string {
  const step = s.exercise.steps.find((x) => x.options.some((o) => o.correct && o.orders.some(does)))!
  const line = s.rawTexts.steps[step.id]!.radio!.find((x) => x.who === 'pilot')!
  // What may be left out is left out: their calls stay short.
  return s.fill(withTurn(sentence(line, intent ?? null)), { callsign })
}

export const visitorCalls = {
  /** `it`: what they fly. */
  fromFar: (s: Scenario, callsign: string, it: Pick<Scenario['aircraft'], 'name' | 'radioName'> = theirsOf(s, callsign).aircraft) => {
    return s.fill(textsOf(s).fromFar.value, { callsign, type: it.radioName?.value.short ?? it.name, from: placeFrom(s, fromAxis(s.world.runway, -CLEAR_M, 0)) })
  },
  straightIn: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'leg' && x.leg === 'final', 'touch'),
  taxi: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'taxi' && x.to === 'holdingPoint'),
  lineUp: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'lineUp'),
  takeOff: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'takeoff'),
}

/** What the others say once they know. */
export const afterwards = {
  goAround: (s: Scenario, other: string) => s.fill(textsOf(s).goAround.value, { other }),
  hold: (s: Scenario, other: string) => s.fill(textsOf(s).hold.value, { other }),
  correct: (s: Scenario, said: string) => s.fill(textsOf(s).correction.value, { said: said.replace(`${s.airfield.station}, `, '') }),
}

const nobodyClose = (s: Scenario, t: number, detours: readonly Detour[]) =>
  othersAt(s, t, detours).every(({ flight, laps }) => !laps || (!flight.onGround && (toGo(s, flight) ?? Infinity) > CLEAR_M))

/** Who is there from the first second, out of the laps of the circuit. The visitor who comes to the holding point is on the parking. */
export const othersStart = (s: Scenario, live = false): readonly Detour[] => [
  ...besideStarts(s),
  ...passingStarts(s),
  ...s.others.flatMap(({ callsign, plan }): readonly Detour[] => {
    if (plan.does === 'lands' || plan.does === 'departs') return landerStarts(s, live)
    const visitor = visitorOf(s)
    // Step by step, somebody who comes for a mistake needs the stops: nobody could answer without them.
    if (plan.does === 'visits' && comesFromFar(visitor)) return live || s.stops ? [visitorStart(s, visitor, live)] : []
    return s.slips && plan.does === 'visits' && plan.when === 'holding' ? [{ callsign: callsign.short, t: 0, path: 'parked' }] : []
  }),
]

const lastDetour = (state: OthersState, callsign: string) => state.detours.findLast((x) => x.callsign === callsign)

/** The visitor makes their mistake now. */
export function visitorSlip(s: Scenario, state: OthersState, pilot: PilotNow): { slip: Slip; detour?: Detour } | undefined {
  const visitor = visitorOf(s)
  const { flight } = pilot
  const callsign = visitor?.callsign.short
  if (!visitor || !callsign || s.apart || state.slip || state.slips.some((x) => x.callsign === callsign)) return undefined
  const base = { callsign, t: flight.t, flight, ...(pilot.alone && { alone: true as const }) }
  const { when } = visitor.plan
  if (when === 'holding') {
    const m = toGo(s, flight)
    const ready = lastDetour(state, callsign)?.path === 'taxi' && othersAt(s, flight.t, state.detours).some((x) => x.callsign === callsign && reached(s, x.flight, startOrders(s), 'holdingPoint'))
    if (!ready || !pilot.saidFinal || !pilot.free || legNow(s, flight) !== 'final' || m === undefined || m < TIME_TO_ANSWER_M) return undefined
    return { slip: { ...base, kind: 'final', heard: visitorCalls.lineUp(s, callsign) }, ...(visitor.plan.deaf && { detour: { callsign, t: flight.t, path: 'lineUp' as const } }) }
  }
  if (comesFromFar(visitor)) {
    if (lastDetour(state, callsign)?.path !== 'straightIn' || !onRunway(s, flight) || !staysOnRunway(pilot)) return undefined
    return { slip: { ...base, kind: 'runway', heard: visitorCalls.straightIn(s, callsign) } }
  }
  const now = onRunway(s, flight) && ((when === 'takeoff' && pilot.does('lineUp')) || pilot.does('brake'))
  if (!now || !nobodyClose(s, flight.t, state.detours)) return undefined
  return { slip: { ...base, kind: 'runway', heard: visitorCalls.straightIn(s, callsign) }, detour: { callsign, t: flight.t, path: 'straightIn' } }
}

/**
 * Who goes around climbs along the runway, and turns when it does not follow the pilot too closely: far behind
 * them, or in front of them.
 */
function mayTurn(s: Scenario, callsign: string, it: FlightState, pilot: FlightState): boolean {
  if (!reached(theirsOf(s, callsign), it, startOrders(s), 'crosswindTurn')) return false
  const mine = inCircuit(s, it)
  const theirs = inCircuit(s, pilot)
  // At the latest, however the pilot flies.
  if (pilot.onGround || theirs.along < 0 || mine.along > s.runwayLengthM + LONG_CLIMB_M) return true
  return legNow(s, pilot) === undefined && theirs.along < mine.along && theirs.out < s.spacingM / 2
}
const LONG_CLIMB_M = 4 * NM_TO_M

type Moving = OthersState & { orders: Orders; wing: readonly Wingman[]; route: Route }

/** Who comes and goes waits for somebody, or goes on. They are on both of two runways side by side. */
function makeMove<T extends Moving>(s: Scenario, state: T, flight: FlightState, announced?: ExerciseStep): T | undefined {
  const way = movingWay(s, state.detours, { flight, orders: state.orders, wing: state.wing, route: state.route, announced })
  return way && { ...state, detours: [...state.detours, way.detour], ...(way.says && { owed: [...state.owed, { callsign: way.detour.callsign, text: way.says }] }) }
}

/** Another aircraft gives way with a 360, and says so, or the tower clears one to take off before the pilot lands. Nobody has to: nothing. */
export function makeWay<T extends Moving>(s: Scenario, state: T, flight: FlightState, announced?: ExerciseStep): T | undefined {
  const moves = makeMove(s, state, flight, announced)
  if (moves || s.apart) return moves
  const passing = passingAfter(s, { ...state, flight })
  if (passing.length) return { ...state, detours: [...state.detours, ...passing] }
  const cleared = clearsDeparture(s, flight, state.detours)
  if (cleared.length) return { ...state, detours: [...state.detours, ...cleared] }
  const way = giveWay(s, state.detours, flight, state.orders, state.wing, state.route, announced)
  if (!way) return undefined
  const { detour, says } = way
  return { ...state, detours: [...state.detours, detour], ...(says && { owed: [...state.owed, { callsign: detour.callsign, text: says }] }) }
}

/** The others move because of the flight of the pilot, whoever is talking. `knows`: the pilot knows the runway in use. `announced`: see `giveWay`. */
export function moveOthers<T extends Moving>(s: Scenario, state: T, flight: FlightState, knows: boolean, announced?: ExerciseStep): T {
  const moves = s.apart && makeMove(s, state, flight, announced)
  if (moves) return moves
  if (s.apart) return { ...state, ...moveOthers(withoutMoves(s.apart), { ...state, wing: [], orders: startOrders(s.apart) }, outOfSight(flight), knows), wing: state.wing, orders: state.orders }
  const way = makeWay(s, state, flight, announced)
  if (way) return way
  if (!s.slips) return state
  const { t } = flight
  // Around the circuit again, once there is room.
  const climbing = [...new Set(state.detours.map((x) => x.callsign))].find((x) => lastDetour(state, x)?.path === 'goAround')
  const up = climbing && othersAt(s, t, state.detours).find((x) => x.callsign === climbing)
  if (up && mayTurn(s, up.callsign, up.flight, flight)) return { ...state, detours: [...state.detours, { callsign: up.callsign, t, path: 'lap' }] }
  const go = (callsign: string, path: Detour['path'], text: string): T => ({ ...state, detours: [...state.detours, { callsign, t, path }], owed: [...state.owed, { callsign, text }] })
  const { sees } = state
  if (sees) {
    const it = othersAt(s, t, state.detours).find((x) => x.callsign === sees)
    if (!it || inCircuit(s, it.flight).along < -SEES_M) return state
    return { ...go(sees, 'goAround', afterwards.goAround(s, sees)), sees: undefined }
  }
  const visitor = visitorOf(s)
  if (comesFromFar(visitor)) {
    const { short } = visitor.callsign
    const called = [state.slip, ...state.slips].some((x) => x?.callsign === short)
    const goes = s.exercise.steps[state.route.at(-1)!]!.options.some((x) => x.correct && x.orders.some((y) => y.do === 'goTo' && y.place === 'final'))
    const { detour, says } = visitorMoves(s, visitor, state.detours, flight, called, goes) ?? {}
    if (!detour) return state
    const text = says && (says === 'goAround' ? afterwards.goAround(s, short) : visitorCalls[says](s, short))
    return { ...state, detours: [...state.detours, detour], ...(text && { owed: [...state.owed, { callsign: short, text }] }) }
  }
  if (visitor?.plan.when !== 'holding' || state.slip || state.owed.length) return state
  const callsign = visitor.callsign.short
  const last = lastDetour(state, callsign)
  const m = toGo(s, flight)
  // Early enough to be at the holding point before the pilot lands: they never meet on the taxiway.
  const comes = knows && m !== undefined && m > TIME_TO_TAXI_M && !othersAt(s, t, state.detours).some((x) => x.callsign !== callsign && x.flight.onGround && isOnTheWay(s, x.callsign, t, state.detours))
  if (last?.path === 'parked') return comes ? go(callsign, 'taxi', visitorCalls.taxi(s, callsign)) : state
  if (!last) return state
  // Lined up: takes off by the rule of the pilot too.
  if (last.path === 'lineUp') {
    const it = othersAt(s, t, state.detours).find((x) => x.callsign === callsign)
    const ready = it && it.flight.speedKt < 0.5 && onRunway(s, it.flight)
    const free = [flight, ...state.wing.map((x) => x.flight)].every((x) => !keepsOnGround(s, x, visitor.plan.deaf)) && !blocker(s, 'climbOut', flight, state.orders, state.detours, callsign)
    return ready && free ? go(callsign, 'depart', visitorCalls.takeOff(s, callsign)) : state
  }
  // Kept at the holding point by the pilot: goes by the rule that the pilot follows there, and gives way to them too.
  if (last.path !== 'taxi' || !state.slips.some((x) => x.callsign === callsign)) return state
  const leg = legNow(s, flight)
  const passed = hasPassed(s, flight) || (flight.onGround ? reached(s, flight, startOrders(s), 'vacated') : leg !== 'base' && leg !== 'final')
  const pilotAway = passed && !(state.wing.length && holdsRunway(s, flight, state.orders, state.wing, state.route))
  return pilotAway && !busy(s, 'runway', flight, state.orders, state.detours) ? go(callsign, 'lineUp', visitorCalls.lineUp(s, callsign)) : state
}

/** What the others said that was wrong, what became of it, and the answers that nobody needed. */
export interface ReplyResult {
  slip?: Slip
  outcome: 'right' | 'faulty' | 'skipped'
  faults: Fault[]
  /** After the mistakes, the pilot gave the right answer, by themselves. */
  recovered?: true
}

export function replyResults({ slips }: OthersState, faults: Fault[]): ReplyResult[] {
  const mine = faults.filter((x) => !x.id)
  const known = (f: Fault) => slips.some((x) => x.t === f.slip?.t)
  return [
    ...slips.filter((x) => !x.lenient || x.answered || mine.some((f) => f.slip?.t === x.t)).map((slip): ReplyResult => {
      const its = mine.filter((f) => f.slip?.t === slip.t)
      const recovered = its.length > 0 && ((slip.answered && !slip.byApp) || its.some((f) => f.saidLate))
      return { slip, outcome: its.length ? 'faulty' : slip.byApp ? 'skipped' : 'right', faults: its, ...(recovered && { recovered }) }
    }),
    ...mine.filter((f) => !known(f)).map((f): ReplyResult => ({ slip: f.slip, outcome: 'faulty', faults: [f] })),
  ]
}
