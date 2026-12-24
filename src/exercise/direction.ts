/**
 * Where the aircraft is, seen from the airfield, in a message that says it: « un A-10 au nord », « je quitte
 * la zone par le nord-est ». The texts have {from} and {by}. The words depend on the aircraft when the
 * message is sent, so everything here takes its present state. By the reporting points of the chart, {point} is the
 * closest one: the pilot says it when they get there.
 */
import type { PilotLine } from '../data/schema'
import type { FlightState } from '../sim/flight'
import { turnTo, type Point } from '../sim/geo'
import { baseIsOnTheWay, bearingFromField } from './arrival'
import { choicesOf, intentsOf } from './route'
import { lineToday, magnetic, sentence, type Scenario } from './scenario'
import { offeredTurns } from './turn'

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
  point?: string
}

const SECTOR_DEG = 360 / directions.length
/** Past the limit between two directions, the other one is still right for that long. */
const TOLERANCE_DEG = 10
/** The digits 1 to 9 choose a label or a sentence. */
export const MOST_CHOICES = 9

const say = (text: string, { from, by, point = '…' }: Words) => text.replaceAll('{from}', from).replaceAll('{by}', by).replaceAll('{point}', point)
const saysPlace = (text: string) => /\{(?:from|by|point)\}/.test(text)
const byPoint = (line: PilotLine) => line.elements.some((x) => 'text' in x && x.text.includes('{point}'))
const named = (point: string): Words => ({ from: '', by: '', point })
/** The reporting points of the chart, from the closest one. */
const pointsFrom = (s: Scenario, flight: Point): Words[] =>
  (s.chart?.points ?? []).map((p) => ({ said: p.said, m: Math.hypot(p.x - flight.x, p.y - flight.y) })).toSorted((a, b) => a.m - b.m).map((x) => named(x.said))
const opposite = (x: Words) => directions[(directions.indexOf(x) + directions.length / 2) % directions.length]!

/** From the closest direction to the farthest. */
function closest(s: Scenario, flight: Point): { words: Words; right: boolean }[] {
  const bearing = magnetic(s, bearingFromField(s, flight))
  return directions
    .map((words, i) => ({ words, off: Math.abs(turnTo(i * SECTOR_DEG, bearing)) }))
    .toSorted((a, b) => a.off - b.off)
    .map(({ words, off }) => ({ words, right: off <= SECTOR_DEG / 2 + TOLERANCE_DEG }))
}

/** The direction of this place, in words: « au sud ». */
export const placeFrom = (s: Scenario, place: Point): string => closest(s, place)[0]!.words.from

/** This message, for an aircraft in that direction. `every`: with all the wrong sentences, not only the ones of the list. */
function lineFor(raw: PilotLine, right: Words, wrong: Words[], base: boolean, every: boolean): PilotLine {
  const line = lineToday(raw, { runway: true, empty: true, pair: true, alone: true, entry: true, exit: true, baseSide: base })
  const why = say(line.direction!.why, right)
  const place = line.elements.flatMap((x) => ('text' in x && saysPlace(x.text) ? [x.text] : []))[0]!
  const intents = intentsOf(line)
  // The first and the last one: only one of them names the runway, which must not be there too often.
  const some = every ? intents : [...new Set([intents[0], intents.at(-1)])]
  const said = (intents.length ? some : [undefined]).map((x) => sentence(line, x))
  return {
    ...line,
    elements: line.elements.map((x) => ('text' in x ? { ...x, text: say(x.text, right) } : x)),
    traps: [...wrong.map((x) => ({ text: say(place, x), why })), ...line.traps],
    wrong: [
      ...said.flatMap((text) => wrong.map((x) => ({ text: say(text, x), why }))),
      ...line.wrong.flatMap((w, i) => {
        if (!saysPlace(w.text)) return [w]
        // In the list, a choice that is wrong today has the right direction, like the others. The rest makes
        // up for it: the right direction must not stand out.
        const words = every ? [right, ...wrong] : [w.choice || (wrong.length > 1 && i % 2) ? right : wrong[0]!]
        return words.map((x) => ({ ...w, text: say(w.text, x), why: x === right ? w.why : `${w.why} ${why}` }))
      }),
    ],
  }
}

