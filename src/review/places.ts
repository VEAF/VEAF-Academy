/**
 * Where each text on screen is written in the data, and what it becomes with the changes of an instructor. The flight
 * never sees these changes: it is flown with the texts of the app, and only what is shown is different. So a change can
 * move neither the aircraft nor the order of the steps.
 */
import { lessons, textFiles } from '../data'
import type { LessonPause, RadioLine } from '../data/schema'
import { briefingText } from '../exercise/briefing'
import { lessonScenario, type LessonCard } from '../exercise/lesson'
import { script, type Transmission } from '../exercise/live'
import type { Route } from '../exercise/route'
import { forAll, othersOf, type Scenario } from '../exercise/scenario'
import { placeOf, textAt, type Change, type Place, type Words } from './format'

// --- The marks -------------------------------------------------------------------------------------

/**
 * The engine copies the texts, sorts them and leaves some out: an index in what it gives is not one in the file. This
 * mark follows each piece through these copies. It is a symbol: neither JSON nor the names of an object show it.
 */
const PLACE = Symbol('place')
type Marked = { [PLACE]?: string }
const markOf = (x: object): string | undefined => (x as Marked)[PLACE]

function markPieces(x: unknown, path: string, inLine: string) {
  if (typeof x !== 'object' || x === null) return
  if (!Array.isArray(x) && 'text' in x) (x as Marked)[PLACE] = `${path}|${inLine ? `${inLine}.` : ''}text`
  for (const [key, inside] of Object.entries(x)) markPieces(inside, path, inLine ? `${inLine}.${key}` : key)
}
for (const [name, file] of Object.entries(textFiles)) {
  for (const steps of ['steps', 'ofFour'] as const) {
    const all = (file as unknown as Record<string, Record<string, { radio?: RadioLine[] } | null> | undefined>)[steps]
    for (const [id, step] of Object.entries(all ?? {})) step?.radio?.forEach((line, i) => markPieces(line, `${name}|${steps}|${id}|${i}`, ''))
  }
}
for (const [name, { pauses }] of Object.entries(lessons)) pauses.forEach((x, i) => ((x as Marked)[PLACE] = `${name}|${i}`))

/** The lesson and the card, from 1, of a pause of the engine. */
export function cardOf(pause: LessonPause): { lesson: string; card: number } {
  const [lesson, i] = markOf(pause)!.split('|')
  return { lesson: lesson!, card: Number(i) + 1 }
}

// --- The texts -------------------------------------------------------------------------------------

const dataOf = { card: lessons, message: textFiles }
/** What the app says there today. */
export function nowAt(change: Change): string | undefined {
  const { kind, file, path } = placeOf(change)
  return Object.hasOwn(dataOf[kind], file) ? textAt(dataOf[kind][file], path) : undefined
}
/** `current`: it can be shown. `taken`: the app already says so. `outdated`: the text has changed since, or is gone. */
export type Standing = 'current' | 'taken' | 'outdated'
export function standingOf(change: Change): Standing {
  const now = nowAt(change)
  return now === change.before ? 'current' : now !== undefined && now === change.after ? 'taken' : 'outdated'
}

/** A text that the instructor may change. */
export interface Piece {
  place: Place
  /** As in the data. */
  raw: string
  /** On screen, for this flight. */
  render: (raw: string) => string
  value: Words['value']
}
/** The change of a piece, if there is one that still holds. */
export type Find = (piece: Pick<Piece, 'place' | 'raw'>, at: { lesson: string; card: number }) => Change | undefined

/** The fields of a card, in the order of the card. */
export const cardFields = ['title', 'gist', 'doing', 'landmark', 'why', 'note'] as const
export type CardField = (typeof cardFields)[number] | 'briefing' | `builds.${number}.${'name' | 'example' | `parts.${number}`}`

const inPause = (field: string) => (field === 'landmark' || field === 'briefing' ? [field, 'value'] : field.split('.'))
/** Nothing: the card has no such text. */
export function pieceOfCard(s: Scenario, pause: LessonPause, field: CardField): Piece | undefined {
  const raw = textAt(pause, inPause(field))
  if (raw === undefined) return undefined
  const { lesson, card } = cardOf(pause)
  const own = lessons[lesson]!.pauses[card - 1]!
  // As the engine chooses them: see `cardsOf`.
  const variant = [
    ...(own.inExercise?.[s.exercise.id] ? [[s.exercise.id, own.inExercise[s.exercise.id]!] as const] : []),
    ...(s.wingmen && own.withWingmen?.[s.wingmen] ? [[String(s.wingmen), own.withWingmen[s.wingmen]!] as const] : []),
  ].find(([, words]) => Object.hasOwn(words, field))?.[0]
  const render = (text: string) => (field === 'briefing' ? briefingText(s, text) : s.interpolate(text))
  return { place: { kind: 'card', field, ...(variant && { variant }) }, raw, render, value: (name) => render(`{${name}}`) }
}

