/**
 * Where the aircraft is, seen from the airfield, in a message that says it: « un A-10 au nord », « je quitte
 * la zone par le nord-est ». The texts have {from} and {by}. The words depend on the aircraft when the
 * message is sent, so everything here takes its present state. By the reporting points of the chart, {point} is the
 * closest one: the pilot says it when they get there. {minutes} is the time to the airfield: « 4 minutes ».
 */
import type { PilotLine } from '../data/schema'
import { groundVelocity, type FlightState } from '../sim/flight'
import { NM_TO_M, type Point } from '../sim/geo'
import { baseIsOnTheWay, bearingFromField, fromField, metresTo } from './arrival'
import { closestTo, compass as directions, opposite, type Words } from './compass'
import { isOutOfLastTurn } from './events'
import { choicesOf, intentsOf } from './route'
import { lineToday, magnetic, othersOf, sentence, type Scenario } from './scenario'
import { sightOf, type Detour } from './traffic'
import { givesTurn, offeredTurns, placesAt, type Placed } from './turn'

/** The digits 1 to 9 choose a label or a sentence. */
export const MOST_CHOICES = 9
/** A message with the time to the airfield has one more label: the digit 0 chooses it. A polite word comes after all the others, with a letter if there is no digit left. */
export const mostLabels = (line: PilotLine) => MOST_CHOICES + (line.direction?.minutesWhy ? 1 : 0) + politeExtras(line).length
/** What passes in the message, and that it does not have by itself: polite words, or the name of the airfield. An answer to the tower has no parts, and may name it too: see `isAnswer`. */
export const politeExtras = ({ elements, extra = [] }: PilotLine): string[] =>
  [...extra.flatMap((x) => ('why' in x ? [] : [x.text])), ...(elements.every((x) => !x.block) ? ['{station}'] : [])]

/** No aircraft calls from farther away. The sounds stop there. */
const MOST_MINUTES = 10
/** A pilot counts in their head: one minute more or less is right too. */
const MINUTES_OFF = 1
const everyMinute = Array.from({ length: MOST_MINUTES }, (_, i) => i + 1)

/** Whole minutes to the airfield, at the speed of now. */
export function minutesAway(s: Scenario, flight: FlightState): number {
  const v = groundVelocity(flight, s.world.wind)
  return Math.min(Math.max(Math.round(fromField(s, flight).m / Math.max(Math.hypot(v.x, v.y), 1) / 60), 1), MOST_MINUTES)
}
/** The right number of minutes in a message, and the wrong ones. The lists offer the right one only: a pilot can hardly tell, and it is not what they learn here. */
interface Minutes {
  right: number
  wrong: number[]
}
const inMinutes = (n: number) => (n === 1 ? '1 minute' : `${n} minutes`)
const sayMinutes = (text: string, n: number) => text.replaceAll('{minutes}', inMinutes(n))
const saysMinutes = (text: string) => text.includes('{minutes}')

const say = (text: string, { from, by, point = '…' }: Words) => text.replaceAll('{from}', from).replaceAll('{by}', by).replaceAll('{point}', point)
/** What a message has, or may have: it is right if it is true. */
const trueTexts = ({ elements, extra = [] }: PilotLine): string[] => [...elements.flatMap((x) => ('text' in x ? [x.text] : [])), ...extra.flatMap((x) => ('block' in x ? [x.text] : []))]
const saysPlace = (text: string) => /\{(?:from|by|point)\}/.test(text)
const byPoint = (line: PilotLine) => line.elements.some((x) => 'text' in x && x.text.includes('{point}'))
const named = (point: string): Words => ({ from: '', by: '', point })
/** The reporting points of the chart, from the closest one. */
const pointsFrom = (s: Scenario, flight: Point): Words[] =>
  (s.chart?.points ?? []).map((p) => ({ said: p.said, m: Math.hypot(p.x - flight.x, p.y - flight.y) })).toSorted((a, b) => a.m - b.m).map((x) => named(x.said))
