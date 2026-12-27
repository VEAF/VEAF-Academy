import type { DrawnWind, Weather, Wind } from '../data/schema'
import { cosDeg, norm360 } from '../sim/geo'

/** The weather of one flight. The wind is magnetic, like on the radio. */
export interface Conditions {
  wind: Wind
  temperatureC: number
  dewPointC: number
  qnhHpa: number
}

type Limits = readonly [number, number]
/** A whole number, from one to the other. */
export const drawWhole = ([min, max]: Limits, random: () => number): number => min + Math.floor(random() * (max - min + 1))

/** A wrong QNH that differs by one digit, and that the exercise may give too. */
export const otherQnh = (qnhHpa: number, [, max]: Limits): number => qnhHpa + (qnhHpa + QNH_OFF <= max ? QNH_OFF : -QNH_OFF)
const QNH_OFF = 10

/**
 * Draws the weather of a flight. `random` gives numbers from 0 to 1, 1 excluded: the engine makes none of
 * its own, so the same numbers always give the same flight.
 */
export function drawConditions(weather: Weather, runwayDegs: number[], random: () => number): Conditions {
  const between = (limits: Limits) => drawWhole(limits, random)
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

/** The directions of the wind that make this runway the one in use. */
const directionsFor = ({ offRunwayDeg, stepDeg }: DrawnWind, runwayDeg: number): number[] => {
  const first = Math.ceil((runwayDeg - offRunwayDeg) / stepDeg)
  const last = Math.floor((runwayDeg + offRunwayDeg) / stepDeg)
  return Array.from({ length: last - first + 1 }, (_, i) => norm360((first + i) * stepDeg) || 360)
}
const speedsOf = ({ windKt: [min, max] }: DrawnWind): number[] => Array.from({ length: max - min + 1 }, (_, i) => min + i)

/** Draws the wind of a flight, like `drawConditions`: the runway first, then the wind around it. */
export function drawWind(limits: DrawnWind, runwayDegs: number[], random: () => number): Wind {
  const pick = (items: number[]) => items[Math.floor(random() * items.length)]!
  const fromDeg = pick(directionsFor(limits, pick(runwayDegs)))
  return { fromDeg, kt: pick(speedsOf(limits)) }
}

/** Every direction and every speed at least once: for the sounds. */
export function everyWind(limits: DrawnWind, runwayDegs: number[]): Wind[] {
  const speeds = speedsOf(limits)
  const all = runwayDegs.flatMap((x) => directionsFor(limits, x))
  return Array.from({ length: Math.max(all.length, speeds.length) }, (_, i) => ({ fromDeg: all[i % all.length]!, kt: speeds[i % speeds.length]! }))
}

/** The runway where the aircraft takes off and lands into the wind. */
export function runwayIntoWind<T extends { deg: number }>(ends: readonly T[], windFromDeg: number): T {
  return ends.reduce((best, end) => (cosDeg(end.deg - windFromDeg) > cosDeg(best.deg - windFromDeg) ? end : best))
}

/**
 * The weather message a pilot reads in DCS on the servers of the VEAF: same lines and same units as the
 * report of VEAF Mission Creation Tools. The interface adds the airfield and the runway in use.
 */
export function weatherMessage({ wind, temperatureC, dewPointC, qnhHpa }: Conditions): string[] {
  const inHg = (qnhHpa * 0.02953).toFixed(2)
  return [
    `Vent ${String(wind.fromDeg).padStart(3, '0')}°M @ ${wind.kt}kts`,
    'CAVOK (aucun nuage sous 5\u00a0000\u00a0ft, visibilité 10\u00a0km ou plus)',
    `Température ${temperatureC}°C, point de rosée ${dewPointC}°C`,
    `QNH ${qnhHpa}Hpa|${inHg}inHg`,
  ]
}
