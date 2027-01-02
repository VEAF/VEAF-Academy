import { clamp, cosDeg, fromAxis, KT_TO_MS, norm360, onAxis, sinDeg, turnTo, type Axis, type Point } from './geo'

/** What the flight model needs to know about an aircraft: plain numbers, taken from its data sheet. */
export interface Performance {
  rotateKt: number
  climbFpm: number
  /** Stall speeds, flaps up and flaps fully down. */
  stallCleanKt: number
  stallLandingKt: number
  /** Highest speed for each flap setting, smallest setting first. Empty without flaps. */
  flapLimits: { deg: number; maxKt: number }[]
  /** Absent when the landing gear is fixed. */
  gearMaxKt?: number
  /** In the usual turns. Faster than `WIDEST_M` allows, the aircraft banks more: see `usualBank`. */
  bankDeg: number
  /** Knots per second: how fast the speed changes in the air, and during the take-off. */
  airKtS: number
  takeoffKtS: number
}

export interface Wind {
  /** True direction the wind blows from. */
  fromDeg: number
  kt: number
}

export interface World {
  performance: Performance
  wind: Wind
  /** Runway in use: its threshold, and its true heading. */
  runway: Axis
  elevationFt: number
}

export interface Circle {
  centre: Point
  radius: number
}

export interface Orbit extends Circle {
  mode: 'orbit'
  turn: 'left' | 'right'
  /** The side of the turn towards this circle. Absent: the same. */
  join?: 'left' | 'right'
  /** Around this one before, up to this second. */
  first?: Circle & { untilT: number }
  /** Second of flight when the aircraft gets where it was going. The aircraft itself does nothing with it. */
  arriveT?: number
  /** Second of flight when it comes down to the circuit, to be there just in time. */
  descendT?: number
}

/** A whole turn around a place, then straight on along the track it had. */
export interface FullTurn extends Circle {
  mode: 'fullTurn'
  turn: 'left' | 'right'
  /** The track to take again. */
  deg: number
  /** Second of flight when it begins. It tells one turn from the next one. */
  sinceT: number
}

/** What the aircraft is told to do. It keeps doing it until it is told something else. */
export interface Orders {
  lateral:
    | { mode: 'track'; deg: number; turn?: 'left' | 'right' }
    /** The nose there, whatever the wind: beside another aircraft, in the same air. */
    | { mode: 'heading'; deg: number }
    /** `arcM`: from across it, in one turn of this radius. Absent: the closer, the smaller the angle. */
    | { mode: 'line'; axis: Axis; arcM?: number }
    /** Along these points. On the ground, at `speedKt` at most, then stop at the last one. */
    | { mode: 'path'; points: Point[]; /** The second when it brings the aircraft to the place it was made for. */ arriveT?: number; /** The rate of the descent on the way there. */ descentFpm?: number; /** In the air, the pilot looks this far ahead. Absent: the radius of a turn. */ aheadM?: number; /** To the final, by the way of the chart. The aircraft itself does nothing with it. */ toFinal?: true; /** On the ground, once stopped at the last point, the aircraft turns there to this heading. */ standDeg?: number }
    /** In the air: go there, then turn around that place. */
    | Orbit
    | FullTurn
  /** `rollout` brings the aircraft down to walking pace, `brake` does it faster; `takeoff` is full power until it flies. */
  power: 'speed' | 'takeoff' | 'rollout' | 'brake'
  speedKt: number
  /** `rollout` and `brake` stop slowing down there. Absent: walking pace. */
  rollKt?: number
  vertical:
    /** `later`: another altitude, from that second on. */
    | { mode: 'altitude'; ft: number; fpm: number; later?: { t: number; ft: number } }
    /** Aim for the runway, then flare and touch down. */
    | { mode: 'land' }
  flapsDeg: number
  gearDown: boolean
  /** The flaps and the gear come out only once the aircraft is slow enough for them. */
  whenSlow?: true
  /** From 0 to 1. Absent: closed. */
  speedBrake?: number
  /** Speed at which the pilot pulls on the stick during take-off. */
  rotateKt: number
  /** For a turn tighter than usual. Absent: the bank of the circuit. */
  bankDeg?: number
  /**
   * On its way to the initial point: `entry`, along the way of the chart from a reporting point; `back`, around again above
   * the circuit; `away`, from above the airfield. The aircraft itself does nothing with it.
   */
  toInitial?: 'entry' | 'back' | 'away'
  /** A leader has asked the wingmen to say that they are there. The aircraft itself does nothing with it. */
  checkIn?: true
  /** The frequency of the radio: the AWACS, the name of another airfield, or a number that is nobody's. Absent: the airfield of the exercise. The aircraft itself does nothing with it. */
  tuned?: string
  /** The preset of each of the two radios, for a pilot who has both. The aircraft itself does nothing with it. */
  presets?: { uhf: number; vhf: number }
  /** Second when the leader has told the wingmen to get ready for the next frequency. The aircraft itself does nothing with it. */
  handoverT?: number
  /** A leader has asked the wingmen to try their engines. The aircraft itself does nothing with it. */
  runUp?: true
}

