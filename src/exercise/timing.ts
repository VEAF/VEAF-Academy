/**
 * How long the parts of the circuit last for this aircraft, in seconds. Another aircraft may be there at the end of one of
 * them: who waits has to know it at its beginning. Measured in a flight without wind, once for each flight, then corrected by
 * what the wind and the pilot's words changed in the flights of the A-10C.
 */
import type { EventName, OrderData } from '../data/schema'
import { step as fly, type FlightState, type Orders } from '../sim/flight'
import { fromAxis, norm360 } from '../sim/geo'
import { reached } from './events'
import { giveOrders, startOrders } from './orders'
import { inCircuit, initialFt, phaseOf, startState, type Scenario } from './scenario'

export interface Timing {
  /** From the turn to the base leg to the last turn. */
  baseS: number
  /** From the break to the downwind leg, then from the last turn to the runway line, and from there to the touchdown. */
  breakS: number
  lastTurnS: number
  shortFinalS: number
  /** A fast aircraft is still slowing down on its downwind leg after a break: how much sooner it is at its last turn. */
  soonerS: number
}

/** Seconds to add to the flight without wind. The last turn: it counts up to the runway line itself, and the final from there. */
const MORE_S = { break: 3.3, lastTurn: -6, shortFinal: 11 }
/** Nobody takes longer. */
const LONGEST_S = 300
const known = new WeakMap<Scenario, Timing>()

export function timingOf(s: Scenario): Timing {
  const found = known.get(s)
  if (found) return found
  const keep = (timing: Timing): Timing => {
    known.set(s, timing)
    return timing
  }
  const calm: Scenario = { ...s, start: 'parking', wingmen: 0, theirs: undefined, world: { ...s.world, wind: { ...s.world.wind, kt: 0 } } }
  const { runway } = s.world
  const parked = startState(calm)
  /** Flies until this event. */
  function until({ flight, orders }: { flight: FlightState; orders: Orders }, given: OrderData[], event: EventName, soonest = -Infinity) {
    orders = giveOrders(calm, flight, orders, given)
    for (const { t } = flight; flight.t < t + LONGEST_S; flight = fly(flight, orders, calm.world)) {
      if (inCircuit(calm, flight).along >= soonest && reached(calm, flight, orders, event)) return { flight, orders, s: flight.t - t }
    }
    throw new Error(`${s.aircraft.id} never gets to ${event}`)
  }
  const inFlight = (along: number, out: number, deg: number, phase: 'approach' | 'arrival', altitudeFt: number) => {
    const { speedKt, flapsDeg, gearDown } = phaseOf(calm, phase)
    return { flight: { ...parked, ...fromAxis(runway, along, out * s.circuitSign), headingDeg: norm360(runway.deg + deg), speedKt, flapsDeg, gearDown, altitudeFt, onGround: false }, orders: giveOrders(calm, parked, startOrders(calm), [{ do: 'configure', phase }]) }
  }
  const downwind = until(inFlight(0, s.spacingM, 180, 'approach', s.patternAltitudeFt), [{ do: 'leg', leg: 'downwind' }, { do: 'climb', abovePatternFt: 0 }], 'baseTurn')
  const base = until(downwind, [{ do: 'leg', leg: 'base' }, { do: 'configure', phase: 'base' }], 'finalTurn')
  const { breakTurn } = s.aircraft
  if (!breakTurn) return keep({ baseS: Math.round(base.s), breakS: 0, lastTurnS: 0, shortFinalS: 0, soonerS: 0 })
  const turned = until(inFlight(0, 0, 0, 'arrival', initialFt(s)), [{ do: 'break' }, { do: 'speed', phase: 'approach' }], 'downwindJoined')
  const settled = until(inFlight(0, breakTurn.value.spacingM, 180, 'approach', s.patternAltitudeFt), [{ do: 'break' }, { do: 'climb', abovePatternFt: 0 }], 'lastTurn')
  const last = until(settled, [{ do: 'lastTurn' }, { do: 'configure', phase: 'base' }], 'finalRollOut')
  const down = until(last, [{ do: 'configure', phase: 'final' }, { do: 'land' }], 'touchdown')
  const { speedKt } = phaseOf(calm, 'approach')
  const soonerS = Math.floor((turned.flight.speedKt - speedKt) ** 2 / (2 * s.aircraft.airKtS.value * speedKt))
  return keep({ baseS: Math.round(base.s), soonerS, breakS: Math.round(turned.s + MORE_S.break), lastTurnS: Math.round(last.s + MORE_S.lastTurn), shortFinalS: Math.round(down.s + MORE_S.shortFinal) })
}
