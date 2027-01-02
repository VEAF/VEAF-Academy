/**
 * The wingmen of the pilot, who leads the flight. They fly with the same model as everybody: each one gets orders,
 * none follows a path. In formation, they steer towards their place beside the leader: up to the runway for two
 * aircraft without a break. After a break, each one flies its own circuit, and turns to the runway once it would land
 * long enough after the aircraft before it.
 * Their state is in the session, so the time bar and « Réessayer » bring them back too.
 */
import type { EventName, OrderData } from '../data/schema'
import { BRAKE_KT_S, flapLimit, heightFt, linedUp, step as fly, STEP_S, stallSpeed, TOUCHDOWN_M, type FlightState, type Orders } from '../sim/flight'
import { FT_TO_M, fromAxis, KT_TO_MS, norm360, onAxis, turnTo, type Point } from '../sim/geo'
import { baseTurnM, lastTurnM, reached } from './events'
import { giveOrders, halfOfRunway, isComingBack, LINE_UP_KT, lineUpPath, queuePath, takeoffLine, taxiPath, wingSide } from './orders'
import { inCircuit, isBreaking, HOLDING_POINT_M, isDeparting, memberOf, nextFrequency, phaseOf, places, sentence, STAND_M, type Scenario } from './scenario'
import { firstHas, mayDelay, othersAt, type Detour } from './traffic'
import { legNow } from './turn'

export type WingPhase =
  | 'formation'
  /** The leader has broken: straight on along the runway, up to its own turn. */
  | 'straight'
  | 'break'
  /** Alone on the downwind leg, up to its turn: a last turn after a break, a base leg after a go-around. */
  | 'downwind'
  | 'base'
  | 'final'
  | 'runway'
  /** Out of the runway: it waits behind the leader. */
  | 'clear'
  | 'taxi'
  | 'goAround'
  | 'crosswind'
  /** Before the take-off of the flight: at the parking, on the way to the holding point, on the way to its place on the runway. */
  | 'parked'
  | 'queue'
  | 'lineUp'
  /** From full power to just above the ground. Then it joins the formation. */
  | 'takeoff'

/** Second of flight, and metres from the threshold. */
interface Landing {
  t: number
  along: number
}

const LEVEL = { downwind: 'downwindLevel', base: 'baseLevel', final: 'finalLevel' } as const
type OwedCall = keyof typeof LEVEL

/** What the last wingman has to say. When the pilot flies it, the moment is only a cue: they say it themselves. */
export type Cue = 'checkIn' | 'briefing' | 'linedUp' | 'runUp' | 'airborne' | 'break' | 'lastTurn' | 'clear'

export interface Wingman {
  /** Number in the flight: the leader is the first one. */
  n: number
  phase: WingPhase
  flight: FlightState
  orders: Orders
  /** Second of its own break, while it goes straight on. */
  breakT?: number
  /** Landed in formation with the leader. */
  pair?: true
  /** At the parking, once the leader has asked: second when it says that it is there, then: it has said so. */
  checkT?: number
  /** Back from a mission: it says so in the air, once it has changed its frequency. */
  inAir?: true
  checkedIn?: true
  /** The last one, once everybody is in place on the runway: it has said so. */
  said?: true
  /** Second of its answer to the run-up, then: it has answered. */
  answerT?: number
  answered?: true
  /** Second of its own full power. */
  rollT?: number
  /** On the way to the AWACS, or back: it has answered the leader, then it has said that it is on the new frequency. */
  handover?: 'answered' | 'there'
  /** Came from a break: its circuit is short. */
  short?: true
  /** It has turned to this leg, and calls it once out of the turn. */
  owes?: OwedCall
  /** When and where it lands, known from its last turn. */
  lands?: Landing
  /** Flown by the pilot: second of each cue so far, and the one that still waits for their words. The leader waits for them too. */
  cues?: Partial<Record<Cue, number>>
  cue?: Cue
}

export interface WingCall {
  callsign: string
  text: string
  /** On the frequency of the flight: nobody else hears it, and it keeps nobody from talking. */
  flight?: true
  /** On the frequency of the AWACS. */
  magic?: true
  /** They have just changed their radios, with the leader: see `handover` in the data. */
  changed?: true
  /** What it is, for a wingman that the pilot flies. */
  cue?: Cue
  /** The number of this wingman, who says that they are there: see `stillCheckingIn`. */
  checksIn?: number
  /** What this wingman says instead, once out of its turn: see `lateTurn` in the data. */
  onceTurned?: { n: number; text: string }
  /** Then, the answer of the tower to this wingman, and its read-back. */
  then?: readonly { who: 'tower' | 'other'; text: string }[]
}

export const wingCallsign = (s: Scenario, n: number) => memberOf(s.callsign.short, n)

/** What a wingman says. After a go-around, it is alone in the usual circuit: it says what a pilot says there. */
const calls = ['break', 'lastTurn', 'goAround', 'downwind', 'base', 'final', 'clear'] as const
export function wingCall(s: Scenario, what: (typeof calls)[number], n: number): WingCall {
  const callsign = wingCallsign(s, n)
  const { lateTurn } = s.texts.wingmen!
  if (what !== 'downwind' && what !== 'base' && what !== 'final') {
    return {
      callsign, text: s.fill(s.texts.wingmen![what].value, { callsign, number: String(n) }),
      ...(what !== 'goAround' && { cue: what }),
      ...(what === 'lastTurn' && lateTurn && { onceTurned: { n, text: s.fill(lateTurn.value, { callsign }) } }),
      // The others, and the tower, only hear that the runway is free: the leader says it, for all.
      ...(what === 'clear' && { flight: true }),
    }
  }
  if (!s.exercise.controlled) {
    const line = s.texts.steps[what]!.radio!.find((x) => x.who === 'pilot')!
    return { callsign, text: s.fill(sentence(line, 'stop'), { callsign }) }
  }
  // It talks with the tower for itself, up to its own clearance: in the words of a pilot alone.
  const [call, ...then] = s.rawTexts.steps[what]!.radio!.map((x) =>
    ({ who: x.who === 'tower' ? 'tower' as const : 'other' as const, text: s.fill(x.who === 'pilot' ? sentence(x) : x.text, { callsign }) }))
  return { callsign, text: call!.text, then }
}
/** At the parking, on the frequency of the airfield: this wingman is there, on the right frequency. */
const checkInCall = (s: Scenario, n: number): WingCall =>
  ({ callsign: wingCallsign(s, n), text: s.fill(s.texts.wingmen!.checkIn.value, { callsign: wingCallsign(s, n) }), checksIn: n, cue: 'checkIn' })
