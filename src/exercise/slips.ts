/**
 * The mistakes of the other aircraft, and what the pilot answers. Four of them: somebody on the final while the
 * pilot is on the runway (`runway`), somebody who lines up while the pilot is on the final (`final`), the wrong
 * runway (`wrongRunway`), and a call on the downwind leg without the place behind the pilot (`turn`).
 * What may happen is drawn by the interface, in `Slips`. Everything here is a pure function of it and of the
 * flight, so the same past always gives the same mistake.
 */
import { slipKinds, type OrderData, type SlipKind } from '../data/schema'
import type { FlightState, Orders } from '../sim/flight'
import { NM_TO_M } from '../sim/geo'
import type { Fault, Message, Transmission } from './live'
import { reached } from './events'
import { startOrders } from './orders'
import { inCircuit, planeNames, type Scenario } from './scenario'
import { giveWay } from './spacing'
import { othersAt, type Detour, type OtherCall } from './traffic'
import { legNow, toGo, withTurn, type Leg } from './turn'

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
}

/** What another aircraft has to say. `path`: where it goes then. */
export interface Owed {
  callsign: string
  text: string
  path?: Detour['path']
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
}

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
}

const legs: Leg[] = ['downwind', 'base', 'final']

/**
 * The aircraft named in the answers: the last one that talked, right or wrong, so the list tells nothing.
 * Not the helicopter: nobody has anything to answer to it.
 * Nobody yet: somebody who may be there.
 */
export function replyName(s: Scenario, log: readonly Transmission[] = []): string {
  const last = log.findLast((x) => x.who === 'other' && x.callsign !== s.helicopter?.callsign.short)?.callsign ?? s.others[0]?.callsign.short
  return last ?? `${planeNames.find((x) => !s.callsign.short.startsWith(`${x.short} `))!.short} 1`
}

const fillReply = (s: Scenario, text: string, leg: Leg | undefined, other: string) =>
  s.fill(text, { other, ...(leg && { leg: textsOf(s).legs[leg] }) })

/** Each right answer to some mistake. The place of the pilot makes three of them. */
const everyRight: { kind: SlipKind; leg?: Leg }[] =
  slipKinds.flatMap((kind): { kind: SlipKind; leg?: Leg }[] => (kind === 'turn' ? legs.map((leg) => ({ kind, leg })) : [{ kind }]))

/** Level 1. `other`: see `replyName`. The list is the same with and without a mistake. */
export function replySentences(s: Scenario, other = replyName(s)): Reply[] {
  const { right, wrong } = textsOf(s)
  const fill = (text: string, leg?: Leg) => fillReply(s, text, leg, other)
  return [
    ...everyRight.map((says): Reply => ({ text: fill(right[says.kind].text, says.leg), says: { ...says, name: other } })),
    ...wrong.map((x): Reply => ({ text: fill(x.text), problems: { whys: [fill(x.why)], missing: [], order: false } })),
  ]
}

const labelsFor = (s: Scenario, { kind, leg }: { kind: SlipKind; leg?: Leg }, other: string) =>
  textsOf(s).right[kind].labels.map((x) => fillReply(s, x, leg, other))

/** Level 2: every piece of every right answer. */
export const replyLabels = (s: Scenario, other = replyName(s)): string[] => [...new Set(everyRight.flatMap((x) => labelsFor(s, x, other)))]

/** The answer made of these labels. « Négatif » is always right, before or after the name of the other aircraft. */
export function composeReply(s: Scenario, parts: string[], other = replyName(s)): Reply {
  const { right, unclear } = textsOf(s)
  const no = fillReply(s, right.runway.labels[0]!, undefined, other)
  const rest = (list: string[]) => list.filter((x) => x !== other && x !== no)
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
  const says = everyRight.find((x) => {
    const words = labelsFor(s, x, other)
    const start = parts.length - rest(words).length
    return words.every((w) => parts.includes(w)) && same(parts.slice(start), rest(words)) && !rest(parts.slice(0, start)).length
  })
  // No comma in « Négatif Bengal 1 », nor in « Archer 1 sur la piste ».
  const text = parts.reduce((all, x, i) => all + (i === 0 ? '' : (parts[i - 1] === no && x === other) || parts[i - 1] === s.callsign.short ? ' ' : ', ') + x, '') + '.'
  const said = { text: text.charAt(0).toUpperCase() + text.slice(1), parts }
  return says ? { ...said, says: { ...says, name: other } } : { ...said, problems: { whys: [unclear], missing: [], order: false } }
}

/** What the pilot has to say. Their place is the one they have now, or had when the other one talked. */
export function rightReply(s: Scenario, slip: Slip, flight = slip.flight): Reply {
  const leg = slip.kind === 'turn' ? legNow(s, flight) ?? legNow(s, slip.flight) : undefined
  return { text: fillReply(s, textsOf(s).right[slip.kind].text, leg, slip.callsign), says: { kind: slip.kind, leg, name: slip.callsign } }
}

/** Why the other one is wrong. */
export const whySlip = (s: Scenario, slip: Slip): string => fillReply(s, textsOf(s).right[slip.kind].why, undefined, slip.callsign)

