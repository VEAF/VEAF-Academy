/**
 * The wingmen of the pilot, who leads the flight. They fly with the same model as everybody: each one gets orders,
 * none follows a path. In formation, they steer towards their place beside the leader. Then each one flies its own
 * circuit, and turns to the runway once it would land long enough after the aircraft before it.
 * Their state is in the session, so the time bar and « Réessayer » bring them back too.
 */
import type { OrderData } from '../data/schema'
import { flapLimit, heightFt, step as fly, STEP_S, stallSpeed, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, KT_TO_MS, NM_TO_M, norm360, onAxis, turnTo, type Point } from '../sim/geo'
import { reached, slopeHeightFt } from './events'
import { fanTurn, giveOrders, taxiPath } from './orders'
import { inCircuit, type Scenario } from './scenario'
import { legNow } from './turn'

export type WingPhase =
  | 'formation'
  /** The leader has broken: straight on along the runway, up to the top of the second pair. */
  | 'straight'
  | 'break'
  /** Alone on the downwind leg, up to its turn. */
  | 'downwind'
  | 'base'
  | 'final'
  | 'runway'
  | 'taxi'
  | 'goAround'
  | 'crosswind'

export interface Wingman {
  /** Number in the flight: the leader is the first one. */
  n: number
  phase: WingPhase
  flight: FlightState
  orders: Orders
  /** Second of its own top, while it goes straight on. */
  topT?: number
  /** Came from a fan break: its circuit is short. */
  fan?: true
  /** Second when it lands, known from its last turn. */
  landsT?: number
  /** It has called the final. */
  called?: true
}

export interface WingCall {
  callsign: string
  text: string
}

const dataOf = (s: Scenario) => s.exercise.wingmen!.value
const fanOf = (s: Scenario) => s.aircraft.fanBreak!.value

export const wingCallsign = (s: Scenario, n: number) => `${s.callsign.short.split(' ')[0]} ${n}`

/** What a wingman says. */
export function wingCall(s: Scenario, what: 'secondTop' | 'final' | 'goAround' | 'clear', n: number): WingCall {
  const callsign = wingCallsign(s, n)
  return { callsign, text: s.fill(s.texts.wingmen![what].value, { callsign }) }
}
/** All of it, for the sounds. */
export const everyWingCall = (s: Scenario): string[] =>
  s.wingmen ? [2, 3, 4].slice(0, s.wingmen).flatMap((n) => (['secondTop', 'final', 'goAround', 'clear'] as const).map((x) => wingCall(s, x, n).text)) : []

// --- In formation ----------------------------------------------------------------------------------

/** Places behind the leader, and on the circuit side, in finger four. The echelon is on the side opposite to the break: `now`, where the wingman is when it goes there. */
const FINGERS: Record<number, [number, number]> = { 2: [1, -1], 3: [1, 1], 4: [2, 2] }

/** Before it crosses behind the others, a wingman drops back to its row, give or take this part of a place. */
const ROW = 0.3

function placeOf(s: Scenario, n: number, leader: FlightState, now?: FlightState): Point {
  const m = s.exercise.flights!.value.offsetM
  const [, side] = FINGERS[n]!
  let [back, out] = FINGERS[n]!
  if (now) {
    const here = onAxis({ x: leader.x, y: leader.y, deg: leader.headingDeg }, now)
    back = n - 1
    out = side > 0 && here.right * s.circuitSign > 0 && -here.along < (back - ROW) * m ? side : 1 - n
  }
  return fromAxis({ x: leader.x, y: leader.y, deg: leader.headingDeg }, -back * m, out * s.circuitSign * m)
}

/** A wingman aims that far ahead of its place, and corrects its speed by that much for each metre. */
const AIM_S = 8
const KT_PER_M = 0.25
const MOST_KT = 30
/** More than the leader: it also has to get back to its place. */
const FORMATION_BANK_DEG = 60
const LEVEL_FPM = 4000

/** Before any turn that separates the flight: along the runway, and on the downwind leg. Nobody then turns towards somebody else. */
const inEchelon = (s: Scenario, { flight, orders }: Leader) =>
  legNow(s, flight) === 'downwind' || orders.gearDown || reached(s, flight, orders, 'initial') || reached(s, flight, orders, 'breakPoint')

function keepPlace(s: Scenario, { n, flight }: Wingman, leader: Leader): Orders {
  const place = placeOf(s, n, leader.flight, inEchelon(s, leader) ? flight : undefined)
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
    bankDeg: FORMATION_BANK_DEG,
    power: 'speed',
    speedKt: Math.min(Math.max(leader.flight.speedKt + faster, 1.1 * stallSpeed(p, flight.flapsDeg)), mostKt),
    // Catching up, it may still be too fast for what the leader has already lowered.
    ...(flight.speedKt > mostKt && { flapsDeg: flight.flapsDeg, gearDown: flight.gearDown }),
    vertical: { mode: 'altitude', ft: leader.flight.altitudeFt, fpm: LEVEL_FPM },
  }
}

