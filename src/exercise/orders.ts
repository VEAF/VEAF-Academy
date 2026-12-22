import type { OrderData } from '../data/schema'
import { stallSpeed, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, norm360 } from '../sim/geo'
import { phaseOf, type Scenario } from './scenario'

export function startOrders(s: Scenario): Orders {
  const start = phaseOf(s, 'takeoff')
  return {
    lateral: { mode: 'line', axis: s.world.runway },
    power: 'speed',
    speedKt: 0,
    vertical: { mode: 'altitude', ft: s.world.elevationFt, fpm: 500 },
    flapsDeg: start.flapsDeg,
    gearDown: true,
    rotateKt: s.world.performance.rotateKt,
  }
}

function legOrder(s: Scenario, leg: Extract<OrderData, { do: 'leg' }>['leg']): Orders['lateral'] {
  const { runway } = s.world
  const turn = s.circuitSign === 1 ? 'right' : 'left'
  const quarter = 90 * s.circuitSign
  switch (leg) {
    case 'upwind':
    case 'final':
      return { mode: 'line', axis: runway }
    case 'crosswind':
      return { mode: 'track', deg: norm360(runway.deg + quarter), turn }
    case 'downwind': {
      const start = fromAxis(runway, 0, s.airfield.downwindSpacingM.value * s.circuitSign)
      return { mode: 'line', axis: { ...start, deg: norm360(runway.deg + 180) } }
    }
    case 'base':
      return { mode: 'track', deg: norm360(runway.deg - quarter), turn }
  }
}

/** Applies one order from the data files on top of the orders already given. */
export function giveOrder(s: Scenario, state: FlightState, before: Orders, order: OrderData): Orders {
  const p = s.world.performance
  switch (order.do) {
    case 'hold':
      return { ...before, power: 'speed', speedKt: 0 }
    case 'lineUp':
      return { ...before, power: 'speed', speedKt: 6, lateral: legOrder(s, 'upwind') }
    case 'takeoff':
      return {
        ...before,
        power: 'takeoff',
        lateral: legOrder(s, 'upwind'),
        rotateKt: p.rotateKt * (order.rotateFactor ?? 1),
        speedKt: phaseOf(s, 'climb').speedKt,
        vertical: { mode: 'altitude', ft: s.patternAltitudeFt, fpm: p.climbFpm },
      }
    case 'leg':
      return { ...before, lateral: legOrder(s, order.leg) }
    case 'turn': {
      const sign = order.towards === 'circuit' ? s.circuitSign : -s.circuitSign
      const deg = norm360(state.headingDeg + sign * order.byDeg)
      return { ...before, lateral: { mode: 'track', deg, turn: sign === 1 ? 'right' : 'left' } }
    }
    case 'configure':
      return { ...before, ...phaseOf(s, order.phase) }
    case 'flaps':
      return { ...before, flapsDeg: phaseOf(s, order.phase).flapsDeg }
    case 'speed':
      return { ...before, speedKt: phaseOf(s, order.phase).speedKt }
    case 'speedFactorOfStall':
      return { ...before, speedKt: stallSpeed(p, state.flapsDeg) * order.factor }
    case 'climb':
      return {
        ...before,
        vertical: { mode: 'altitude', ft: s.patternAltitudeFt + order.abovePatternFt, fpm: p.climbFpm },
      }
    case 'level':
      return { ...before, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: 500 } }
    case 'descend':
      return { ...before, vertical: { mode: 'altitude', ft: s.world.elevationFt, fpm: order.fpm } }
    case 'land':
      return { ...before, power: 'rollout', vertical: { mode: 'land' } }
    case 'vacate':
      return {
        ...before,
        power: 'rollout',
        lateral: { mode: 'track', deg: norm360(s.world.runway.deg + 90 * s.apronSign) },
      }
  }
}

export const giveOrders = (s: Scenario, state: FlightState, before: Orders, orders: OrderData[]): Orders =>
  orders.reduce((all, order) => giveOrder(s, state, all, order), before)