/** What only the moment of the message gives: the direction of the aircraft, a point, a number of minutes. */
const LATER = /\{(from|by|point|thePoint|minutes|where|number|other|ahead)\}/g
const HOLD = /\u0001(\w+)\u0002/g
/** The text on screen, but for these values: they are still to find. */
const held = (s: Scenario, text: string) => s.interpolate(text.replace(LATER, (all, name: string) => (s.exercise.follows && name === 'number' ? all : `\u0001${name}\u0002`)))
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s')

interface Found extends Piece {
  start: number
  end: number
}

/** The pieces of a message, in its order, where each one is in the words on screen. */
function piecesIn(s: Scenario, line: RadioLine, said: string): Found[] {
  const own: { text: string }[] = line.who !== 'pilot' ? [line] : line.elements.flatMap((x): { text: string }[] => ('choices' in x ? x.choices.flatMap((c) => [c, ...(c.then ? [c.then] : [])]) : [x, ...othersOf(x)]))
  const say = forAll((s.wingmen && !s.exercise.follows && line.who === 'pilot' && s.texts.wingmen?.we) || {})
  const found: Found[] = []
  for (const x of own) {
    const mark = markOf(x)
    if (!mark) continue
    const [exercise, steps, step, i, part] = mark.split('|') as [string, string, string, string, string]
    const place: Place = { kind: 'message', exercise, step, line: Number(i), part, ...(steps === 'ofFour' && { ofFour: true }) }
    const raw = textAt(textFiles[exercise], [steps, step, 'radio', Number(i), ...part.split('.')])!
    const names: string[] = []
    const pattern = escaped(held(s, say(raw))).replace(HOLD, (_, name: string) => `(${names.push(name) && '[^,.]+?'})`)
    const at = new RegExp(line.who === 'pilot' ? `(?<=^|, |\\. )${pattern}(?=,|\\.|$)` : `^${pattern}$`, 'i').exec(said)
    if (!at) continue
    const values = Object.fromEntries(names.map((name, n) => [name, at[n + 1]!]))
    const render = (text: string) => held(s, say(text)).replace(HOLD, (_, name: string) => values[name] ?? '…')
    found.push({ place, raw, render, value: (name) => render(`{${name}}`), start: at.index, end: at.index + at[0].length })
  }
  // Two choices may begin with the same words: the longest one is what was said.
  const longest = found.toSorted((a, b) => b.end - b.start - (a.end - a.start))
  const kept: Found[] = []
  for (const x of longest) if (kept.every((y) => x.end <= y.start || x.start >= y.end)) kept.push(x)
  return kept.toSorted((a, b) => a.start - b.start)
}

/** Only the names of who talks and who is called: nothing to write there. */
const isName = ({ raw }: Piece) => /^\{\w+\}[.]?$/.test(raw)

export interface ShownMessage {
  text: string
  changed: boolean
  /** What the instructor may write in it. */
  pieces: Piece[]
}
/** A message of the lesson with its changes. `route`: see `LessonCard`. */
export function shownMessage(s: Scenario, route: Route, said: Pick<Transmission, 'who' | 'text' | 'line'>, at: { lesson: string; card: number }, find: Find): ShownMessage {
  const line = said.line >= 0 && said.who !== 'other' ? script(s, route)[said.line]?.line : undefined
  if (!line || line.who !== said.who) return { text: said.text, changed: false, pieces: [] }
  const found = piecesIn(s, line, said.text)
  let text = ''
  let from = 0
  let changed = false
  for (const x of found) {
    const after = find(x, at)?.after
    if (after === undefined) continue
    const words = x.render(after)
    const begins = x.start === 0
    text += said.text.slice(from, x.start) + (begins ? words.charAt(0).toUpperCase() + words.slice(1) : words)
    from = x.end
    changed = true
  }
  return { text: text + said.text.slice(from), changed, pieces: found.filter((x) => !isName(x)) }
}

/** What a card tells to the flight before the take-off: the message is written on the card itself. */
export function shownBriefing(s: Scenario, { pause, said }: LessonCard, at: { lesson: string; card: number }, find: Find): ShownMessage | undefined {
  const piece = said?.line === -1 && said.who === 'pilot' ? pieceOfCard(s, pause, 'briefing') : undefined
  if (!piece) return undefined
  const after = find(piece, at)?.after
  return { text: after === undefined ? said!.text : piece.render(after), changed: after !== undefined, pieces: [piece] }
}

// --- The list of the changes -------------------------------------------------------------------------

const usual = new Map<string, Scenario>()
/** The words of a change without its flight: with the values of the lesson, and « … » for what only the moment gives. */
export function inList(change: Change, raw: string): string {
  const lesson = Object.hasOwn(lessons, change.lesson) ? lessons[change.lesson] : undefined
  if (!lesson) return raw
  const s = usual.get(lesson.id) ?? lessonScenario(lesson)
  usual.set(lesson.id, s)
  if (change.kind === 'card') return change.field === 'briefing' ? briefingText(s, raw) : s.interpolate(raw)
  return held(s, raw).replace(HOLD, '…')
}