/** The wingmen at the beginning, in their places. */
export function startWing(s: Scenario, flight: FlightState, orders: Orders): Wingman[] {
  return Array.from({ length: s.wingmen }, (_, i): Wingman => {
    const n = i + 2
    return { n, phase: 'formation', flight: { ...flight, ...placeOf(s, n, flight) }, orders }
  })
}

// --- Alone -----------------------------------------------------------------------------------------

/** Behind the threshold, where this wingman may turn to the runway, if the one before it is far enough. */
const turnsBehindM = (s: Scenario, { fan, flight }: Wingman) => (fan ? fanOf(s).finalNm * NM_TO_M : Math.max(inCircuit(s, flight).out, s.spacingM))
/** The turn to the runway. After a fan break, it goes down to the usual slope of a final, and never lower than the leader. */
function lastTurn(s: Scenario, w: Wingman): OrderData[] {
  const { finalHeightFt } = fanOf(s)
  const slopeFt = slopeHeightFt(inCircuit(s, w.flight).along)
  const low = w.fan && slopeFt < heightFt(w.flight, s.world)
  return [{ do: 'lastTurn', tight: w.fan }, { do: 'configure', phase: 'base' }, ...(low ? [{ do: 'descend', fpm: s.aircraft.fanLastTurn!.value.descentFpm, toHeightFt: Math.max(finalHeightFt, slopeFt) } as const] : [])]
}

const CLIMB: OrderData[] = [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }]
/** Between two parked aircraft. */
const STAND_M = 45

/** From the last turn to the runway: nothing here depends on the others. */
function land(s: Scenario, w: Wingman): Wingman {
  const at = (event: Parameters<typeof reached>[3]) => reached(s, w.flight, w.orders, event)
  const now = (orders: OrderData[], phase = w.phase): Wingman => ({ ...w, phase, orders: giveOrders(s, w.flight, w.orders, orders) })
  if (w.phase === 'base' && at('finalTurn')) return now([{ do: 'configure', phase: 'final' }], 'final')
  if (w.phase === 'final' && w.flight.onGround) return now([{ do: 'brake' }], 'runway')
  if (w.phase === 'final' && w.orders.vertical.mode !== 'land' && at('descentPoint')) return now([{ do: 'land' }])
  return w
}

/** Nobody takes longer. Beyond that, the way is wrong. */
const LONGEST_S = 600

/** The second when this aircraft lands: the flight itself says it, wind included. */
function landingT(s: Scenario, w: Wingman): number {
  for (const until = w.flight.t + LONGEST_S; w.flight.t < until; w = land(s, { ...w, flight: fly(w.flight, w.orders, s.world) })) {
    if (w.flight.onGround) return w.flight.t
  }
  throw new Error('This wingman never lands')
}

const turnNow = (s: Scenario, w: Wingman): Wingman => ({ ...w, phase: 'base', orders: giveOrders(s, w.flight, w.orders, lastTurn(s, w)) })

interface Leader {
  flight: FlightState
  orders: Orders
}

/** When the leader lands. Nothing: it has not turned to the runway yet. */
function leaderLandsT(s: Scenario, { flight, orders }: Leader): number | undefined {
  if (flight.onGround) return -Infinity
  const turned = Math.abs(turnTo(s.world.runway.deg + 180, flight.headingDeg)) > 30
  if (!orders.gearDown || !turned) return undefined
  const line = giveOrders(s, flight, orders, [{ do: 'lastTurn', tight: orders.bankDeg !== undefined || undefined }])
  // Past the base leg, it has the orders of the final.
  const past = Math.abs(turnTo(s.world.runway.deg, flight.headingDeg)) < 95
  return landingT(s, { n: 1, phase: past ? 'final' : 'base', flight, orders: line })
}

/** Is it this wingman's turn to land? The one before it has turned, and lands long enough before. */
function mayTurn(s: Scenario, w: Wingman, leader: Leader, wing: readonly Wingman[]): boolean {
  if (-inCircuit(s, w.flight).along < turnsBehindM(s, w)) return false
  // Looking once per second is enough.
  if (Math.floor(w.flight.t) === Math.floor(w.flight.t - STEP_S)) return false
  const others = wing.filter((x) => x.n !== w.n)
  // Who goes around has lost its place.
  if (others.some((x) => x.n < w.n && x.landsT === undefined && x.phase !== 'goAround' && x.phase !== 'crosswind')) return false
  const leaderT = leaderLandsT(s, leader)
  if (leaderT === undefined) return false
  const last = Math.max(leaderT, ...others.map((x) => x.landsT ?? -Infinity))
  return landingT(s, turnNow(s, w)) >= last + dataOf(s).gapS
}

/** Is somebody still on the part of the runway where the next one lands? */
const inTheWay = (s: Scenario, x: FlightState) => {
  const { along, out } = inCircuit(s, x)
  return x.onGround && Math.abs(out) < s.airfield.runway.value.widthM / 2 && along < s.runwayLengthM / 2
}

