/**
 * What an instructor proposes, and the small file that carries it. The file may come from anybody: `readReview` keeps
 * only what is known, and `placeOf` is the only way from a change to a place in the data.
 */

/** A text of a card. The words for a flight, or beside another exercise, are apart: `variant` is « 1 », « 3 », or the name of that exercise. */
interface CardText {
  kind: 'card'
  field: string
  variant?: string
}
/** A piece of a radio message. `exercise`: the file of its texts. `line`: from 0. `ofFour`: the words of a wingman of four aircraft. */
interface MessageText {
  kind: 'message'
  exercise: string
  step: string
  line: number
  part: string
  ofFour?: true
}
export type Place = CardText | MessageText
/** `lesson`, `card`: where the instructor saw it. The card counts from 1, as on screen. */
export type Change = Place & {
  lesson: string
  card: number
  before: string
  /** Absent: only a comment. */
  after?: string
  comment?: string
}
export interface Review {
  format: typeof FORMAT
  version: typeof VERSION
  /** The version of the app that wrote the file. */
  app: string
  changes: Change[]
}

export const FORMAT = 'veaf-academy-relecture'
const VERSION = 1
export const LONGEST_TEXT = 1500
export const LONGEST_COMMENT = 1500
export const MOST_CHANGES = 5000
/** In characters: far more than an instructor writes, and nothing for the browser. */
export const LARGEST_FILE = 2_000_000

export const reviewOf = (app: string, changes: readonly Change[]): Review => ({ format: FORMAT, version: VERSION, app, changes: [...changes] })

// --- Reading a file --------------------------------------------------------------------------------

const NAME = /^[a-z0-9][a-z0-9-]{0,79}$/
const FIELD = /^(?:title|gist|doing|why|note|landmark|briefing|builds\.\d\.(?:name|example|parts\.\d{1,2}))$/
const PART = /^(?:elements\.\d{1,2}\.(?:choices\.\d{1,2}\.(?:then\.)?|or\.(?:\d{1,2}\.)?)?)?text$/
/** What nobody sees, such as the signs that turn a text around. */
const UNSEEN = /[\p{Cc}\p{Cf}\u2028\u2029]/gu

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isName = (x: unknown): x is string => typeof x === 'string' && NAME.test(x)
const isCount = (x: unknown, from: number): x is number => Number.isInteger(x) && (x as number) >= from && (x as number) < 1000

/** One line, as in the data. */
export const cleanText = (text: string) => text.replace(/\s+/g, ' ').replace(UNSEEN, '').trim()
export const cleanComment = (text: string) => text.replace(/\r\n?/g, '\n').split('\n').map((x) => x.replace(/\t/g, ' ').replace(UNSEEN, '').trimEnd()).join('\n').trim()
const isClean = (x: unknown): x is string => typeof x === 'string' && x !== '' && x.length <= LONGEST_TEXT && x.trim() === x && x.search(UNSEEN) < 0

function placeIn(x: Record<string, unknown>): Place | undefined {
  if (x.kind === 'card') {
    if (typeof x.field !== 'string' || !FIELD.test(x.field) || (x.variant !== undefined && !isName(x.variant))) return undefined
    return { kind: 'card', field: x.field, ...(x.variant !== undefined && { variant: x.variant }) }
  }
  if (x.kind !== 'message' || !isName(x.exercise) || !isName(x.step) || !isCount(x.line, 0) || typeof x.part !== 'string' || !PART.test(x.part)) return undefined
  if (x.ofFour !== undefined && x.ofFour !== true) return undefined
  return { kind: 'message', exercise: x.exercise, step: x.step, line: x.line, part: x.part, ...(x.ofFour && { ofFour: true }) }
}

/** Nothing: this is not a change that the app can have written. */
function changeIn(x: unknown): Change | undefined {
  if (!isObject(x)) return undefined
  const place = placeIn(x)
  const { lesson, card, before, after } = x
  if (!place || !isName(lesson) || !isCount(card, 1) || !isClean(before) || (after !== undefined && !isClean(after))) return undefined
  if (x.comment !== undefined && typeof x.comment !== 'string') return undefined
  const comment = cleanComment(x.comment ?? '')
  if (comment.length > LONGEST_COMMENT || (after === undefined && !comment) || after === before) return undefined
  if (after !== undefined && unknownIn(before, after)) return undefined
  return { ...place, lesson, card, before, ...(after !== undefined && { after }), ...(comment && { comment }) }
}

