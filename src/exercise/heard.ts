/**
 * What the pilot hears. The radio log is the only source: what is on screen is what is heard, by the same person.
 * Pure functions: the interface plays them.
 */
import type { Said } from './session'

/** A message older than that, in seconds of flight, was not said just now: the pilot has moved in the film, or skipped a part of it. */
const JUST_NOW_S = 2

/**
 * The messages to play, between two moments of the same flight. A sentence that was refused is not heard: nobody answers
 * it. `aloud`: the pilot has just said theirs themselves. None after a move to another moment.
 */
export function justSaid(before: readonly Said[], now: readonly Said[], t: number, aloud = false): Said[] {
  if (now.length <= before.length || now[before.length - 1] !== before.at(-1)) return []
  return now.slice(before.length).filter((x) => t - x.t <= JUST_NOW_S && !x.refused && !(aloud && x.who === 'pilot'))
}