const isFanning = (s: Scenario, { orders }: Leader) => s.aircraft.fanBreak !== undefined && orders.bankDeg === fanOf(s).leadBankDeg

function decide(s: Scenario, w: Wingman, leader: Leader, wing: readonly Wingman[]): { wingman: Wingman; says?: WingCall } {
  const { n, flight, orders } = w
  const at = (event: Parameters<typeof reached>[3]) => reached(s, flight, orders, event)
  const next = (phase: WingPhase, given: OrderData[], more: Partial<Wingman> = {}) => ({ wingman: { ...w, phase, orders: giveOrders(s, flight, orders, given), ...more } })
  const breaks = (): Wingman => ({
    ...w, phase: 'break', fan: true, topT: undefined,
    orders: giveOrders(s, flight, fanTurn(s, orders, n % 2 ? fanOf(s).leadBankDeg : fanOf(s).wingBankDeg), [{ do: 'speed', phase: 'approach' }]),
  })
  switch (w.phase) {
    case 'formation': {
      if (isFanning(s, leader)) {
        if (n === 2) return { wingman: breaks() }
        return next('straight', [{ do: 'leg', leg: 'upwind' }, { do: 'configure', phase: 'arrival' }, { do: 'straightOn' }], { topT: flight.t + dataOf(s).pairDelayS })
      }
      // The leader leaves the downwind leg, ready to land: each one goes on, up to its own turn.
      if (leader.orders.gearDown && reached(s, leader.flight, leader.orders, 'baseStarted')) return next('downwind', DOWNWIND)
      return { wingman: { ...w, orders: keepPlace(s, w, leader) } }
    }
    case 'straight':
      return flight.t < w.topT! ? { wingman: w } : { wingman: breaks(), ...(n === 3 && { says: wingCall(s, 'secondTop', n) }) }
    case 'break':
      return at('downwindJoined') ? next('downwind', [{ do: 'climb', abovePatternFt: 0 }]) : { wingman: w }
    case 'downwind': {
      if (!orders.gearDown && at('flapSpeed')) return next('downwind', [{ do: 'configure', phase: 'approach' }])
      if (!mayTurn(s, w, leader, wing)) return { wingman: w }
      const turned = turnNow(s, w)
      return { wingman: { ...turned, landsT: landingT(s, turned) } }
    }
    case 'base':
    case 'final': {
      const before = [leader.flight, ...wing.filter((x) => x.n !== n).map((x) => x.flight)]
      if (w.phase === 'final' && at('shortFinal') && before.some((x) => inTheWay(s, x))) {
        return { ...next('goAround', CLIMB, { fan: undefined, landsT: undefined, called: undefined }), says: wingCall(s, 'goAround', n) }
      }
      const wingman = land(s, w)
      return !w.called && at('finalRollOut') ? { wingman: { ...wingman, called: true }, says: wingCall(s, 'final', n) } : { wingman }
    }
    case 'runway': {
      if (at('vacated')) {
        const path = taxiPath(s, flight, 'parking', (n - 1) * STAND_M)
        return { ...next('taxi', [], { orders: { ...orders, lateral: { mode: 'path', points: path } } }), says: wingCall(s, 'clear', n) }
      }
      return at('landed') && orders.power === 'brake' ? next('runway', [{ do: 'vacate' }]) : { wingman: w }
    }
    case 'goAround':
      return at('crosswindTurn') ? next('crosswind', [{ do: 'leg', leg: 'crosswind' }]) : { wingman: w }
    case 'crosswind':
      return at('downwindTurn') ? next('downwind', [{ do: 'leg', leg: 'downwind' }, { do: 'speed', phase: 'approach' }]) : { wingman: w }
    case 'taxi':
      return { wingman: w }
  }
}
/** Straight on, wherever the formation has left it. */
const DOWNWIND: OrderData[] = [{ do: 'leg', leg: 'downwind' }, { do: 'configure', phase: 'approach' }, { do: 'climb', abovePatternFt: 0 }, { do: 'straightOn' }]

/** One step of the simulation for the whole flight. `leader`: where the pilot is after it. */
export function flyWing(s: Scenario, wing: readonly Wingman[], leader: Leader): { wing: readonly Wingman[]; says: WingCall[] } {
  if (!wing.length) return { wing, says: [] }
  const says: WingCall[] = []
  let all = wing.map((w): Wingman => ({ ...w, flight: fly(w.flight, w.orders, s.world) }))
  for (const w of all) {
    const done = decide(s, w, leader, all)
    all = all.map((x) => (x.n === w.n ? done.wingman : x))
    if (done.says) says.push(done.says)
  }
  return { wing: all, says }
}

/** Every wingman is on the apron. */
export const wingDone = (wing: readonly Wingman[]): boolean => wing.every((x) => x.phase === 'taxi' && x.flight.speedKt < 0.5)