export const needlessWhy = (s: Scenario): string => textsOf(s).needless

/** What is wrong with this answer to this mistake. Nothing: it is right. */
export function replyProblem(s: Scenario, slip: Slip, flight: FlightState, { says, problems }: Reply): string | undefined {
  if (problems) return problems.whys[0]
  const { otherwise, wrongName } = textsOf(s)
  if (says?.kind !== slip.kind) return otherwise
  if (says.name && says.name !== slip.callsign) return wrongName
  if (slip.kind === 'turn' && ![legNow(s, slip.flight), legNow(s, flight)].includes(says.leg)) return otherwise
  return undefined
}

// --- When the others make a mistake ----------------------------------------------------------------

/** What the flight of the pilot looks like to the others. */
export interface PilotNow {
  flight: FlightState
  /** The orders of the present step. */
  does: (order: OrderData['do']) => boolean
  /** Nothing to say, or not yet: the answer takes no time away from the pilot's own message. */
  free: boolean
  /** Has the pilot told everybody that they are on the final? */
  saidFinal: boolean
}

const onRunway = (s: Scenario, flight: FlightState) => reached(s, flight, startOrders(s), 'onRunway')
const staysOnRunway = ({ flight, does }: PilotNow) => does('lineUp') || does('brake') || (does('takeoff') && flight.speedKt < ROLLING_KT)

/** What is wrong in this call, if anything, with what is really said. */
export function slipOf(s: Scenario, call: OtherCall, pilot: PilotNow): Slip | undefined {
  if (!s.slips) return undefined
  const { flight } = pilot
  const base = { callsign: call.callsign, t: flight.t, flight }
  const step = s.exercise.steps.find((x) => x.id === call.step)
  if (!step) return undefined
  if (step.calls![0]!.opens === 'finalRollOut' && onRunway(s, flight)) {
    return { ...base, kind: 'runway', heard: call.text, ...(!staysOnRunway(pilot) && { lenient: true }) }
  }
  const drawn = s.slips.calls[call.nth % s.slips.calls.length]!
  // Who came for one mistake only makes that one.
  if (!pilot.free || !s.others.some((x) => x.callsign.short === call.callsign)) return undefined
  const ahead = toGo(s, flight)
  if (drawn.turn && call.turn?.includes(s.callsign.short) && ahead !== undefined && ahead > TIME_TO_ANSWER_M) {
    return { ...base, kind: 'turn', heard: call.text.replace(`, ${call.turn}`, ''), corrected: call.text }
  }
  // As a whole word: the callsign has numbers too.
  const runway = new RegExp(`\\b${s.runway}\\b`)
  if (drawn.runway && runway.test(call.text)) return { ...base, kind: 'wrongRunway', heard: call.text.replace(runway, s.otherRunway), corrected: call.text }
  return undefined
}

/** The words of a call that belongs to the step with these orders, for another aircraft. */
function callOf(s: Scenario, callsign: string, does: (order: OrderData) => boolean, intent?: string): string {
  const step = s.exercise.steps.find((x) => x.options.some((o) => o.correct && o.orders.some(does)))!
  const line = s.texts.steps[step.id]!.radio!.find((x) => x.who === 'pilot')!
  const words = line.elements.map((e) => ('text' in e ? e.text : (e.choices.find((c) => c.intent === intent) ?? e.choices[0]!).text))
  return s.fill(withTurn(`${words.join(', ')}.`), { callsign })
}

export const visitorCalls = {
  straightIn: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'leg' && x.leg === 'final', 'touch'),
  taxi: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'taxi' && x.to === 'holdingPoint'),
  lineUp: (s: Scenario, callsign: string) => callOf(s, callsign, (x) => x.do === 'lineUp'),
}

/** What the others say once they know. */
export const afterwards = {
  goAround: (s: Scenario, other: string) => s.fill(textsOf(s).goAround.value, { other }),
  hold: (s: Scenario, other: string) => s.fill(textsOf(s).hold.value, { other }),
  correct: (s: Scenario, said: string) => s.fill(textsOf(s).correction.value, { said: said.replace(`${s.airfield.station}, `, '') }),
}

const nobodyClose = (s: Scenario, t: number, detours: readonly Detour[]) =>
  othersAt(s, t, detours).every(({ flight, laps }) => !laps || (!flight.onGround && (toGo(s, flight) ?? Infinity) > CLEAR_M))

const lastDetour = (state: OthersState, callsign: string) => state.detours.findLast((x) => x.callsign === callsign)

