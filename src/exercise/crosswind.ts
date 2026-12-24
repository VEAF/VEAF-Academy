import { heightFt, step as fly, type FlightState, type Orders } from '../sim/flight'
import { giveOrders, startOrders } from './orders'
import { inCircuit, startState, type Scenario } from './scenario'

/** The turn begins less than that below the height of the circuit (FAA AFH, chapter 8). */
export const TURNS_BELOW_FT = 300
const AIRBORNE_FT = 50
/** Nobody climbs for longer. */
const LONGEST_S = 300

const places = new WeakMap<Scenario, number>()

/**
 * Where the circuit turns to the crosswind leg, along the runway: where a take-off from its beginning gets high enough,
 * without wind. A touch-and-go gets there higher: it still turns at the same place, so everybody flies the same circuit.
 */
export function crosswindM(s: Scenario): number {
  const known = places.get(s)
  if (known !== undefined) return known
  const parked: Scenario = { ...s, start: 'parking', wingmen: 0 }
  const { runway } = s.world
  const calm = { ...s.world, wind: { ...s.world.wind, kt: 0 } }
  let flight: FlightState = { ...startState(parked), x: runway.x, y: runway.y, headingDeg: runway.deg }
  let orders: Orders = giveOrders(parked, flight, startOrders(parked), [{ do: 'takeoff' }])
  let climbs = false
  while (flight.altitudeFt < s.patternAltitudeFt - TURNS_BELOW_FT) {
    if (flight.t > LONGEST_S) throw new Error('This aircraft never gets to the height of the circuit')
    if (!climbs && heightFt(flight, calm) >= AIRBORNE_FT) {
      climbs = true
      orders = giveOrders(parked, flight, orders, [{ do: 'configure', phase: 'climb' }, { do: 'climb', abovePatternFt: 0 }])
    }
    flight = fly(flight, orders, calm)
  }
  const { along } = inCircuit(s, flight)
  places.set(s, along)
  return along
}