/** On the frequency of the flight. The last one tells the leader that everybody is in place, then off the ground. Each one answers to the run-up. */
const flightCall = (s: Scenario, what: 'linedUp' | 'runUp' | 'airborne', n = s.wingmen + 1): WingCall =>
  ({ callsign: wingCallsign(s, n), text: s.fill(s.texts.wingmen![what].value, { number: String(n) }), flight: true, cue: what })
const everyFlightCall = (s: Scenario): WingCall[] => {
  const all = [2, 3, 4].slice(0, s.wingmen)
  return [...all.map((n) => checkInCall(s, n)), flightCall(s, 'linedUp'), ...(s.aircraft.runUp ? all.map((n) => flightCall(s, 'runUp', n)) : []), flightCall(s, 'airborne')]
}
// --- From the airfield to the AWACS, and back --------------------------------------------------------

/** When this wingman answers the leader, then when it calls on the new frequency: the first one waits for everybody to set their radios. */
function handoverTimes(s: Scenario, toldT: number, n: number): { answerT: number; thereT: number } {
  const { answerS, readS, waitS } = s.exercise.handover!.value
  const between = s.exercise.formationTakeoff!.value.answerS
  const answerT = (x: number) => toldT + answerS + (x > 2 ? readS + (x - 3) * between : 0)
  const last = s.wingmen + 1
  return { answerT: answerT(n), thereT: answerT(last) + (last > 2 ? 0 : readS) + waitS + (n - 2) * between }
}
const handoverCall = (s: Scenario, what: 'first' | 'others' | 'there', n: number, back = s.mission !== undefined): WingCall =>
  ({ callsign: wingCallsign(s, n), text: s.fill(s.texts.handover![what].value, { ...nextFrequency(s, back), callsign: what === 'there' ? wingCallsign(s, n) : s.callsign.short, number: String(n) }), ...(what !== 'there' ? { flight: true } : { changed: true, ...(!back && { magic: true }) }) })
/** What this wingman has to say on the way to the AWACS or back, whatever its place in the formation. */
function handsOver(s: Scenario, w: Wingman, toldT: number): { wingman: Wingman; says?: WingCall } {
  const { answerT, thereT } = handoverTimes(s, toldT, w.n)
  if (!w.handover && w.flight.t >= answerT) return { wingman: { ...w, handover: 'answered' }, says: handoverCall(s, w.n === 2 ? 'first' : 'others', w.n) }
  if (w.handover === 'answered' && w.flight.t >= thereT) return { wingman: { ...w, handover: 'there' }, says: handoverCall(s, 'there', w.n) }
  return { wingman: w }
}
/** Have the wingmen changed their radios? They do it once the last one has answered. */
export const haveChanged = (wing: readonly Wingman[]): boolean => wing.every((x) => x.handover)
/** Who has not been on the new frequency yet. `owed`: what waits for it to be free. */
const notThere = ({ wing, owed = [] }: CheckIn): number[] => wing.filter((x) => x.handover !== 'there' || owed.some((y) => y.changed && y.callsign?.endsWith(` ${x.n}`))).map((x) => x.n)

/** What the wingmen say on the way to the AWACS, or back for an arrival, for the sounds. */
export const everyHandoverCall = (s: Scenario): { who: 'other'; text: string }[] =>
  (s.exercise.handover && (isDeparting(s) || s.exercise.mission) ? [2, 3, 4].slice(0, s.wingmen) : []).flatMap((n) => [handoverCall(s, n === 2 ? 'first' : 'others', n, !isDeparting(s)), handoverCall(s, 'there', n, !isDeparting(s))]).map(({ text }) => ({ who: 'other' as const, text }))

/** All the rest, for the sounds. */
export const everyWingCall = (s: Scenario): { who: 'tower' | 'other'; text: string }[] => {
  const said = isDeparting(s) ? everyFlightCall(s) : [2, 3, 4].slice(0, s.wingmen).flatMap((n) => calls.map((x) => wingCall(s, x, n)))
  return said.flatMap(({ text, onceTurned, then = [] }) => [{ who: 'other' as const, text }, ...(onceTurned ? [{ who: 'other' as const, text: onceTurned.text }] : []), ...then])
}

// --- In formation ----------------------------------------------------------------------------------

/** Places behind the leader, and on the circuit side, in finger four. The echelon is on the side opposite to the break: `now`: where this wingman is when it goes there, and those before it. */
const FINGERS: Record<number, [number, number]> = { 2: [1, -1], 3: [1, 1], 4: [2, 2] }

/** Before it crosses behind the others, a wingman drops back to its row, give or take this part of a place. */
const ROW = 0.3

function placeOf(s: Scenario, n: number, leader: FlightState, now?: { flight: FlightState; before: FlightState[] }): Point {
  const m = s.exercise.flights!.value.offsetM
  const [, side] = FINGERS[n]!
  let [back, out] = FINGERS[n]!
  if (now) {
    const seen = (x: FlightState) => onAxis({ x: leader.x, y: leader.y, deg: leader.headingDeg }, x)
    const here = seen(now.flight)
    // A long turn may have left them behind their places too.
    const free = now.before.every((x) => seen(x).along - here.along > (1 - ROW) * m)
    back = n - 1
    out = side > 0 && here.right * s.circuitSign > 0 && (!free || -here.along < (back - ROW) * m) ? side : 1 - n
  }
  return fromAxis({ x: leader.x, y: leader.y, deg: leader.headingDeg }, -back * m, out * s.circuitSign * m)
}

