/** The eight directions around an airfield, in the words of the pilots. */
import { norm360, turnTo } from '../sim/geo'

export interface Words {
  from: string
  by: string
  point?: string
}

/** Clockwise from the north. */
export const compass: readonly Words[] = [
  { from: 'au nord', by: 'par le nord' },
  { from: 'au nord-est', by: 'par le nord-est' },
  { from: "à l'est", by: "par l'est" },
  { from: 'au sud-est', by: 'par le sud-est' },
  { from: 'au sud', by: 'par le sud' },
  { from: 'au sud-ouest', by: 'par le sud-ouest' },
  { from: "à l'ouest", by: "par l'ouest" },
  { from: 'au nord-ouest', by: 'par le nord-ouest' },
]

const SECTOR_DEG = 360 / compass.length
/** Past the limit between two directions, the other one is still right for that long. */
const TOLERANCE_DEG = 10

export const opposite = (x: Words): Words => compass[(compass.indexOf(x) + compass.length / 2) % compass.length]!

/** Every direction, from the closest to this magnetic bearing to the farthest. */
export const closestTo = (bearing: number): { words: Words; right: boolean }[] =>
  compass
    .map((words, i) => ({ words, off: Math.abs(turnTo(i * SECTOR_DEG, norm360(bearing))) }))
    .toSorted((a, b) => a.off - b.off)
    .map(({ words, off }) => ({ words, right: off <= SECTOR_DEG / 2 + TOLERANCE_DEG }))

/** The directions of a departure that are right, the usual one first, and one that is wrong. `bearings`: the runway line, or each reporting point that it leads to. */
export function waysOut(bearings: readonly number[]): { rights: string[]; wrong: string } {
  const [only, ...others] = bearings
  const rights = others.length ? [...new Set(bearings.map((x) => closestTo(x)[0]!.words))] : closestTo(only!).flatMap((x) => (x.right ? [x.words] : []))
  const away = opposite(rights[0]!)
  return { rights: rights.map((x) => x.by), wrong: (rights.includes(away) ? compass.find((x) => !rights.includes(x))! : away).by }
}