export interface FlightState extends Point {
  /** Seconds since the start. */
  t: number
  altitudeFt: number
  headingDeg: number
  speedKt: number
  verticalFpm: number
  flapsDeg: number
  gearDown: boolean
  /** From 0 to 1. The speed does not depend on it: the pilot keeps it with the throttle. */
  speedBrake: number
  onGround: boolean
  /** During a `FullTurn`, and after it as long as the orders stay the same: where it began, and how far it has turned. */
  turning?: Point & { sinceT: number; headingDeg: number; turnedDeg: number }
}

/** The last degrees are flown while taking the track again. */
const TURN_OVER_DEG = 355
/** Is the aircraft in the middle of a whole turn? */
export const isTurning = ({ turning }: FlightState): boolean => turning !== undefined && turning.turnedDeg < TURN_OVER_DEG

/** Integration step. Every run uses the same one, so a run always gives the same result. */
export const STEP_S = 0.1

const G = 9.81
const LIFTOFF_FT = 0.5
const TAXI_KT = 10
const GROUND_TURN_DEG_S = 15
/** A taxiing pilot looks this far ahead, and brakes this gently, in m/s². */
const LOOK_AHEAD_M = 15
const TAXI_BRAKE = 0.5
const FLAPS_DEG_S = 3
/** How fast an aircraft slows down on the runway with its brakes, in knots per second. */
export const BRAKE_KT_S = 5
/** The aircraft aims this far past the threshold. */
export const TOUCHDOWN_M = 300
const FLARE_FT = 20
/** Feet a minute, for each metre a second over the ground: a slope of 4°. */
const STEEPEST_FPM_PER_M_S = 14

function approach(value: number, target: number, maxChange: number): number {
  return value + clamp(target - value, -maxChange, maxChange)
}

export function stallSpeed(p: Performance, flapsDeg: number): number {
  const full = p.flapLimits.at(-1)?.deg ?? 0
  const ratio = full > 0 ? clamp(flapsDeg / full, 0, 1) : 0
  return p.stallCleanKt + (p.stallLandingKt - p.stallCleanKt) * ratio
}

/** Highest speed allowed with this flap setting; infinite when they are up. */
export function flapLimit(p: Performance, flapsDeg: number): number {
  if (flapsDeg <= 0.5) return Infinity
  const limit = p.flapLimits.find((l) => flapsDeg <= l.deg + 0.5) ?? p.flapLimits.at(-1)
  return limit?.maxKt ?? Infinity
}

export type Warning = 'stall' | 'flaps' | 'gear'

export function warnings(state: FlightState, p: Performance): Warning[] {
  const found: Warning[] = []
  if (!state.onGround && state.speedKt < stallSpeed(p, state.flapsDeg)) found.push('stall')
  if (state.speedKt > flapLimit(p, state.flapsDeg) + 0.5) found.push('flaps')
  if (p.gearMaxKt !== undefined && state.gearDown && state.speedKt > p.gearMaxKt + 0.5) found.push('gear')
  return found
}

/** Heading that makes good `trackDeg` over the ground with this wind. */
export function headingForTrack(trackDeg: number, speedKt: number, wind: Wind): number {
  if (speedKt <= wind.kt) return trackDeg
  const cross = wind.kt * sinDeg(wind.fromDeg - trackDeg)
  return norm360(trackDeg + (Math.asin(cross / speedKt) * 180) / Math.PI)
}

export function groundVelocity(state: FlightState, wind: Wind): Point {
  const v = state.speedKt * KT_TO_MS
  const w = state.onGround ? 0 : wind.kt * KT_TO_MS
  return {
    x: v * sinDeg(state.headingDeg) - w * sinDeg(wind.fromDeg),
    y: v * cosDeg(state.headingDeg) - w * cosDeg(wind.fromDeg),
  }
}