/** The visitor makes their mistake now. */
export function visitorSlip(s: Scenario, state: OthersState, pilot: PilotNow): { slip: Slip; detour?: Detour } | undefined {
  const visitor = s.slips?.visitor
  const { flight } = pilot
  const callsign = visitor?.callsign.short
  if (!visitor || !callsign || state.slip || state.slips.some((x) => x.callsign === callsign)) return undefined
  const base = { callsign, t: flight.t, flight }
  if (visitor.when === 'holding') {
    const m = toGo(s, flight)
    const ready = lastDetour(state, callsign)?.path === 'taxi' && othersAt(s, flight.t, state.detours).some((x) => x.callsign === callsign && reached(s, x.flight, startOrders(s), 'holdingPoint'))
    if (!ready || !pilot.saidFinal || !pilot.free || legNow(s, flight) !== 'final' || m === undefined || m < TIME_TO_ANSWER_M) return undefined
    return { slip: { ...base, kind: 'final', heard: visitorCalls.lineUp(s, callsign) } }
  }
  const now = onRunway(s, flight) && ((visitor.when === 'takeoff' && pilot.does('lineUp')) || pilot.does('brake'))
  if (!now || !nobodyClose(s, flight.t, state.detours)) return undefined
  return { slip: { ...base, kind: 'runway', heard: visitorCalls.straightIn(s, callsign) }, detour: { callsign, t: flight.t, path: 'straightIn' } }
}

/**
 * Who goes around climbs along the runway, and turns when it does not follow the pilot too closely: far behind
 * them, or in front of them.
 */
function mayTurn(s: Scenario, it: FlightState, pilot: FlightState): boolean {
  if (!reached(s, it, startOrders(s), 'crosswindTurn')) return false
  const mine = inCircuit(s, it)
  const theirs = inCircuit(s, pilot)
  // At the latest, however the pilot flies.
  if (pilot.onGround || theirs.along < 0 || mine.along > s.runwayLengthM + LONG_CLIMB_M) return true
  return legNow(s, pilot) === undefined && theirs.along < mine.along && theirs.out < s.spacingM / 2
}
const LONG_CLIMB_M = 4 * NM_TO_M

/** The others move because of the flight of the pilot, whoever is talking. `knows`: the pilot knows the runway in use. */
export function moveOthers<T extends OthersState & { orders: Orders }>(s: Scenario, state: T, flight: FlightState, knows: boolean): T {
  const way = giveWay(s, state.detours, flight, state.orders)
  if (way) {
    const { detour, says } = way
    return { ...state, detours: [...state.detours, detour], ...(says && { owed: [...state.owed, { callsign: detour.callsign, text: says }] }) }
  }
  if (!s.slips) return state
  const { t } = flight
  // Around the circuit again, once there is room.
  const climbing = [...new Set(state.detours.map((x) => x.callsign))].find((x) => lastDetour(state, x)?.path === 'goAround')
  const up = climbing && othersAt(s, t, state.detours).find((x) => x.callsign === climbing)
  if (up && mayTurn(s, up.flight, flight)) return { ...state, detours: [...state.detours, { callsign: up.callsign, t, path: 'lap' }] }
  const go = (callsign: string, path: Detour['path'], text: string): T => ({ ...state, detours: [...state.detours, { callsign, t, path }], owed: [...state.owed, { callsign, text }] })
  const { sees } = state
  if (sees) {
    const it = othersAt(s, t, state.detours).find((x) => x.callsign === sees)
    if (!it || inCircuit(s, it.flight).along < -SEES_M) return state
    return { ...go(sees, 'goAround', afterwards.goAround(s, sees)), sees: undefined }
  }
  const visitor = s.slips.visitor
  if (visitor?.when !== 'holding' || state.slip || state.owed.length) return state
  const callsign = visitor.callsign.short
  const last = lastDetour(state, callsign)
  const m = toGo(s, flight)
  // Early enough to be at the holding point before the pilot lands: they never meet on the taxiway.
  const comes = knows && m !== undefined && m > TIME_TO_TAXI_M
  if (!last) return comes ? go(callsign, 'taxi', visitorCalls.taxi(s, callsign)) : state
  // Kept at the holding point by the pilot: goes once the runway is free for long enough.
  if (last.path !== 'taxi' || !state.slips.some((x) => x.callsign === callsign)) return state
  const past = flight.onGround ? reached(s, flight, startOrders(s), 'vacated') : (m === undefined && inCircuit(s, flight).along > s.runwayLengthM)
  return past && nobodyClose(s, t, state.detours) ? go(callsign, 'depart', visitorCalls.lineUp(s, callsign)) : state
}

/** What the others said that was wrong, what became of it, and the answers that nobody needed. */
export interface ReplyResult {
  slip?: Slip
  outcome: 'right' | 'faulty' | 'skipped'
  faults: Fault[]
}

export function replyResults({ slips }: OthersState, faults: Fault[]): ReplyResult[] {
  const mine = faults.filter((x) => !x.id)
  const known = (f: Fault) => slips.some((x) => x.t === f.slip?.t)
  return [
    ...slips.filter((x) => !x.lenient || x.answered || mine.some((f) => f.slip?.t === x.t)).map((slip): ReplyResult => {
      const its = mine.filter((f) => f.slip?.t === slip.t)
      return { slip, outcome: its.length ? 'faulty' : slip.byApp ? 'skipped' : 'right', faults: its }
    }),
    ...mine.filter((f) => !known(f)).map((f): ReplyResult => ({ slip: f.slip, outcome: 'faulty', faults: [f] })),
  ]
}