/** Any reporting point is right when nothing gives the runway in use, but only the closest one is worth showing. */
export const closestIsBest = (s: Scenario, line: PilotLine): boolean =>
  !s.runwayKnown && choicesOf(line).length > 1 && choicesOf(line).every((x) => s.chart?.points.some((p) => p.name === x.intent))

/** The choice of a reporting point, from the closest one. */
function closestFirst(s: Scenario, line: PilotLine, flight: Point): PilotLine {
  if (!closestIsBest(s, line)) return line
  const away = (intent: string) => {
    const { x, y } = s.chart!.points.find((p) => p.name === intent)!
    return Math.hypot(x - flight.x, y - flight.y)
  }
  return { ...line, elements: line.elements.map((e) => ('choices' in e ? { ...e, choices: e.choices.toSorted((a, b) => away(a.intent) - away(b.intent)) } : e)) }
}

/** This message for an aircraft that is there, with everything that would be wrong. `said`: near a limit, the direction the pilot chose. */
export function lineAt(s: Scenario, raw: PilotLine, flight: FlightState, said = ''): PilotLine {
  if (!raw.direction) return closestFirst(s, raw, flight)
  if (byPoint(raw)) {
    const [right, ...wrong] = pointsFrom(s, flight)
    return lineFor(raw, right!, wrong, baseIsOnTheWay(s, flight), true)
  }
  const all = closest(s, flight)
  const rights = all.filter((x) => x.right).map((x) => x.words)
  const isSaid = (x: Words) => [x.from, x.by].some((words) => new RegExp(`${words}(?:[,.]|$)`, 'i').test(said))
  return lineFor(raw, rights.find(isSaid) ?? rights[0]!, all.filter((x) => !x.right).map((x) => x.words), baseIsOnTheWay(s, flight), true)
}

/**
 * The same, with only what the list offers. The list is not the judge: near a limit, a direction may be
 * among the wrong ones here and be accepted. See `judged` in `live.ts`.
 */
export function offeredAt(s: Scenario, raw: PilotLine, flight: FlightState): PilotLine {
  if (!raw.direction) return shortened(s, raw)
  const places = byPoint(raw) ? pointsFrom(s, flight) : closest(s, flight).map((x) => x.words)
  const [right, next] = places as [Words, Words]
  // Always with the opposite ones: the list only tells a line, not on which side of the airfield the aircraft is.
  const wrong = byPoint(raw) ? places.slice(1, raw.direction.offered) : raw.direction.offered === 4 ? [next, opposite(right), opposite(next)] : [opposite(right)]
  return shortened(s, lineFor(raw, right, wrong, baseIsOnTheWay(s, flight), false))
}

/** No more labels, nor sentences, than digits. Every way to arrive stays in the list, wrong today or not: the last wrong ones make room. */
function shortened(s: Scenario, line: PilotLine): PilotLine {
  const count = line.elements.length + Math.max(choicesOf(line).length - 1, 0) + line.traps.length + offeredTurns(s, line).length
  const wrong = MOST_CHOICES - Math.max(intentsOf(line).length, 1)
  return { ...line, wrong: line.wrong.slice(0, wrong), traps: line.traps.slice(0, Math.min(MOST_CHOICES - count, 0) || undefined) }
}

/** This message from everywhere, for the sounds. */
export function everywhere(s: Scenario, raw: PilotLine): PilotLine[] {
  if (!raw.direction) return [raw]
  const all = byPoint(raw) ? (s.chart?.points ?? []).map((x) => named(x.said)) : directions
  const other = (x: Words) => (byPoint(raw) ? all.find((y) => y !== x)! : opposite(x))
  return all.flatMap((x) => [true, false].map((base) => lineFor(raw, x, [other(x)], base, true)))
}

/** A message that nobody said: no direction is known. */
export const unplaced = (raw: PilotLine): PilotLine => (raw.direction ? lineFor(raw, { from: '…', by: 'par …' }, [], true, true) : raw)

/** The words of a message, for a text about the message itself. */
export const anywhere = (text: string): string => say(text, directions[0]!)