/** Where the aircraft goes over the ground. */
export function trackOf(state: FlightState, wind: Wind): number {
  const v = groundVelocity(state, wind)
  return norm360((Math.atan2(v.x, v.y) * 180) / Math.PI)
}

function turnRate(state: FlightState, bankDeg: number): number {
  if (state.onGround) return GROUND_TURN_DEG_S
  const v = Math.max(state.speedKt * KT_TO_MS, 10)
  return ((G * Math.tan((bankDeg * Math.PI) / 180)) / v) * (180 / Math.PI)
}

/** Radius of a turn at this speed. */
export function turnRadius(speedKt: number, bankDeg: number): number {
  const v = speedKt * KT_TO_MS
  return (v * v) / (G * Math.tan((bankDeg * Math.PI) / 180))
}

/** Bank of a turn of this radius at this speed. */
export const bankFor = (speedKt: number, radiusM: number): number => (Math.atan((speedKt * KT_TO_MS) ** 2 / (G * radiusM)) * 180) / Math.PI

/** Nobody turns wider than that, in metres: the ways around an airfield are made for it. It is an aircraft at 250 kt, with a bank of 30°. */
const WIDEST_M = 2925
/** The bank of a usual turn. What counts is the radius: a faster aircraft banks more, and flies the same way. */
export const usualBank = (speedKt: number, { bankDeg }: Pick<Performance, 'bankDeg'>): number => Math.max(bankDeg, bankFor(speedKt, WIDEST_M))
export const usualRadius = (speedKt: number, p: Pick<Performance, 'bankDeg'>): number => turnRadius(speedKt, usualBank(speedKt, p))

/** Where to steer, and how fast at most on the ground, to follow a path. The pilot looks `ahead` metres further. */
function alongPath(state: Point, points: Point[], ahead = LOOK_AHEAD_M): { deg: number; maxKt: number } {
  const legs = points.slice(1).flatMap((end, i) => {
    const from = points[i]!
    const length = Math.hypot(end.x - from.x, end.y - from.y)
    if (length < 0.1) return []
    const axis: Axis = { ...from, deg: norm360((Math.atan2(end.x - from.x, end.y - from.y) * 180) / Math.PI) }
    const along = clamp(onAxis(axis, state).along, 0, length)
    const near = fromAxis(axis, along, 0)
    return [{ axis, length, along, away: Math.hypot(near.x - state.x, near.y - state.y) }]
  })
  if (!legs.length) return { deg: 0, maxKt: 0 }
  // The nearest leg. At a corner, the one that begins there.
  let index = 0
  legs.forEach((leg, i) => {
    if (leg.away <= legs[index]!.away + 0.01) index = i
  })
  const leg = legs[index]!
  const next = legs[index + 1]
  const toGo = leg.length - leg.along
  const beyond = ahead - toGo
  const aim = next && beyond > 0 ? fromAxis(next.axis, beyond, 0) : fromAxis(leg.axis, leg.along + ahead, 0)
  const cornerKt = next ? TAXI_KT : 0
  const maxKt = !next && toGo < 1 ? 0 : Math.max(Math.sqrt(cornerKt ** 2 + (2 * TAXI_BRAKE * toGo) / KT_TO_MS ** 2), 1)
  return { deg: norm360((Math.atan2(aim.x - state.x, aim.y - state.y) * 180) / Math.PI), maxKt }
}

/** Outside the circle: straight to where it can be joined without another turn. On it: along it. */
function aroundPlace(state: FlightState, { turn, first, ...last }: Omit<Orbit, 'mode'>): number {
  const { centre, radius } = first && state.t < first.untilT ? first : last
  const dx = centre.x - state.x
  const dy = centre.y - state.y
  const towards = (Math.atan2(dx, dy) * 180) / Math.PI
  const away = Math.hypot(dx, dy)
  const aside = away > radius ? (Math.asin(radius / away) * 180) / Math.PI : 90 + Math.min((1 - away / radius) * 90, 45)
  return norm360(towards + aside * (turn === 'right' ? -1 : 1))
}