/** A wingman aims that far ahead of its place, and corrects its speed by that much for each metre. */
const AIM_S = 8
const KT_PER_M = 0.25
const MOST_KT = 30
/** More than the leader, by that much at least: it also has to get back to its place. */
const FORMATION_BANK_DEG = 60
const MORE_BANK_DEG = 8
const LEVEL_FPM = 4000

/** Before the break. Never after a take-off: along the runway, on the way of the chart to the initial point, which leaves no time after it, and all around when the flight has to come back. Nobody then turns towards somebody else. */
const inEchelon = (s: Scenario, { flight, orders }: Leader) =>
  !isDeparting(s) && (isComingBack(orders) || orders.toInitial === 'entry' || reached(s, flight, orders, 'initial') || reached(s, flight, orders, 'breakPoint'))

/** Two aircraft that land together: from the downwind leg on, the wingman is on the side of its half of the runway. */
const landsTogether = (s: Scenario, { flight, orders }: Leader) => s.wingmen === 1 && !isDeparting(s) && (legNow(s, flight) === 'downwind' || orders.gearDown)

/** Its place beside the leader, up to the final. */
function placeInPair(s: Scenario, leader: FlightState): Point {
  const m = s.exercise.flights!.value.offsetM
  return fromAxis({ x: leader.x, y: leader.y, deg: leader.headingDeg }, -m, m * wingSide(s))
}

function keepPlace(s: Scenario, { n, flight }: Wingman, leader: Leader, wing: readonly Wingman[]): Orders {
  const echelon = inEchelon(s, leader)
  const place = !echelon && landsTogether(s, leader)
    ? placeInPair(s, leader.flight)
    : placeOf(s, n, leader.flight, echelon ? { flight, before: wing.filter((x) => x.n < n).map((x) => x.flight) } : undefined)
  const here = { x: flight.x, y: flight.y, deg: leader.flight.headingDeg }
  const { along } = onAxis(here, place)
  const aim = fromAxis({ ...place, deg: leader.flight.headingDeg }, AIM_S * Math.max(leader.flight.speedKt, 60) * KT_TO_MS, 0)
  // Both fly in the same air: the wind moves the place and the wingman alike.
  const heading = norm360((Math.atan2(aim.x - flight.x, aim.y - flight.y) * 180) / Math.PI)
  const p = s.world.performance
  const mostKt = Math.min(flapLimit(p, leader.orders.flapsDeg), leader.orders.gearDown ? (p.gearMaxKt ?? Infinity) : Infinity)
  const faster = Math.min(Math.max(along * KT_PER_M, -MOST_KT), MOST_KT)
  return {
    ...leader.orders,
    lateral: { mode: 'heading', deg: heading },
    bankDeg: Math.max(FORMATION_BANK_DEG, (leader.orders.bankDeg ?? 0) + MORE_BANK_DEG),
    power: 'speed',
    speedKt: Math.min(Math.max(leader.flight.speedKt + faster, 1.1 * stallSpeed(p, flight.flapsDeg)), mostKt),
    // Catching up, it may still be too fast for what the leader has already lowered.
    ...(flight.speedKt > mostKt && { flapsDeg: flight.flapsDeg, gearDown: flight.gearDown }),
    vertical: { mode: 'altitude', ft: leader.flight.altitudeFt, fpm: LEVEL_FPM },
  }
}

/** In a descent, the height of a target that keeps this rate: see `wantedVertical` in the flight model. */
const FT_PER_FPM = 1 / 12

/** The leader is on its way down, or has just landed: the wingman goes down with it, on its half of the runway, and touches at the same time. */
function landInPair(s: Scenario, w: Wingman, leader: Leader, wing: readonly Wingman[]): Orders {
  const { speedKt, flapsDeg, gearDown, speedBrake } = phaseOf(s, 'final')
  const { onGround, altitudeFt, verticalFpm } = leader.flight
  return {
    ...(onGround ? { ...leader.orders, speedKt, power: 'speed' } : keepPlace(s, w, leader, wing)),
    flapsDeg, gearDown, speedBrake, bankDeg: undefined, lateral: halfOfRunway(s, 'wingman'),
    vertical: onGround ? { mode: 'land' } : { mode: 'altitude', ft: altitudeFt + verticalFpm * FT_PER_FPM, fpm: LEVEL_FPM },
  }
}

/** At the parking, side by side: the leader is the first one on the way to the runway. */
const standOf = (s: Scenario, { x, y }: Point, n: number): Point => fromAxis({ x, y, deg: s.world.runway.deg }, (n - 1) * STAND_M, 0)

/** The first wingman answers the check-in a moment after the leader. */
const ANSWER_S = 1
/** Who has not answered yet, once the leader has asked the wingmen to say that they are there. `owed`: what waits for a free frequency. */
const notCheckedIn = ({ orders, wing, owed = [] }: CheckIn): number[] =>
  orders.checkIn ? wing.filter((x) => (x.phase === 'parked' || x.inAir) && (!x.checkedIn || x.cue === 'checkIn' || owed.some((y) => y.checksIn === x.n))).map((x) => x.n) : []
export const stillCheckingIn = (now: CheckIn): boolean => notCheckedIn(now).length > 0
interface CheckIn { orders: Orders; wing: readonly Wingman[]; owed?: readonly (Pick<WingCall, 'checksIn' | 'changed'> & { callsign?: string })[] }

/** The wingmen at the beginning, in their places. */
export function startWing(s: Scenario, flight: FlightState, orders: Orders): Wingman[] {
  return Array.from({ length: s.wingmen }, (_, i): Wingman => {
    const n = i + 2
    if (isDeparting(s)) return { n, phase: 'parked', flight: { ...flight, ...standOf(s, flight, n) }, orders }
    return { n, phase: 'formation', flight: { ...flight, ...placeOf(s, n, flight) }, orders, ...(s.mission && { inAir: true }) }
  })
}

// --- Alone -----------------------------------------------------------------------------------------