/** From the closest direction to the farthest. */
const closest = (s: Scenario, flight: Point): { words: Words; right: boolean }[] => closestTo(magnetic(s, bearingFromField(s, flight)))

/** The direction of this place, in words: « au sud ». */
export const placeFrom = (s: Scenario, place: Point): string => closest(s, place)[0]!.words.from

/** This message, for an aircraft that far. The direction is still to say. */
function withMinutes(line: PilotLine, every: boolean, minutes?: Minutes): PilotLine {
  const label = trueTexts(line).find(saysMinutes)
  if (!minutes || !label) return line
  const { right, wrong } = minutes
  const why = sayMinutes(line.direction!.minutesWhy!, right)
  const announced = intentsOf(line)
  const intents = announced.length ? announced : [undefined]
  return {
    ...line,
    elements: line.elements.map((x) => ('text' in x ? { ...x, text: sayMinutes(x.text, right) } : x)),
    ...(line.extra && { extra: line.extra.map((x) => ({ ...x, text: sayMinutes(x.text, right) })) }),
    traps: [...wrong.map((n) => ({ text: sayMinutes(label, n), why })), ...line.traps],
    wrong: [
      // In the list, only the number is wrong: `choice` keeps the right direction.
      ...(every ? intents : [intents.at(-1)]).filter((intent) => saysMinutes(sentence(line, intent))).flatMap((intent) => wrong.map((n) => ({ text: sayMinutes(sentence(line, intent), n), why, choice: true as const }))),
      ...line.wrong.map((w) => ({ ...w, text: sayMinutes(w.text, right) })),
    ],
  }
}