/** An arc is planned a little wider than the aircraft can turn: it never has to come back to the line. */
const ARC_ROOM = 1.05
/** The end of an arc is flown as if the line were that much further, in radii: without it, the heading would have to stop turning at once. */
const ARC_END = 0.004
const angleAt = (radii: number): number => (Math.acos(clamp(1 - radii, -1, 1)) * 180) / Math.PI
/** The radius of an arc to a line, and so how far before it the turn begins: at this bank, with the wind behind. */
export const arcM = (speedKt: number, bankDeg: number, wind: Wind): number => ARC_ROOM * turnRadius(speedKt, bankDeg) * (1 + wind.kt / Math.max(speedKt, 1))
/** What is left to turn, that far from the line. A whole quarter turn at the beginning. */
function arcAngle(m: number, plannedM: number): number {
  const end = angleAt(ARC_END)
  return ((angleAt(Math.min(Math.abs(m) / plannedM, 1 - ARC_END) + ARC_END) - end) * 90) / (90 - end) * Math.sign(m)
}

function wantedTrack(state: FlightState, orders: Orders, radius: number): number {
  if (orders.lateral.mode === 'track' || orders.lateral.mode === 'heading') return orders.lateral.deg
  if (orders.lateral.mode === 'path') return alongPath(state, orders.lateral.points, state.onGround ? LOOK_AHEAD_M : (orders.lateral.aheadM ?? radius)).deg
  if (orders.lateral.mode === 'orbit') return aroundPlace(state, orders.lateral)
  if (orders.lateral.mode === 'fullTurn') {
    const over = state.turning?.sinceT === orders.lateral.sinceT && !isTurning(state)
    return over ? orders.lateral.deg : aroundPlace(state, orders.lateral)
  }
  const { axis } = orders.lateral
  const { right } = onAxis(axis, state)
  if (orders.lateral.arcM) return axis.deg - arcAngle(right, orders.lateral.arcM)
  // The closer to the line, the smaller the angle towards it. Perpendicular beyond 1.6 turn radii.
  return axis.deg - clamp((right / (1.6 * radius)) * 90, -90, 90)
}

function turn(state: FlightState, orders: Orders, world: World): number {
  const rate = turnRate(state, orders.bankDeg ?? usualBank(state.speedKt, world.performance))
  const v = Math.max(state.speedKt * KT_TO_MS, 1)
  const radius = v / ((rate * Math.PI) / 180)
  const track = wantedTrack(state, orders, radius)
  const heading = state.onGround || orders.lateral.mode === 'heading' ? track : headingForTrack(track, state.speedKt, world.wind)
  let delta = turnTo(state.headingDeg, heading)
  // A forced side only matters for a real turn: near the target, take the short way.
  if (orders.lateral.mode === 'track' && Math.abs(delta) > 20) {
    if (orders.lateral.turn === 'left' && delta > 0) delta -= 360
    if (orders.lateral.turn === 'right' && delta < 0) delta += 360
  }
  // More than a small correction: on the side of the turn itself, however long it takes, or on the side chosen to get there.
  const { lateral } = orders
  if ((lateral.mode === 'orbit' || lateral.mode === 'fullTurn') && Math.abs(delta) > 30) {
    const joins = lateral.mode === 'orbit' && !(lateral.first && state.t < lateral.first.untilT) ? lateral.join : undefined
    const towards = joins ?? lateral.turn
    if (towards === 'left' && delta > 0) delta -= 360
    if (towards === 'right' && delta < 0) delta += 360
  }
  const moving = state.speedKt > 0.5
  if (!moving && state.onGround && orders.lateral.mode === 'path' && orders.lateral.standDeg !== undefined && alongPath(state, orders.lateral.points).maxKt <= 0.5) {
    return norm360(state.headingDeg + clamp(turnTo(state.headingDeg, orders.lateral.standDeg), -rate * STEP_S, rate * STEP_S))
  }
  return moving ? norm360(state.headingDeg + clamp(delta, -rate * STEP_S, rate * STEP_S)) : state.headingDeg
}

export function linedUp(state: FlightState, runway: Axis, tolerance = { m: 8, deg: 15 }): boolean {
  return Math.abs(onAxis(runway, state).right) < tolerance.m && Math.abs(turnTo(state.headingDeg, runway.deg)) < tolerance.deg
}

