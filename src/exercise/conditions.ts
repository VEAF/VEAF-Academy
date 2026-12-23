import type { Weather, Wind } from '../data/schema'
import { cosDeg, norm360 } from '../sim/geo'

/** The weather of one flight. The wind is magnetic, like on the radio. */
export interface Conditions {
  wind: Wind
  temperatureC: number
  dewPointC: number
  qnhHpa: number
}

/**
 * Draws the weather of a flight. `random` gives numbers from 0 to 1, 1 excluded: the engine makes none of
 * its own, so the same numbers always give the same flight.
 */
export function drawConditions(weather: Weather, runwayDegs: number[], random: () => number): Conditions {
  const between = ([min, max]: readonly [number, number]) => min + Math.floor(random() * (max - min + 1))
  // The runway first: both ends are as likely, wherever they point.
  const runwayDeg = runwayDegs[between([0, runwayDegs.length - 1])]!
  const off = between([-weather.offRunwayDeg, weather.offRunwayDeg])
  const temperatureC = between(weather.temperatureC)
  return {
    wind: { fromDeg: norm360(Math.round(runwayDeg + off)) || 360, kt: between(weather.windKt) },
    temperatureC,
    dewPointC: temperatureC - between(weather.dewSpreadC),
    qnhHpa: between(weather.qnhHpa),
  }
}

/** The runway where the aircraft takes off and lands into the wind. */
export function runwayIntoWind<T extends { deg: number }>(ends: readonly T[], windFromDeg: number): T {
  return ends.reduce((best, end) => (cosDeg(end.deg - windFromDeg) > cosDeg(best.deg - windFromDeg) ? end : best))
}

/**
 * The weather message a pilot reads in DCS on the servers of the VEAF: same lines and same units as the
 * report of VEAF Mission Creation Tools. It does not give the runway in use: the pilot has to find it.
 */
export function weatherMessage({ wind, temperatureC, dewPointC, qnhHpa }: Conditions): string[] {
  const inHg = (qnhHpa * 0.02953).toFixed(2)
  return [
    `Vent ${String(wind.fromDeg).padStart(3, '0')}°M @ ${wind.kt}kts`,
    'Plafond et visibilité OK, CAVOK',
    `Température ${temperatureC}°C, point de rosée ${dewPointC}°C`,
    `QNH ${qnhHpa}Hpa|${inHg}inHg`,
  ]
}
