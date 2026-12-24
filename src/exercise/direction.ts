/**
 * Where the aircraft is, seen from the airfield, in a message that says it: « un A-10 au nord », « je quitte
 * la zone par le nord-est ». The texts have {from} and {by}. The words depend on the aircraft when the
 * message is sent, so everything here takes its present state.
 */
import type { PilotLine } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { turnTo } from '../sim/geo'
import { baseIsOnTheWay, bearingFromField } from './arrival'
import { choicesOf, intentsOf } from './route'
import { lineToday, magnetic, sentence, type Scenario } from './scenario'

/** The eight directions, clockwise from the north. */
const directions: readonly Words[] = [
  { from: 'au nord', by: 'par le nord' },
  { from: 'au nord-est', by: 'par le nord-est' },
  { from: "à l'est", by: "par l'est" },
  { from: 'au sud-est', by: 'par le sud-est' },
  { from: 'au sud', by: 'par le sud' },
  { from: 'au sud-ouest', by: 'par le sud-ouest' },
  { from: "à l'ouest", by: "par l'ouest" },
  { from: 'au nord-ouest', by: 'par le nord-ouest' },
]
interface Words {
  from: string
  by: string
}

const SECTOR_DEG = 360 / directions.length
/** Past the limit between two directions, the other one is still right for that long. */
const TOLERANCE_DEG = 10
/** The digits 1 to 9 choose a label or a sentence. */
export const MOST_CHOICES = 9

const say = (text: string, { from, by }: Words) => text.replaceAll('{from}', from).replaceAll('{by}', by)
const saysPlace = (text: string) => /\{(?:from|by)\}/.test(text)
const opposite = (x: Words) => directions[(directions.indexOf(x) + directions.length / 2) % directions.length]!

/** From the closest direction to the farthest. */
function closest(s: Scenario, flight: FlightState): { words: Words; right: boolean }[] {
  const bearing = magnetic(s, bearingFromField(s, flight))
  return directions
    .map((words, i) => ({ words, off: Math.abs(turnTo(i * SECTOR_DEG, bearing)) }))
    .toSorted((a, b) => a.off - b.off)
    .map(({ words, off }) => ({ words, right: off <= SECTOR_DEG / 2 + TOLERANCE_DEG }))
}

/** This message, for an aircraft in that direction. `every`: with all the wrong sentences, not only the ones of the list. */
function lineFor(raw: PilotLine, right: Words, wrong: Words[], base: boolean, every: boolean): PilotLine {
  const line = lineToday(raw, { runway: true, empty: true, baseSide: base })
  const why = say(line.direction!.why, right)
  const place = line.elements.flatMap((x) => ('text' in x && saysPlace(x.text) ? [x.text] : []))[0]!
  const intents = intentsOf(line)
  const said = (intents.length ? intents : [undefined]).slice(0, every ? undefined : 2).map((x) => sentence(line, x))
  return {
    ...line,
    elements: line.elements.map((x) => ('text' in x ? { ...x, text: say(x.text, right) } : x)),
    traps: [...wrong.map((x) => ({ text: say(place, x), why })), ...line.traps],
    wrong: [
      ...said.flatMap((text) => wrong.map((x) => ({ text: say(text, x), why }))),
      ...line.wrong.flatMap((w, i) => {
        if (!saysPlace(w.text)) return [w]
        // In the list, half of them have the right direction: it must not be the one that comes most often.
        const words = every ? [right, ...wrong] : [i % 2 ? right : wrong[0]!]
        return words.map((x) => ({ ...w, text: say(w.text, x), why: x === right ? w.why : `${w.why} ${why}` }))
      }),
    ],
  }
}

/** This message for an aircraft that is there, with everything that would be wrong. `said`: near a limit, the direction the pilot chose. */
export function lineAt(s: Scenario, raw: PilotLine, flight: FlightState, said = ''): PilotLine {
  if (!raw.direction) return raw
  const all = closest(s, flight)
  const rights = all.filter((x) => x.right).map((x) => x.words)
  const named = (x: Words) => [x.from, x.by].some((words) => new RegExp(`${words}(?:[,.]|$)`, 'i').test(said))
  return lineFor(raw, rights.find(named) ?? rights[0]!, all.filter((x) => !x.right).map((x) => x.words), baseIsOnTheWay(s, flight), true)
}

/**
 * The same, with only what the list offers. The list is not the judge: near a limit, a direction may be
 * among the wrong ones here and be accepted. See `judged` in `live.ts`.
 */
export function offeredAt(s: Scenario, raw: PilotLine, flight: FlightState): PilotLine {
  if (!raw.direction) return raw
  const [right, next] = closest(s, flight).map((x) => x.words) as [Words, Words]
  // Always with the opposite ones: the list only tells a line, not on which side of the airfield the aircraft is.
  const wrong = raw.direction.offered === 4 ? [next, opposite(right), opposite(next)] : [opposite(right)]
  const line = lineFor(raw, right, wrong, baseIsOnTheWay(s, flight), false)
  const choices = choicesOf(line)
  const over = line.elements.length + Math.max(choices.length - 1, 0) + line.traps.length - MOST_CHOICES
  if (over <= 0) return line
  // The choices that are wrong today are enough traps. Without any, one of the right ways makes room for a
  // trap, not always the same: otherwise every label would name the runway in use.
  if (line.traps.length > wrong.length + 1) return { ...line, traps: line.traps.slice(0, -over) }
  const dropped = choices[1 + ((s.conditions?.qnhHpa ?? 0) % (choices.length - 2))]
  return { ...line, elements: line.elements.map((x) => ('choices' in x ? { ...x, choices: x.choices.filter((c) => c !== dropped) } : x)) }
}

/** This message from everywhere, for the sounds. */
export const everywhere = (raw: PilotLine): PilotLine[] =>
  raw.direction ? directions.flatMap((x) => [true, false].map((base) => lineFor(raw, x, [opposite(x)], base, true))) : [raw]

/** A message that nobody said: no direction is known. */
export const unplaced = (raw: PilotLine): PilotLine => (raw.direction ? lineFor(raw, { from: '…', by: 'par …' }, [], true, true) : raw)

/** The words of a message, for a text about the message itself. */
export const anywhere = (text: string): string => say(text, directions[0]!)
