import { clamp, cosDeg, FT_TO_M, KT_TO_MS, norm360, onAxis, sinDeg, turnTo, type Axis, type Point } from './geo'

/** What the flight model needs to know about an aircraft: plain numbers, taken from its data sheet. */
export interface Performance {
  rotateKt: number
  climbFpm: number
  /** Stall speeds, flaps up and flaps fully down. */
  stallCleanKt: number
  stallLandingKt: number
  /** Highest speed for each flap setting, smallest setting first. */
  flapLimits: { deg: number; maxKt: number }[]
  /** Absent when the landing gear is fixed. */
  gearMaxKt?: number
  bankDeg: number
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

/** What the aircraft is told to do. It keeps doing it until it is told something else. */
export interface Orders {
  lateral:
    | { mode: 'track'; deg: number; turn?: 'left' | 'right' }
    | { mode: 'line'; axis: Axis }
  /** `rollout` brings the aircraft down to walking pace; `takeoff` is full power until it flies. */
  power: 'speed' | 'takeoff' | 'rollout'
  speedKt: number
  vertical:
    | { mode: 'altitude'; ft: number; fpm: number }
    /** Aim for the runway, then flare and touch down. */
    | { mode: 'land' }
  flapsDeg: number
  gearDown: boolean
  /** Speed at which the pilot pulls on the stick during take-off. */
  rotateKt: number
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
  onGround: boolean
}

/** Integration step. Every run uses the same one, so a run always gives the same result. */
export const STEP_S = 0.1

const G = 9.81
const LIFTOFF_FT = 0.5
const TAXI_KT = 10
const GROUND_TURN_DEG_S = 15
const FLAPS_DEG_S = 3
/** The aircraft aims this far past the threshold. */
export const TOUCHDOWN_M = 300
const FLARE_FT = 20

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

function turnRate(state: FlightState, p: Performance): number {
  if (state.onGround) return GROUND_TURN_DEG_S
  const v = Math.max(state.speedKt * KT_TO_MS, 10)
  return ((G * Math.tan((p.bankDeg * Math.PI) / 180)) / v) * (180 / Math.PI)
}

/** Radius of a turn at this speed. */
export function turnRadius(speedKt: number, bankDeg: number): number {
  const v = speedKt * KT_TO_MS
  return (v * v) / (G * Math.tan((bankDeg * Math.PI) / 180))
}

function wantedTrack(state: FlightState, orders: Orders, radius: number): number {
  if (orders.lateral.mode === 'track') return orders.lateral.deg
  const { axis } = orders.lateral
  const { right } = onAxis(axis, state)
  // The closer to the line, the smaller the angle towards it. Perpendicular beyond 1.6 turn radii.
  return axis.deg - clamp((right / (1.6 * radius)) * 90, -90, 90)
}

function turn(state: FlightState, orders: Orders, world: World): number {
  const rate = turnRate(state, world.performance)
  const v = Math.max(state.speedKt * KT_TO_MS, 1)
  const radius = v / ((rate * Math.PI) / 180)
  const track = wantedTrack(state, orders, radius)
  const heading = state.onGround ? track : headingForTrack(track, state.speedKt, world.wind)
  let delta = turnTo(state.headingDeg, heading)
  // A forced side only matters for a real turn: near the target, take the short way.
  if (orders.lateral.mode === 'track' && Math.abs(delta) > 20) {
    if (orders.lateral.turn === 'left' && delta > 0) delta -= 360
    if (orders.lateral.turn === 'right' && delta < 0) delta += 360
  }
  const moving = state.speedKt > 0.5
  return moving ? norm360(state.headingDeg + clamp(delta, -rate * STEP_S, rate * STEP_S)) : state.headingDeg
}

function linedUp(state: FlightState, runway: Axis): boolean {
  return Math.abs(onAxis(runway, state).right) < 4 && Math.abs(turnTo(state.headingDeg, runway.deg)) < 4
}

function nextSpeed(state: FlightState, orders: Orders, world: World): number {
  const dv = (kt: number) => kt * STEP_S
  if (state.onGround) {
    if (orders.power === 'takeoff') {
      if (!linedUp(state, world.runway) && state.speedKt <= TAXI_KT) return approach(state.speedKt, TAXI_KT, dv(2))
      // Nose high too early: the drag eats most of the acceleration.
      const early = state.speedKt >= orders.rotateKt && state.speedKt < world.performance.rotateKt
      return state.speedKt + dv(early ? 0.4 : 3)
    }
    if (orders.power === 'rollout') return approach(state.speedKt, TAXI_KT, dv(3))
    return approach(state.speedKt, orders.speedKt, dv(2))
  }
  return approach(state.speedKt, orders.speedKt, dv(1.5))
}

function wantedVertical(state: FlightState, orders: Orders, world: World): number {
  const p = world.performance
  if (state.speedKt < stallSpeed(p, state.flapsDeg)) return -900
  if (orders.vertical.mode === 'altitude') {
    const missing = orders.vertical.ft - state.altitudeFt
    const limit = missing > 0 ? Math.min(orders.vertical.fpm, p.climbFpm) : orders.vertical.fpm
    return clamp(missing * 12, -limit, limit)
  }
  const height = state.altitudeFt - world.elevationFt
  if (height < FLARE_FT) return -120
  const toGo = TOUCHDOWN_M - onAxis(world.runway, state).along
  if (toGo <= 0) return -700
  const v = groundVelocity(state, world.wind)
  const seconds = toGo / Math.max(Math.hypot(v.x, v.y), 5)
  return clamp((-height / seconds) * 60, -900, 0)
}

export function step(state: FlightState, orders: Orders, world: World): FlightState {
  const p = world.performance
  const headingDeg = turn(state, orders, world)
  const speedKt = nextSpeed(state, orders, world)
  const flapsDeg = approach(state.flapsDeg, orders.flapsDeg, FLAPS_DEG_S * STEP_S)
  const next: FlightState = { ...state, t: state.t + STEP_S, headingDeg, speedKt, flapsDeg, gearDown: orders.gearDown }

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

/** Slope of a descent, in degrees. Used by tests and by the profile. */
export const slopeDeg = (heightInFt: number, distanceM: number) =>
  (Math.atan2(heightInFt * FT_TO_M, distanceM) * 180) / Math.PI
