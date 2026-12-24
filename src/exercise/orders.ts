import type { OrderData } from '../data/schema'
import { stallSpeed, trackOf, turnRadius, type FlightState, type FullTurn, type Orders } from '../sim/flight'
import { fromAxis, norm360, onAxis, type Point } from '../sim/geo'
import { aboveCircuitFt, waitingTurn, wayTo, wideTurn } from './arrival'
import { phaseOf, places, startState, type Scenario } from './scenario'

export function startOrders(s: Scenario): Orders {
  const parked: Orders = {
    lateral: { mode: 'line', axis: s.world.runway },
    power: 'speed',
    speedKt: 0,
    vertical: { mode: 'altitude', ft: s.world.elevationFt, fpm: 500 },
    flapsDeg: phaseOf(s, 'takeoff').flapsDeg,
    gearDown: true,
    rotateKt: s.world.performance.rotateKt,
  }
  if (s.start === 'parking') return parked
  const { altitudeFt: ft, headingDeg: deg } = startState(s)
  return { ...parked, ...phaseOf(s, 'arrival'), lateral: { mode: 'track', deg }, vertical: { mode: 'altitude', ft, fpm: 500 } }
}

const downwindLine = (s: Scenario, spacingM: number): Orders['lateral'] => ({
  mode: 'line', axis: { ...fromAxis(s.world.runway, 0, spacingM * s.circuitSign), deg: norm360(s.world.runway.deg + 180) },
})

/** A flight lands on the hot side of the runway, away from the exits, and leaves by the cold side: this far from the centre line. */
const HOT_SIDE_M = 12
const landingLine = (s: Scenario): Orders['lateral'] => ({
  mode: 'line', axis: s.wingmen ? { ...fromAxis(s.world.runway, 0, -HOT_SIDE_M * s.apronSign), deg: s.world.runway.deg } : s.world.runway,
})

/** The half turn of a fan break: nobody aims for a line, the bank decides. */
export const fanTurn = (s: Scenario, before: Orders, bankDeg: number): Orders => ({
  ...before, bankDeg, lateral: { mode: 'track', deg: norm360(s.world.runway.deg + 180), turn: s.circuitSign === 1 ? 'right' : 'left' },
})

function legOrder(s: Scenario, leg: Extract<OrderData, { do: 'leg' }>['leg']): Orders['lateral'] {
  const { runway } = s.world
  const turn = s.circuitSign === 1 ? 'right' : 'left'
  const quarter = 90 * s.circuitSign
  switch (leg) {
    case 'upwind':
      return { mode: 'line', axis: runway }
    case 'final':
      return landingLine(s)
    case 'crosswind':
      return { mode: 'track', deg: norm360(runway.deg + quarter), turn }
    case 'downwind':
      return downwindLine(s, s.spacingM)
    case 'base':
      return { mode: 'track', deg: norm360(runway.deg - quarter), turn }
  }
}

/** The way there along the taxiway, from the apron or from an exit of the runway. `standM`: from the usual parking place. */
export function taxiPath(s: Scenario, state: FlightState, to: Extract<OrderData, { do: 'taxi' }>['to'], standM = 0): Point[] {
  const place = places(s)
  const { along } = onAxis(s.world.runway, state)
  const start = [{ x: state.x, y: state.y }, place.at(along, s.exercise.ground?.value.taxiwayM ?? 0)]
  if (to === 'parking') {
    const beside = (p: Point) => fromAxis({ ...p, deg: s.world.runway.deg }, standM, 0)
    return [...start, beside(place.parkingTurn), beside(place.parking)]
  }
  return to === 'holdingPoint' ? [...start, place.holdingTurn, place.holdingPoint] : [...start, place.otherTurn, place.otherEnd]
}

/** The aircraft needs this much room to turn into an exit. */
const EXIT_M = 40
/** The aircraft stops there, clear of the runway: past the holding point. */
const CLEAR_M = 90
/** Speed gained on the ground between the two parts of a touch-and-go. */
const TOUCH_KT = 12

/**
 * Around a 360 in the circuit: hardly wider than the tightest turn. A longer one would bring the aircraft too close
 * to who comes behind, and each one would make the other wait at every lap.
 */
export const TURN_ROOM = 1.05

function fullTurn(s: Scenario, state: FlightState, before: Orders, towards: 'circuit' | 'outside'): FullTurn {
  const side = towards === 'circuit' ? s.circuitSign : -s.circuitSign
  // At the speed the aircraft will have: it may still be slowing down.
  const radius = TURN_ROOM * turnRadius(before.speedKt, s.world.performance.bankDeg)
  const deg = trackOf(state, s.world.wind)
  return { mode: 'fullTurn', centre: fromAxis({ x: state.x, y: state.y, deg }, 0, radius * side), radius, turn: side === 1 ? 'right' : 'left', deg, sinceT: state.t }
}