const CLIMB: OrderData[] = [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }]
/** The turn to the runway. After a break it is short, and goes down at once. Otherwise it is a base leg, like for anybody. */
const lastTurn = (w: Wingman): OrderData[] => [...(w.short ? [{ do: 'lastTurn' } as const] : [{ do: 'leg', leg: 'base' } as const]), { do: 'configure', phase: 'base' }]

/** From the last turn to the runway: nothing here depends on the others. */
function land(s: Scenario, w: Wingman): Wingman {
  const at = (event: Parameters<typeof reached>[3]) => reached(s, w.flight, w.orders, event)
  const now = (orders: OrderData[], phase = w.phase): Wingman => ({ ...w, phase, orders: giveOrders(s, w.flight, w.orders, orders) })
  if (w.phase === 'base' && at('finalTurn')) return now([...(w.short ? [] : [{ do: 'leg', leg: 'final' } as const]), { do: 'configure', phase: 'final' }], 'final')
  if (w.phase === 'final' && w.flight.onGround) return now([{ do: 'rollOn' }], 'runway')
  if (w.phase === 'final' && w.orders.vertical.mode !== 'land' && at('descentPoint')) return now([{ do: 'land' }])
  return w
}

/** Nobody takes longer. Beyond that, the way is wrong. */
const LONGEST_S = 600

/** When and where this aircraft lands: the flight itself says it, wind included. */
function landing(s: Scenario, w: Wingman): Landing {
  for (const until = w.flight.t + LONGEST_S; w.flight.t < until; w = land(s, { ...w, flight: fly(w.flight, w.orders, s.world) })) {
    if (w.flight.onGround) return { t: w.flight.t, along: inCircuit(s, w.flight).along }
  }
  throw new Error('This wingman never lands')
}

const turnNow = (s: Scenario, w: Wingman): Wingman => ({ ...w, phase: 'base', orders: giveOrders(s, w.flight, w.orders, lastTurn(w)) })

interface Leader {
  flight: FlightState
  orders: Orders
  /** The consequence of a mistake is shown: this way may never lead to the runway. */
  astray?: boolean
  /** What the other aircraft of the circuit do instead of their laps. */
  detours?: readonly Detour[]
}

/** The same for the leader. Nothing: it has not turned to the runway yet. */
function leaderLands(s: Scenario, { flight, orders, astray }: Leader): Landing | undefined {
  if (flight.onGround) return { t: -Infinity, along: 0 }
  if (astray) return undefined
  const turned = Math.abs(turnTo(s.world.runway.deg + 180, flight.headingDeg)) > 30
  if (!orders.gearDown || !turned) return undefined
  const line = giveOrders(s, flight, orders, [{ do: 'leg', leg: 'final' }])
  // Past the base leg, it has the orders of the final.
  const past = Math.abs(turnTo(s.world.runway.deg, flight.headingDeg)) < 95
  return landing(s, { n: 1, phase: past ? 'final' : 'base', flight, orders: line })
}

const gapM = (s: Scenario) => s.aircraft.landingGapFt!.value * FT_TO_M
const MARGIN_S = 1
/** An aircraft that has just landed is this far down the runway after so many seconds. */
function rollS(s: Scenario, m: number): number {
  const { runway, elevationFt } = s.world
  const { flapsDeg, speedKt } = phaseOf(s, 'final')
  const orders: Orders = { lateral: { mode: 'line', axis: runway }, power: 'brake', speedKt: 0, rotateKt: Infinity, flapsDeg, gearDown: true, vertical: { mode: 'land' } }
  let x: FlightState = { x: runway.x, y: runway.y, t: 0, altitudeFt: elevationFt, headingDeg: runway.deg, speedKt, verticalFpm: 0, flapsDeg, gearDown: true, speedBrake: 0, onGround: true }
  while (onAxis(runway, x).along < m) x = fly(x, orders, s.world)
  return x.t
}

/** Is it this wingman's turn to land? The one before it has turned, and lands long enough before. */
function mayTurn(s: Scenario, w: Wingman, leader: Leader, wing: readonly Wingman[]): boolean {
  const { along, out } = inCircuit(s, w.flight)
  if (-along < (w.short ? lastTurnM : baseTurnM)(s, out)) return false
  // Looking once per second is enough.
  if (Math.floor(w.flight.t) === Math.floor(w.flight.t - STEP_S)) return false
  const others = wing.filter((x) => x.n !== w.n)
  // Who goes around has lost its place.
  if (others.some((x) => x.n < w.n && !x.lands && x.phase !== 'goAround' && x.phase !== 'crosswind')) return false
  const first = leaderLands(s, leader)
  if (!first) return false
  const last = [first, ...others.flatMap((x) => x.lands ?? [])].reduce((a, b) => (b.t > a.t ? b : a))
  const { t, along: there } = landing(s, turnNow(s, w))
  return t >= last.t + rollS(s, gapM(s) + there - last.along) + MARGIN_S
}

/** About to touch the runway, would this wingman be too close to somebody who is still on it? */
function tooClose(s: Scenario, flight: FlightState, x: FlightState): boolean {
  if (!x.onGround || heightFt(flight, s.world) > GO_AROUND_FT) return false
  const { along, out } = inCircuit(s, x)
  const seconds = Math.max(TOUCHDOWN_M - inCircuit(s, flight).along, 0) / (flight.speedKt * KT_TO_MS)
  return Math.abs(out) < s.airfield.runway.value.widthM / 2 && along + x.speedKt * KT_TO_MS * seconds < TOUCHDOWN_M + gapM(s) * TOLERANCE
}
/** Low enough to be sure of it. */
const GO_AROUND_FT = 60
/** The wheels never touch exactly where they aim. */
const TOLERANCE = 0.9

/** On the runway, behind who is still on it: at least this far, once both have the same speed. */
const BEHIND_M = 200

