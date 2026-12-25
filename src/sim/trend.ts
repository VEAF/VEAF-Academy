/** Where the values of the instruments are going, and what the pilot aims for. Pure functions of the flight. */
import { headingForTrack, step, STEP_S, type FlightState, type Orders, type World } from './flight'
import { turnTo } from './geo'

export type Trend = -1 | 0 | 1
export interface Trends {
  speed: Trend
  altitude: Trend
  heading: Trend
}

/** Flown in advance to see the change. The past would not do: the time bar jumps, and a lesson stands still. */
const AHEAD_S = 3
/** Less than that by then, the needle does not call for a look: 300 ft/min, half a knot and one degree per second. An aircraft takes a few seconds to begin a descent. */
const LEAST = { altitudeFt: 15, speedKt: 1.5, headingDeg: 3 }
const trend = (change: number, least: number): Trend => (Math.abs(change) < least ? 0 : change > 0 ? 1 : -1)

export function trendsOf(state: FlightState, orders: Orders, world: World): Trends {
  let next = state
  for (let i = 0; i < AHEAD_S / STEP_S; i++) next = step(next, orders, world)
  return {
    speed: trend(next.speedKt - state.speedKt, LEAST.speedKt),
    altitude: trend(next.altitudeFt - state.altitudeFt, LEAST.altitudeFt),
    heading: trend(turnTo(state.headingDeg, next.headingDeg), LEAST.headingDeg),
  }
}

export interface Targets {
  speedKt?: number
  altitudeFt?: number
  /** True, as in the flight. */
  headingDeg?: number
}

/** The values that the orders give. Absent: they give none, as in a wide turn or on the slope to the runway. */
export function targetsOf(state: FlightState, orders: Orders, world: World): Targets {
  const { lateral, vertical } = orders
  if (state.onGround) return orders.power === 'takeoff' ? { speedKt: orders.rotateKt } : {}
  const track = lateral.mode === 'track' ? lateral.deg : lateral.mode === 'line' ? lateral.axis.deg : undefined
  return {
    speedKt: orders.speedKt,
    ...(vertical.mode === 'altitude' && { altitudeFt: vertical.ft }),
    ...(lateral.mode === 'heading' && { headingDeg: lateral.deg }),
    ...(track !== undefined && { headingDeg: headingForTrack(track, orders.speedKt, world.wind) }),
  }
}