/** Applies one order from the data files on top of the orders already given. `intent`: what the pilot has announced. */
export function giveOrder(s: Scenario, state: FlightState, before: Orders, order: OrderData, intent?: string): Orders {
  const p = s.world.performance
  switch (order.do) {
    case 'hold':
      return { ...before, power: 'speed', speedKt: 0 }
    case 'taxi':
      return { ...before, power: 'speed', speedKt: s.exercise.ground?.value.taxiKt ?? 0, lateral: { mode: 'path', points: taxiPath(s, state, order.to) } }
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
      return { ...before, bankDeg: undefined, lateral: legOrder(s, order.leg) }
    case 'goTo':
      return { ...before, lateral: { mode: 'path', points: wayTo(s, state, order.place, intent) } }
    case 'orbit':
      return { ...before, lateral: (order.place === 'entry' ? wideTurn : waitingTurn)(s, state, before) }
    case 'fullTurn':
      return { ...before, lateral: fullTurn(s, state, before, order.towards) }
    case 'straightOn':
      return { ...before, lateral: { mode: 'track', deg: trackOf(state, s.world.wind) } }
    case 'break': {
      const { breakTurn } = s.aircraft
      if (!breakTurn) throw new Error(`No break for ${s.aircraft.id}`)
      return { ...before, bankDeg: breakTurn.value.bankDeg, lateral: downwindLine(s, breakTurn.value.spacingM) }
    }
    case 'fanBreak':
      if (!s.aircraft.fanBreak) throw new Error(`No fan break for ${s.aircraft.id}`)
      return fanTurn(s, before, s.aircraft.fanBreak.value.leadBankDeg)
    case 'lastTurn':
      return { ...before, bankDeg: order.tight && s.aircraft.fanBreak?.value.lastTurnBankDeg, lateral: landingLine(s) }
    case 'turn': {
      const sign = order.towards === 'circuit' ? s.circuitSign : -s.circuitSign
      const deg = norm360(state.headingDeg + sign * order.byDeg)
      return { ...before, lateral: { mode: 'track', deg, turn: sign === 1 ? 'right' : 'left' } }
    }
    case 'configure':
      return { ...before, ...phaseOf(s, order.phase) }
    case 'flaps':
      return { ...before, flapsDeg: phaseOf(s, order.phase).flapsDeg }
    case 'gear':
      return { ...before, gearDown: phaseOf(s, order.phase).gearDown }
    case 'speed':
      return { ...before, speedKt: phaseOf(s, order.phase).speedKt }
    case 'speedFactorOfStall':
      return { ...before, speedKt: stallSpeed(p, state.flapsDeg) * order.factor }
    case 'climb':
      return {
        ...before,
        vertical: { mode: 'altitude', ft: aboveCircuitFt(s, order.abovePatternFt), fpm: p.climbFpm },
      }
    case 'climbToTransit':
      if (s.transitMaxFt === undefined) throw new Error(`${s.airfield.id} has no highest altitude for departures`)
      return { ...before, vertical: { mode: 'altitude', ft: s.transitMaxFt, fpm: p.climbFpm } }
    case 'level':
      return { ...before, vertical: { mode: 'altitude', ft: state.altitudeFt, fpm: 500 } }
    case 'descend':
      return { ...before, vertical: { mode: 'altitude', ft: s.world.elevationFt + (order.toHeightFt ?? 0), fpm: order.fpm } }
    case 'land':
      return { ...before, power: 'rollout', vertical: { mode: 'land' } }
    case 'brake':
      return { ...before, power: 'brake' }
    case 'touchAndGo': {
      const takeoff = giveOrder(s, state, before, { do: 'takeoff' })
      return { ...takeoff, flapsDeg: phaseOf(s, 'takeoff').flapsDeg, rotateKt: Math.max(p.rotateKt, state.speedKt + TOUCH_KT) }
    }
    case 'vacate': {
      if (s.exercise.ground) {
        const { at, exits, otherEnd } = places(s)
        const { along } = onAxis(s.world.runway, state)
        const exit = exits.find((x) => x >= along + EXIT_M) ?? onAxis(s.world.runway, otherEnd).along
        const points = [{ x: state.x, y: state.y }, at(exit, 0), at(exit, CLEAR_M)]
        return { ...before, power: 'speed', speedKt: s.exercise.ground.value.taxiKt, lateral: { mode: 'path', points } }
      }
      return {
        ...before,
        power: 'rollout',
        lateral: { mode: 'track', deg: norm360(s.world.runway.deg + 90 * s.apronSign) },
      }
    }
  }
}

export const giveOrders = (s: Scenario, state: FlightState, before: Orders, orders: OrderData[], intent?: string): Orders =>
  orders.reduce((all, order) => giveOrder(s, state, all, order, intent), before)