/** Would this aircraft come too close to who rolls in front of it, with usual braking? */
function catchesUp(s: Scenario, flight: FlightState, ahead: FlightState[]): boolean {
  const { along } = onAxis(s.world.runway, flight)
  const gaps = ahead.filter((x) => x.onGround && Math.abs(inCircuit(s, x).out) < s.airfield.runway.value.widthM / 2).map((x) => {
    const faster = Math.max(flight.speedKt ** 2 - x.speedKt ** 2, 0)
    return onAxis(s.world.runway, x).along - along - (faster / (2 * BRAKE_KT_S)) * KT_TO_MS
  })
  return Math.min(...gaps) < BEHIND_M
}

/** The leader taxies to the parking: the others follow. */
const goesToParking = (s: Scenario, { orders: { lateral } }: Leader) => {
  const { parking } = places(s)
  const last = lateral.mode === 'path' ? lateral.points.at(-1)! : undefined
  return last !== undefined && Math.hypot(last.x - parking.x, last.y - parking.y) < 1
}

/** Each wingman says that it is there, one after the other. Nothing said: not yet. */
function answersCheckIn(s: Scenario, w: Wingman): { wingman: Wingman; says?: WingCall } {
  const checkT = w.checkT ?? w.flight.t + ANSWER_S + (w.n - 2) * s.exercise.formationTakeoff!.value.answerS
  return w.flight.t >= checkT ? { wingman: { ...w, checkedIn: true }, says: checkInCall(s, w.n) } : { wingman: { ...w, checkT } }
}

function decide(s: Scenario, w: Wingman, leader: Leader, wing: readonly Wingman[]): { wingman: Wingman; says?: WingCall } {
  const { n, flight, orders } = w
  const at = (event: Parameters<typeof reached>[3]) => reached(s, flight, orders, event)
  const next = (phase: WingPhase, given: OrderData[], more: Partial<Wingman> = {}) => ({ wingman: { ...w, phase, orders: giveOrders(s, flight, orders, given), ...more } })
  switch (w.phase) {
    case 'formation': {
      if (w.inAir && leader.orders.checkIn && !w.checkedIn) {
        const now = answersCheckIn(s, w)
        if (now.says) return { ...now, wingman: { ...now.wingman, orders: keepPlace(s, w, leader, wing) } }
        w = now.wingman
      }
      if (isBreaking(s, leader.orders)) {
        return next('straight', [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'arrival' }, { do: 'climbToInitial' }, { do: 'straightOn' }], { breakT: flight.t + (n - 1) * s.exercise.breakEveryS!.value })
      }
      // Without a break, two aircraft stay together down to the runway. The leader talks for both.
      if (flight.onGround) return next('runway', [{ do: 'rollOn' }], { pair: true })
      if (leader.orders.vertical.mode === 'land' || leader.flight.onGround) return { wingman: { ...w, orders: landInPair(s, w, leader, wing) } }
      return { wingman: { ...w, orders: keepPlace(s, w, leader, wing) } }
    }
    case 'straight':
      if (flight.t < w.breakT!) return { wingman: w }
      return { ...next('break', [{ do: 'break' }, { do: 'speed', phase: 'approach' }], { short: true, breakT: undefined }), says: wingCall(s, 'break', n) }
    case 'break': {
      if (!at('downwindJoined')) return { wingman: w }
      const down = next('downwind', [{ do: 'climb', abovePatternFt: 0 }])
      return isFree(s, down.wingman, leader.detours) ? down : { wingman: w }
    }
    case 'downwind': {
      if (!w.short && orders.speedKt > phaseOf(s, 'approach').speedKt && at('slowDown')) return next('downwind', [{ do: 'speed', phase: 'approach' }])
      if (!orders.gearDown && at('flapSpeed')) return next('downwind', [{ do: 'configure', phase: 'approach' }])
      if (!mayTurn(s, w, leader, wing)) return { wingman: w }
      const turned = turnNow(s, w)
      const lands = landing(s, turned)
      return w.short ? { wingman: { ...turned, lands }, says: wingCall(s, 'lastTurn', n) } : { wingman: { ...turned, lands, owes: 'base' } }
    }
    case 'base':
    case 'final': {
      const before = [leader.flight, ...wing.filter((x) => x.n !== n).map((x) => x.flight)]
      if (w.phase === 'final' && !flight.onGround && before.some((x) => tooClose(s, flight, x))) {
        return { ...next('goAround', CLIMB, { short: undefined, lands: undefined, owes: undefined }), says: wingCall(s, 'goAround', n) }
      }
      const wingman = land(s, w)
      return { wingman: { ...wingman, ...(!w.short && w.phase === 'base' && wingman.phase === 'final' && { owes: 'final' }) } }
    }
    case 'runway': {
      if (at('vacated')) {
        // Landed together, they are one for the others: the leader looks at the wingman, and nobody says « sorti ».
        return { ...next('clear', [], { orders: taxi(s, w, 'aside') }), ...(!w.pair && { says: wingCall(s, 'clear', n) }) }
      }
      if (orders.lateral.mode === 'path') return { wingman: w }
      if (at('nearLastExit')) return next('runway', [{ do: 'vacate', last: true }])
      // Too close, it brakes sooner than the end of the runway asks for. Who lands beside the leader does so at first.
      const ahead = [leader.flight, ...wing.filter((x) => x.n < n).map((x) => x.flight)]
      if (catchesUp(s, flight, ahead)) return next('runway', [{ do: 'slowToTaxi' }])
      return next('runway', [{ do: at('lastBraking') ? 'slowToTaxi' : 'rollOn' }])
    }
    case 'clear': {
      // Each one in its turn, once the one before it is far enough.
      const before = wing.find((x) => x.n === n - 1)
      const gone = before ? before.phase === 'taxi' : goesToParking(s, leader)
      const { x, y } = before?.flight ?? leader.flight
      return gone && Math.hypot(x - flight.x, y - flight.y) >= STAND_M ? next('taxi', [], { orders: taxi(s, w, 'parking') }) : { wingman: w }
    }
    case 'goAround':
      return at('crosswindTurn') ? next('crosswind', [{ do: 'leg', leg: 'crosswind' }]) : { wingman: w }
    case 'crosswind':
      if (at('downwindJoined')) return next('downwind', [], { owes: 'downwind' })
      return at('downwindTurn') ? next('crosswind', [{ do: 'leg', leg: 'downwind' }, { do: 'speed', phase: 'downwind' }]) : { wingman: w }
    case 'taxi':
      return { wingman: w }
    case 'parked': {
      if (leader.orders.checkIn && !w.checkedIn) {
        const now = answersCheckIn(s, w)
        if (now.says) return now
        w = now.wingman
      }
      // Each one follows the one before it, once it has left its place.
      const before = wing.find((x) => x.n === n - 1)
      const { flight: ahead, orders: does } = before ?? leader
      const leaves = does.lateral.mode === 'path' && Math.hypot(ahead.x - flight.x, ahead.y - flight.y) >= STAND_M + LEAVES_M
      return leaves && leader.orders.speedKt > 0 ? next('queue', [], { orders: rolls(orders, s.exercise.ground!.value.taxiKt, queuePath(s, flight, n)) }) : { wingman: w }
    }
    case 'queue': {
      const before = wing.find((x) => x.n === n - 1)
      const goes = before ? before.phase === 'lineUp' : linesUp(s, leader)
      const { x, y } = before?.flight ?? leader.flight
      return goes && Math.hypot(x - flight.x, y - flight.y) >= STAND_M ? next('lineUp', [], { orders: rolls(orders, LINE_UP_KT, lineUpPath(s, flight, n)) }) : { wingman: w }
    }
    case 'lineUp': {
      if (n === s.wingmen + 1 && !w.said && allLinedUp(s, leader, wing)) return { wingman: { ...w, said: true }, says: flightCall(s, 'linedUp') }
      if (leader.orders.runUp && leader.orders.power !== 'takeoff' && !w.answered) {
        const answerT = w.answerT ?? flight.t + (n - 1) * s.exercise.formationTakeoff!.value.answerS
        return flight.t < answerT ? { wingman: { ...w, answerT } } : { wingman: { ...w, answered: true }, says: flightCall(s, 'runUp', n) }
      }
      const rollT = w.rollT ?? (leader.orders.power === 'takeoff' && isLinedUp(s, w) ? flight.t + (s.together ? 0 : (n - 1) * s.exercise.formationTakeoff!.value.everyS) : undefined)
      // A little more than the others would wait for a tenth of a second.
      if (rollT === undefined || flight.t < rollT - STEP_S / 2) return { wingman: { ...w, rollT } }
      return next('takeoff', [{ do: 'takeoff' }], { orders: { ...giveOrders(s, flight, orders, [{ do: 'takeoff' }]), lateral: takeoffLine(s, n) } })
    }
    case 'takeoff':
      if (!at('airborne')) return { wingman: w }
      return { ...next('formation', [{ do: 'configure', phase: 'climb' }]), ...(n === s.wingmen + 1 && { says: flightCall(s, 'airborne') }) }
  }
}
/**
 * Is the place below free? The last ones of a flight may break above whoever turns to the downwind leg, or is already there.
 * They stay above until their whole descent, and a moment after it, is clear of where everybody else really is, or would be
 * in a 360 to give way.
 */