export type Unreadable = 'notReview' | 'newer' | 'tooLarge'
/** `skipped`: how many changes are not written as the app writes them. */
export function readReview(text: string): { review: Review; skipped: number } | { error: Unreadable } {
  if (text.length > LARGEST_FILE) return { error: 'tooLarge' }
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    return { error: 'notReview' }
  }
  if (!isObject(file) || file.format !== FORMAT || typeof file.version !== 'number' || !Array.isArray(file.changes)) return { error: 'notReview' }
  if (file.version !== VERSION) return { error: 'newer' }
  if (file.changes.length > MOST_CHANGES) return { error: 'tooLarge' }
  const changes = new Map<string, Change>()
  for (const change of file.changes.flatMap((x) => changeIn(x) ?? [])) changes.set(keyOf(change), change)
  const app = typeof file.app === 'string' && /^[\w.?-]{1,40}$/.test(file.app) ? file.app : '?'
  return { review: reviewOf(app, [...changes.values()]), skipped: file.changes.length - changes.size }
}

// --- Where a text is -------------------------------------------------------------------------------

export type Path = readonly (string | number)[]
/** `file`: the name of a lesson, or of the texts of an exercise. It is only a name: whoever opens a file looks for it among the ones that exist. */
export interface Where {
  kind: Place['kind']
  file: string
  path: Path
}
export function placeOf(x: Change): Where {
  if (x.kind === 'message') return { kind: 'message', file: x.exercise, path: [x.ofFour ? 'ofFour' : 'steps', x.step, 'radio', x.line, ...x.part.split('.')] }
  const inside = x.field === 'landmark' || x.field === 'briefing' ? [x.field, 'value'] : x.field.split('.')
  const variant = x.variant === undefined ? [] : [/^\d$/.test(x.variant) ? 'withWingmen' : 'inExercise', x.variant]
  return { kind: 'card', file: x.lesson, path: ['pauses', x.card - 1, ...variant, ...inside] }
}
/** Two changes of the same text have the same key. A message has the same one from every lesson. */
export const keyOf = (x: Change): string => {
  const { kind, file, path } = placeOf(x)
  return [kind, file, ...path].join('/')
}

/** The text that is there in the data. Nothing: there is none any more. */
export function textAt(data: unknown, path: Path): string | undefined {
  let here = data
  for (const key of path) {
    if (typeof here !== 'object' || here === null || !Object.hasOwn(here, key)) return undefined
    here = (here as Record<string | number, unknown>)[key]
  }
  return typeof here === 'string' ? here : undefined
}

// --- The values that the app writes in a text --------------------------------------------------------

/** `{runway}`, or `[flaps: et les volets]`: only for some aircraft. */
const VALUES = /\{([\w.]+)\}/g
const CONDITIONS = /\[(!?\w+):([^[\]]*)\]/g
const namesIn = (text: string, sign: RegExp) => [...text.matchAll(sign)].map((x) => x[1]!)

/** What a changed text asks of the app and the old one did not: the app may have nothing to write there. Nothing: all is well. */
export function unknownIn(before: string, after: string): string | undefined {
  const value = namesIn(after, VALUES).find((x) => !namesIn(before, VALUES).includes(x))
  if (value) return `{${value}}`
  const condition = namesIn(after, CONDITIONS).find((x) => !namesIn(before, CONDITIONS).includes(x))
  if (condition) return `[${condition}: …]`
  return /[{}[\]]/.exec(after.replace(CONDITIONS, '$2').replace(VALUES, ''))?.[0]
}

/** For the instructor: `{07}` in place of `{runway}`, and « si volets » in place of `flaps`. */
export interface Words {
  value: (name: string) => string
  condition: (name: string) => string
}
const plain = (text: string) => text.replace(/\s/g, ' ')
export const toWrite = (raw: string, words: Words): string =>
  raw.replace(CONDITIONS, (_, name: string, text: string) => `[${words.condition(name)}:${text}]`).replace(VALUES, (_, name: string) => `{${plain(words.value(name))}}`)

/** The way back, from what the instructor has written. What is not known stays as it is: `unknownIn` finds it. */
export function fromWritten(before: string, written: string, words: Words): string {
  const left = namesIn(before, VALUES)
  const conditions = [...new Set(namesIn(before, CONDITIONS))]
  return cleanText(written)
    .replace(/\{([^{}]*)\}/g, (all, said: string) => {
      const same = (x: string) => plain(words.value(x)).toLowerCase() === said.trim().toLowerCase()
      // Two values may be the same words: each one in its turn.
      const at = left.findIndex(same)
      const name = at >= 0 ? left.splice(at, 1)[0]! : namesIn(before, VALUES).find(same)
      return name ? `{${name}}` : all
    })
    .replace(/\[([^:[\]]*):([^[\]]*)\]/g, (all, said: string, text: string) => {
      const name = conditions.find((x) => words.condition(x).toLowerCase() === said.trim().toLowerCase())
      return name ? `[${name}:${text}]` : all
    })
}