/** This message, for an aircraft in that direction. `every`: with all the wrong sentences, not only the ones of the list. */
function lineFor(raw: PilotLine, right: Words, wrong: Words[], base: boolean, every: boolean, minutes?: Minutes): PilotLine {
  const line = withMinutes(lineToday(raw, { runway: true, empty: true, pair: true, alone: true, baseSide: base }), every, minutes)
  const why = say(line.direction!.why, right)
  const place = trueTexts(line).find(saysPlace)!
  const intents = intentsOf(line)
  // The first and the last one: only one of them names the runway, which must not be there too often.
  const some = every ? intents : [...new Set([intents[0], intents.at(-1)])]
  const said = (intents.length ? some : [undefined]).map((x) => sentence(line, x))
  const away = wrong.map((x) => ({ text: say(place, x), why }))
  return {
    ...line,
    elements: line.elements.map((x) => ('text' in x ? { ...x, text: say(x.text, right) } : x)),
    ...(line.extra && { extra: line.extra.map((x) => ({ ...x, text: say(x.text, right) })) }),
    ...(line.also && { also: line.also.map((x) => say(x, right)) }),
    ...(line.otherWay && { otherWay: { ...line.otherWay, elements: line.otherWay.elements.map((x) => ({ ...x, text: say(x.text, right) })) } }),
    traps: inOrder(line, away),
    wrong: [
      ...said.filter(saysPlace).flatMap((text) => wrong.map((x) => ({ text: say(text, x), why }))),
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

/** The wrong labels. What does not fit in the list is at the end: never a way to arrive. */
function inOrder({ traps, wrong, direction }: PilotLine, away: PilotLine['traps']): PilotLine['traps'] {
  if (!direction!.minutesWhy) return [...away, ...traps]
  const isChoice = (x: (typeof traps)[number]) => wrong.some((w) => w.choice && w.text.endsWith(`, ${x.text}.`))
  const rest = traps.filter((x) => !isChoice(x))
  return [...away, ...traps.filter(isChoice), ...rest.filter((x) => x.instead), ...rest.filter((x) => !x.instead)]
}

/** Any reporting point is right when nothing gives the runway in use, but only the closest one is worth showing. */
export const closestIsBest = (line: PilotLine): boolean => choicesOf(line).some((x) => x.point === 'blind')

/** The choice of a way in, from the closest one. The ones of the runway in use come first. */
function closestFirst(s: Scenario, line: PilotLine, flight: Point): PilotLine {
  if (!choicesOf(line).some((x) => x.point && x.point !== 'exit')) return line
  const metres = new Map(s.chart!.points.map((p) => [p.name, metresTo(s, flight, p)]))
  const away = (intent: string) => metres.get(intent)!
  return { ...line, elements: line.elements.map((e) => ('choices' in e ? { ...e, choices: e.choices.toSorted((a, b) => Number(Boolean(a.offChart)) - Number(Boolean(b.offChart)) || away(a.intent) - away(b.intent)) } : e)) }
}

/** Two ways in that are almost as far: nothing to tell. */
const AS_FAR_M = NM_TO_M
/**
 * The pilot has announced a reporting point, and any of them is right. What to tell them all the same: on the chart, it serves the
 * other runway, or another way in was closer. It is not a mistake.
 */
export function pointRemark(s: Scenario, line: PilotLine, flight: Point, intent?: string | null): string | undefined {
  const { closerPoint } = s.texts
  const choice = choicesOf(line).find((x) => x.intent === intent)
  if (choice?.offChart) return s.interpolate(choice.offChart)
  if (!closerPoint || choice?.point !== 'entry') return undefined
  const [best, ...others] = choicesOf(closestFirst(s, line, flight)).map((x) => s.chart!.points.find((p) => p.name === x.intent)!)
  const said = others.find((x) => x.name === intent)
  if (!said || metresTo(s, flight, said) - metresTo(s, flight, best!) < AS_FAR_M) return undefined
  return s.fill(closerPoint.value, { point: best!.said })
}

const unseen = (x: PilotLine['elements'][number]) => othersOf(x).find((o) => o.unseen)
/** The pilot does not see the aircraft yet: the app says so, and « en vue » becomes one of the other right words. */
export const asUnseen = (line: PilotLine): PilotLine => ({
  ...line,
  elements: line.elements.map((x) => {
    const own = unseen(x)
    return own && 'text' in x ? { ...x, text: own.text, or: othersOf(x).map((o) => (o === own ? { text: x.text, twice: own.twice } : o)) } : x
  }),
})
/** Is this message about an aircraft that the pilot cannot see yet? */
export const isUnseen = (s: Scenario, line: PilotLine, flight: FlightState, detours: readonly Detour[]): boolean =>
  line.elements.some(unseen) && sightOf(s, flight, detours)?.seen === false
/** This message, with what the pilot can see from there. */
export const asSeen = (s: Scenario, line: PilotLine, flight: FlightState, detours: readonly Detour[]): PilotLine =>
  isUnseen(s, line, flight, detours) ? asUnseen(line) : line.onceTurned && isOutOfLastTurn(s, flight) ? { ...line, also: undefined, ...line.onceTurned } : line

/**
 * This message for an aircraft that is there, with everything that would be wrong. `said`: near a limit, the direction the pilot chose.
 * `begun`: where the aircraft was when the pilot began to prepare the message. What was right there still is.
 */
export function lineAt(s: Scenario, inData: PilotLine, flight: FlightState, said = '', begun = flight): PilotLine {
  const raw = closestFirst(s, inData, flight)
  if (!raw.direction) return raw
  if (byPoint(raw)) {
    const [right, ...wrong] = pointsFrom(s, flight)
    return lineFor(raw, right!, wrong, baseIsOnTheWay(s, flight), true)
  }
  const all = closest(s, flight)
  const before = closest(s, begun).filter((x) => x.right).map((x) => x.words)
  const isRight = (x: (typeof all)[number]) => x.right || before.includes(x.words)
  const rights = all.filter(isRight).map((x) => x.words)
  const isSaid = (x: Words) => [x.from, x.by].some((words) => new RegExp(`${words}(?:[,.]|$)`, 'i').test(said))
  return lineFor(raw, rights.find(isSaid) ?? rights[0]!, all.filter((x) => !isRight(x)).map((x) => x.words), baseIsOnTheWay(s, flight), true, minutesAt(s, flight, said, begun))
}

/** `said`: a number close enough is the right one. */
function minutesAt(s: Scenario, flight: FlightState, said: string, begun: FlightState): Minutes {
  const now = minutesAway(s, flight)
  const close = everyMinute.filter((n) => [now, minutesAway(s, begun)].some((x) => Math.abs(n - x) <= MINUTES_OFF))
  return { right: close.find((n) => said.includes(`${inMinutes(n)} `)) ?? now, wrong: everyMinute.filter((n) => !close.includes(n)) }
}

/**
 * The same, with only what the list offers. The list is not the judge: near a limit, a direction may be
 * among the wrong ones here and be accepted. See `judged` in `live.ts`. `taken`: labels of another message in the same list.
 */
export function offeredAt(s: Scenario, raw: PilotLine, flight: FlightState, taken = 0, turn?: string): Placed {
  const places = placesAt(s, raw, turn)
  return { ...offeredFrom(s, places ? { ...raw, places } : raw, flight, taken), ...(places && { places }) }
}

function offeredFrom(s: Scenario, raw: Placed, flight: FlightState, taken: number): Placed {
  if (!raw.direction) return shortened(s, raw, taken)
  const places = byPoint(raw) ? pointsFrom(s, flight) : closest(s, flight).map((x) => x.words)
  const [right, next] = places as [Words, Words]
  // Always with the opposite ones: the list only tells a line, not on which side of the airfield the aircraft is.
  const wrong = byPoint(raw) ? places.slice(1, raw.direction.offered) : raw.direction.offered === 4 ? [next, opposite(right), opposite(next)] : [opposite(right)]
  return shortened(s, lineFor(raw, right, wrong, baseIsOnTheWay(s, flight), false, { right: minutesAway(s, flight), wrong: [] }))
}

/** No more labels, nor sentences, than digits. Every way to arrive stays in the list, wrong today or not: the last wrong ones make room. */
function shortened(s: Scenario, line: PilotLine, taken = 0): PilotLine {
  const count = taken + line.elements.length + line.elements.flatMap(othersOf).length + Math.max(choicesOf(line).length - 1, 0) + choicesOf(line).filter((x) => x.then).length + line.traps.length + offeredTurns(s, line).length + (line.otherWay?.elements.length ?? 0)
  // The sentences with a place behind somebody: see `sentences`.
  const rights = Math.max(intentsOf(line).length, 1)
  const placed = (givesTurn(s, line) ? rights : 0) + line.wrong.filter((x) => x.turn).length
  const turns = offeredTurns(s, line).length
  const wrong = MOST_CHOICES - rights - (line.also?.length ?? 0) - (turns ? placed * (turns - 1) + Math.min(placed, 1) : 0)
  return { ...line, wrong: line.wrong.slice(0, wrong), traps: line.traps.slice(0, Math.min(mostLabels(line) - politeExtras(line).length - count, 0) || undefined) }
}

/** This message from everywhere, for the sounds. */
export function everywhere(s: Scenario, raw: PilotLine): PilotLine[] {
  if (!raw.direction) return raw.onceTurned ? [raw, { ...raw, also: undefined, ...raw.onceTurned }] : [raw]
  const all = byPoint(raw) ? (s.chart?.points ?? []).map((x) => named(x.said)) : directions
  const other = (x: Words) => (byPoint(raw) ? all.find((y) => y !== x)! : opposite(x))
  // Each piece has its own sound: every number once is enough.
  const minutes = { right: 1, wrong: everyMinute.slice(1) }
  return all.flatMap((x) => [true, false].map((base) => lineFor(raw, x, [other(x)], base, true, minutes)))
}

/** A message that nobody said: no direction is known. */
export const unplaced = (raw: PilotLine): PilotLine => (raw.direction ? unsaid(lineFor(raw, { from: '…', by: 'par …' }, [], true, true)) : raw)
const unsaid = (line: PilotLine): PilotLine => ({ ...line, elements: line.elements.map((x) => ('text' in x ? { ...x, text: x.text.replaceAll('{minutes}', '… minutes') } : x)) })

/** The words of a message, for a text about the message itself. */
export const anywhere = (text: string): string => sayMinutes(say(text, directions[0]!), 4)