function isFree(s: Scenario, { flight, orders }: Wingman, known: readonly Detour[] = []): boolean {
  if (!othersAt(s, flight.t, known).length) return true
  const ways = mayDelay(s, flight.t, CLEAR_S, known)
  for (let i = 0; i <= CLEAR_S; i++) {
    for (const { flight: other } of ways.flatMap((detours) => othersAt(s, flight.t, detours))) {
      const near = Math.hypot(other.x - flight.x, other.y - flight.y) < CLEAR_M
      if (near && !other.onGround && Math.abs(other.altitudeFt - flight.altitudeFt) < CLEAR_FT) return false
    }
    for (let k = 0; k < 1 / STEP_S; k++) flight = fly(flight, orders, s.world)
  }
  return true
}
const CLEAR_S = 40
/** A little more than the distance that everybody keeps: 900 m, or 400 ft. */
const CLEAR_M = 1000
const CLEAR_FT = 420
/** The one before has moved by that much, on its way out of the parking. */
const LEAVES_M = 20
const rolls = (orders: Orders, speedKt: number, lateral: Orders['lateral']): Orders => ({ ...orders, power: 'speed', speedKt, lateral })
/** The leader has left the holding point for the runway. */
const linesUp = (s: Scenario, { flight, orders: { lateral } }: Leader): boolean =>
  lateral.mode === 'path' && lateral.standDeg === undefined && Math.abs(inCircuit(s, flight).out) < HOLDING_POINT_M
/** Stopped in its place on the runway. */
const isLinedUp = (s: Scenario, { n = 1, flight }: Leader & { n?: number }): boolean =>
  flight.onGround && flight.speedKt < 0.5 && linedUp(flight, takeoffLine(s, n).axis, { m: 3, deg: 3 })
const allLinedUp = (s: Scenario, leader: Leader, wing: readonly Wingman[]): boolean =>
  isLinedUp(s, leader) && wing.every((x) => x.phase === 'lineUp' && isLinedUp(s, x))
/** Who the leader still waits for, before this event of the take-off. Nothing: it does not depend on the wingmen, or they are all there. */
export function whyWait(s: Scenario, { flight, orders, wing, owed }: Leader & CheckIn, event: EventName): string | undefined {
  if (event === 'onNextZone' || (s.handover && event === 'inbound' && orders.handoverT !== undefined && notThere({ orders, wing, owed }).length)) return s.fill(s.texts.handover!.waits, { numbers: notThere({ orders, wing, owed }).join(', ') })
  if (!isDeparting(s) || (event !== 'checkedIn' && event !== 'linedUp' && event !== 'flightReady')) return undefined
  const { checkIn, linedUp: notLinedUp, runUp } = s.texts.wingmen!.waits
  if (event === 'checkedIn') {
    const silent = notCheckedIn({ orders, wing, owed })
    return silent.length ? s.fill(checkIn, { numbers: silent.join(', ') }) : undefined
  }
  if (!allLinedUp(s, { flight, orders }, wing)) return s.fill(notLinedUp, { last: String(s.wingmen + 1) })
  const missing = event === 'flightReady' && s.aircraft.runUp ? wing.filter((x) => !x.answered) : []
  return missing.length ? s.fill(runUp, { numbers: missing.map((x) => x.n).join(', ') }) : undefined
}
const taxi = (s: Scenario, { n, flight, orders }: Wingman, to: 'aside' | 'parking'): Orders => ({ ...orders, speedKt: s.exercise.ground!.value.taxiKt, lateral: taxiPath(s, flight, to, n) })