function nextSpeed(state: FlightState, orders: Orders, world: World): number {
  const dv = (kt: number) => kt * STEP_S
  if (state.onGround) {
    if (orders.lateral.mode === 'path') {
      return approach(state.speedKt, Math.min(orders.speedKt, alongPath(state, orders.lateral.points).maxKt), dv(2))
    }
    if (orders.power === 'takeoff') {
      const line = orders.lateral.mode === 'line' ? orders.lateral.axis : world.runway
      if (!linedUp(state, line) && state.speedKt <= TAXI_KT) return approach(state.speedKt, TAXI_KT, dv(2))
      // Nose high too early: the drag eats most of the acceleration.
      const early = state.speedKt >= orders.rotateKt && state.speedKt < world.performance.rotateKt
      return state.speedKt + dv(early ? 0.4 : world.performance.takeoffKtS)
    }
    if (orders.power === 'rollout') return approach(state.speedKt, orders.rollKt ?? TAXI_KT, dv(3))
    if (orders.power === 'brake') return approach(state.speedKt, orders.rollKt ?? TAXI_KT, dv(BRAKE_KT_S))
    return approach(state.speedKt, orders.speedKt, dv(2))
  }
  return approach(state.speedKt, orders.speedKt, dv(world.performance.airKtS))
}

function wantedVertical(state: FlightState, orders: Orders, world: World): number {
  const p = world.performance
  if (state.speedKt < stallSpeed(p, state.flapsDeg)) return -900
  if (orders.vertical.mode === 'altitude') {
    const { ft, fpm, later } = orders.vertical
    const missing = (later && state.t >= later.t ? later.ft : ft) - state.altitudeFt
    const limit = missing > 0 ? Math.min(fpm, p.climbFpm) : fpm
    return clamp(missing * 12, -limit, limit)
  }
  const height = state.altitudeFt - world.elevationFt
  if (height < FLARE_FT) return -120
  const toGo = TOUCHDOWN_M - onAxis(world.runway, state).along
  if (toGo <= 0) return -700
  const v = groundVelocity(state, world.wind)
  const speed = Math.max(Math.hypot(v.x, v.y), 5)
  // A fast aircraft goes down faster for the same slope: at 155 kt, 900 ft/min would not bring it to the runway in time.
  const steepest = Math.max(900, speed * STEEPEST_FPM_PER_M_S)
  return clamp((-height / (toGo / speed)) * 60, -steepest, 0)
}

export function step(state: FlightState, orders: Orders, world: World): FlightState {
  const p = world.performance
  const headingDeg = turn(state, orders, world)
  const speedKt = nextSpeed(state, orders, world)
  const wantedDeg = orders.whenSlow && state.speedKt > flapLimit(p, orders.flapsDeg) ? Math.min(state.flapsDeg, orders.flapsDeg) : orders.flapsDeg
  const flapsDeg = approach(state.flapsDeg, wantedDeg, FLAPS_DEG_S * STEP_S)
  const gearDown = orders.gearDown && (state.gearDown || !orders.whenSlow || state.speedKt <= (p.gearMaxKt ?? Infinity))
  const next: FlightState = { ...state, t: state.t + STEP_S, headingDeg, speedKt, flapsDeg, gearDown, speedBrake: orders.speedBrake ?? 0 }
  if (orders.lateral.mode === 'fullTurn') {
    const { sinceT } = orders.lateral
    const { x, y } = state
    const { turnedDeg, ...began } = state.turning?.sinceT === sinceT ? state.turning : { x, y, sinceT, headingDeg: state.headingDeg, turnedDeg: 0 }
    next.turning = { ...began, turnedDeg: turnedDeg + Math.abs(turnTo(state.headingDeg, headingDeg)) }
  } else delete next.turning

  if (state.onGround) {
    next.verticalFpm = 0
    next.altitudeFt = world.elevationFt
    if (orders.power === 'takeoff' && speedKt >= Math.max(p.rotateKt, orders.rotateKt)) {
      next.onGround = false
      next.altitudeFt = world.elevationFt + LIFTOFF_FT
    }
  } else {
    next.verticalFpm = approach(state.verticalFpm, wantedVertical(state, orders, world), 250 * STEP_S)
    next.altitudeFt = state.altitudeFt + (next.verticalFpm / 60) * STEP_S
    if (next.altitudeFt <= world.elevationFt) {
      next.altitudeFt = world.elevationFt
      next.verticalFpm = 0
      next.onGround = true
    }
  }

  const v = groundVelocity(next, world.wind)
  next.x = state.x + v.x * STEP_S
  next.y = state.y + v.y * STEP_S
  return next
}

export const heightFt = (state: FlightState, world: World) => state.altitudeFt - world.elevationFt