/** One step of the simulation for the whole flight. `leader`: where the pilot is after it. */
export function flyWing(s: Scenario, wing: readonly Wingman[], leader: Leader): { wing: readonly Wingman[]; says: WingCall[] } {
  if (!wing.length) return { wing, says: [] }
  const says: WingCall[] = []
  let all = wing.map((w): Wingman => ({ ...w, flight: fly(w.flight, w.orders, s.world) }))
  for (const w of all) {
    const done = decide(s, w, leader, all)
    all = all.map((x) => (x.n === w.n ? done.wingman : x))
    if (done.says) {
      const { cue, ...call } = done.says
      if (cue && w.n === s.seat) all = giveCue(all, w.n, cue, w.flight.t)
      else says.push(call)
    }
    if (leader.orders.handoverT !== undefined) {
      const now = handsOver(s, all.find((x) => x.n === w.n)!, leader.orders.handoverT)
      all = all.map((x) => (x.n === w.n ? now.wingman : x))
      if (now.says) says.push(now.says)
    } else if (s.handover && s.mission && leader.flight.t >= 0) {
      // Without a word from the leader, they find the frequency of the airfield by themselves: the flight goes on.
      all = all.map((x) => (x.n === w.n ? { ...x, handover: 'there' as const } : x))
    }
    const { owes, flight, orders } = done.wingman
    if (owes && reached(s, flight, orders, LEVEL[owes])) {
      says.push(wingCall(s, owes, w.n))
      all = all.map((x) => (x.n === w.n ? { ...x, owes: undefined } : x))
    }
  }
  return { wing: all, says }
}

/** It is time for this wingman, that the pilot flies, to say this. */
export const giveCue = (wing: readonly Wingman[], n: number, cue: Cue, t: number): Wingman[] =>
  wing.map((x) => (x.n === n ? { ...x, cue, cues: { ...x.cues, [cue]: t } } : x))
/** The answers that come one after the other: the time between two of them is only how long the app takes to talk. */
export type Turn = 'checkIn' | 'runUp'
/** Has everybody before the last wingman answered? Then a pilot who flies it may talk, without waiting for their cue. */
export function isLastsTurn(s: Scenario, { flight, orders, wing, owed = [] }: Leader & CheckIn, turn: Turn): boolean {
  const seat = wing.at(-1)!
  const before = wing.slice(0, -1)
  if (turn === 'checkIn') return Boolean(orders.checkIn) && seat.phase === 'parked' && before.every((x) => x.checkedIn) && !owed.some((x) => x.checksIn)
  return Boolean(orders.runUp) && orders.power !== 'takeoff' && allLinedUp(s, { flight, orders }, wing) && before.every((x) => x.answered)
}
/** They talk: their cue is now, and does not come again. */
export const takeTurn = (wing: readonly Wingman[], turn: Turn, t: number): Wingman[] => {
  const { n } = wing.at(-1)!
  return giveCue(wing, n, turn, t).map((x) => (x.n === n ? { ...x, ...(turn === 'checkIn' ? { checkedIn: true as const } : { answered: true as const }) } : x))
}
/** The pilot has said it, or will not: the flight goes on. */
export const endCue = (wing: readonly Wingman[]): Wingman[] => wing.map((x) => (x.cue ? { ...x, cue: undefined } : x))
/** Does the leader still wait for these words of the pilot? */
const owesCue = (wing: readonly Wingman[], ...cues: Cue[]) => wing.some((x) => x.cue && cues.includes(x.cue))

/** The leader does not go on the runway before the pilot has answered the briefing. */
const isBriefed = (s: Scenario, wing: readonly Wingman[]) => !s.seat || (wing.at(-1)!.cues?.briefing !== undefined && !owesCue(wing, 'briefing'))

/** Every wingman is at its place on the apron. */
export const wingDone = (wing: readonly Wingman[]): boolean =>
  wing.every(({ phase, flight, orders: { lateral } }) => {
    const stand = lateral.mode === 'path' && lateral.points.at(-1)!
    return phase === 'taxi' && stand && flight.speedKt < 0.5 && Math.hypot(flight.x - stand.x, flight.y - stand.y) < 5
  })

/** After its take-off, everybody is in its place beside the leader, give or take this much. */
const GATHERED = { m: 40, ft: 100 }
export const isGathered = (s: Scenario, leader: FlightState, wing: readonly Wingman[]): boolean =>
  wing.every(({ n, phase, flight }) => {
    const place = placeOf(s, n, leader)
    return phase === 'formation' && Math.hypot(flight.x - place.x, flight.y - place.y) < GATHERED.m && Math.abs(flight.altitudeFt - leader.altitudeFt) < GATHERED.ft
  })

/** Is the last step over, for an exercise that does not end out of the zone for a pilot alone? */
export const flightDone = (s: Scenario, { flight, orders, wing, led }: Leader & Followed & { wing: readonly Wingman[] }): boolean => {
  if (led) return led.world.phase !== 'flying'
  if (isDeparting(s)) return isGathered(s, flight, wing)
  return wingDone(wing) && (!s.exercise.endsAt || reached(s, flight, orders, s.exercise.endsAt))
}

/** The same for a flight that takes off: some events are only there once everybody is. */
function takesOff(s: Scenario, { flight, orders, wing, owed }: Leader & CheckIn, event: EventName): boolean | undefined {
  if (!isDeparting(s)) return undefined
  switch (event) {
    case 'checkedIn':
      return !stillCheckingIn({ orders, wing, owed })
    case 'nearHoldingPoint':
      return reached(s, flight, orders, event) && wing.every((x) => x.phase === 'queue' && toTheEndM(x) < HOLDING_POINT_M)
    case 'holdingPoint':
      return reached(s, flight, orders, event) && waits({ flight, orders }) && wing.every((x) => x.phase === 'queue' && toTheEndM(x) < STOPPED_M && waits(x)) && isBriefed(s, wing)
    case 'linedUp':
      return allLinedUp(s, { flight, orders }, wing) && !owesCue(wing, 'linedUp')
    case 'flightReady':
      return allLinedUp(s, { flight, orders }, wing) && (!s.aircraft.runUp || wing.every((x) => x.answered)) && !owesCue(wing, 'linedUp', 'runUp')
    case 'onNextZone':
      return orders.handoverT !== undefined && !notThere({ orders, wing, owed }).length
    case 'flightAirborne':
      return !flight.onGround && wing.every((x) => x.phase === 'formation') && !owesCue(wing, 'airborne')
    default:
      return undefined
  }
}
/** As the crow flies, to the last point of its path. */
const toTheEndM = ({ flight, orders: { lateral } }: Leader): number => {
  const last = lateral.mode === 'path' ? lateral.points.at(-1)! : undefined
  return last ? Math.hypot(flight.x - last.x, flight.y - last.y) : Infinity
}
const STOPPED_M = 5

type Now = Leader & { detours?: readonly Detour[] }
/** For one aircraft, the pilot's own. Some events are about another one, that lands first. */
export const reachedBy = (s: Scenario, { flight, orders, detours }: Now, event: EventName): boolean =>
  event === 'firstPassed' || event === 'firstClear' ? firstHas(s, event, flight.t, detours) : reached(s, flight, orders, event)
/** Has this happened for the pilot, or for the whole flight? */
export const happened = (s: Scenario, now: Now & CheckIn & Followed, event: EventName): boolean =>
  now.led ? seenByLast(s, now, now.led.world, event) : (takesOff(s, now, event) ?? comesBack(s, now, event) ?? landed(s, now, event))

/** Back from a mission. At the second zero the flight is where an arrival begins: it goes on, whatever the radio is on. */
function comesBack(s: Scenario, now: Leader & CheckIn, event: EventName): boolean | undefined {
  const { flight, orders } = now
  const tuned = s.mission !== undefined && orders.tuned === undefined
  const there = s.handover ? !notThere(now).length : orders.checkIn === true && !stillCheckingIn(now)
  switch (event) {
    case 'onFrequency':
      return tuned || flight.t >= 0
    case 'onField':
      return tuned && (!s.wingmen || there)
    case 'inbound':
      return s.mission && (flight.t < 0 || (s.handover ? !there : stillCheckingIn(now))) ? false : undefined
    default:
      return undefined
  }
}

/** For a pilot who flies the last wingman: the flight of their leader, see `follow.ts`. */
interface Followed { led?: { world: Leader & CheckIn & { phase: string } } }
/** The moment of each message of the last wingman, in its exercise. */
export const cueOf: Partial<Record<EventName, Cue>> = {
  myCheckIn: 'checkIn', myBriefing: 'briefing', myLineUp: 'linedUp', myRunUp: 'runUp', myAirborne: 'airborne', myBreak: 'break', myLastTurn: 'lastTurn', myClear: 'clear',
}
/** The phases of a flight, in their order. A 360 or a go-around never brings a wingman back before its break. */
const AFTER_BREAK: readonly WingPhase[] = ['break', 'downwind', 'base', 'final', 'goAround', 'crosswind', 'runway', 'clear', 'taxi']
/** The same events, as the last wingman sees them. They stay true: a step that comes late still finds its own. */
function seenByLast(s: Scenario, now: Now, { orders, wing, owed = [] }: Leader & CheckIn, event: EventName): boolean {
  const { phase, cues, orders: mine } = wing.at(-1)!
  const cue = cueOf[event]
  // Those who come before have to be heard first.
  if (cue) return cues?.[cue] !== undefined && !(cue === 'checkIn' && owed.some((x) => x.checksIn))
  switch (event) {
    case 'myTaxi':
      return phase !== 'parked'
    case 'myTurnToLineUp':
      return phase !== 'parked' && phase !== 'queue'
    case 'leaderRunUp':
      return Boolean(orders.runUp)
    case 'leaderRolls':
      return orders.power === 'takeoff' || !['parked', 'queue', 'lineUp'].includes(phase)
    case 'flightAirborne':
      return cues?.airborne !== undefined && !owesCue(wing, 'airborne')
    case 'leaderBreaks':
      return phase === 'straight' || AFTER_BREAK.includes(phase)
    case 'myDownwind':
      return AFTER_BREAK.includes(phase) && (phase !== 'break' && (phase !== 'downwind' || mine.gearDown))
    case 'myTaxiBack':
      return phase === 'taxi'
    default:
      return reachedBy(s, now, event)
  }
}
const ofLeader: Partial<Record<EventName, EventName>> = { flightClear: 'vacated', flightParked: 'parked' }
const landed = (s: Scenario, { flight, orders, wing, detours }: Now & { wing: readonly Wingman[] }, event: EventName): boolean =>
  reachedBy(s, { flight, orders, detours }, ofLeader[event] ?? event) &&
  (event !== 'flightClear' || (wing.every(isOut) && !owesCue(wing, 'clear'))) &&
  (event !== 'flightParked' || wingDone(wing)) &&
  (event !== 'readyToTaxi' || !wing.length || (waits({ flight, orders }) && wing.every((x) => isOut(x) && waits(x))))
/** Stopped, and turned aside from the one before it. */
const waits = ({ flight, orders: { lateral } }: Leader) =>
  flight.speedKt < 0.5 && (lateral.mode !== 'path' || lateral.standDeg === undefined || Math.abs(turnTo(flight.headingDeg, lateral.standDeg)) < 1)
const isOut = ({ phase }: Wingman) => phase === 'clear' || phase === 'taxi'
