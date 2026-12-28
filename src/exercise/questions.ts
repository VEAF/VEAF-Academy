/**
 * Nothing in the message of the pilot is wrong, but something is missing: the one who listens asks for it, and the flight goes on.
 * With a tower, it is the tower. Without one, another aircraft. The pilot says only what was missing, or the whole message again.
 */
import { questionKinds, type PilotLine, type QuestionKind } from '../data/schema'
import { asSeen, lineAt, MOST_CHOICES } from './direction'
import type { FlightState } from '../sim/flight'
import { compose, isAnswer, isMisplaced, labels, type Message } from './live'
import { whoDoes, whoIs } from './participants'
import { choicesOf, withoutChoice } from './route'
import { memberOf, othersOf, type Scenario } from './scenario'
import type { Detour } from './traffic'

/** What somebody asks the pilot after a message that lacks something. */
export interface Question {
  kind: QuestionKind
  who: 'tower' | 'other'
  callsign?: string
  text: string
  /** The part of the message that was missing. Several: the pilot has to say everything again. */
  roles: string[]
  /** What the message announced, when it is not what was missing. */
  intent?: string | null
}

type Element = PilotLine['elements'][number]
type Heard = readonly { who: string; callsign?: string }[]

const isName = (x: Element) => 'text' in x && (x.text === '{callsign}' || x.text === '{self}')
/** Every right way to say this part. */
const waysOf = (x: Element): { text: string; intent?: string }[] => ('text' in x ? [{ text: x.text }, ...othersOf(x).filter((o) => !o.why).map(({ text }) => ({ text }))] : x.choices)

/** The labels that this sentence is made of. Nothing: it says something else too. */
function partsOf(s: Scenario, line: PilotLine, text: string, empty: string[]): string[] | undefined {
  const known = [...new Set([...labels(s, line), ...empty])].toSorted((a, b) => b.length - a.length)
  const parts: string[] = []
  let rest = text.replace(/\.$/, '')
  while (rest) {
    const next = known.find((x) => rest.toLowerCase().startsWith(x.toLowerCase()) && /^(,|$)/.test(rest.slice(x.length)))
    if (!next) return undefined
    parts.push(next)
    rest = rest.slice(next.length).replace(/^, /, '')
  }
  return parts
}

/** Who asks: the tower for what it has to answer, or for a read-back. Without a tower, somebody who flies there. Nobody: nothing. */
function asker(s: Scenario, line: PilotLine, answered: boolean, log: Heard): Pick<Question, 'who' | 'callsign'> | undefined {
  if (s.exercise.controlled) return answered || isAnswer(s, line) ? { who: 'tower' } : undefined
  // The words between the aircraft of the same flight are for nobody else.
  if (!line.elements.some((x) => x.block === 'station')) return undefined
  const heard = log.findLast(({ who, callsign = '' }) => who === 'other' && callsign.split(' ')[0] !== s.callsign.short && whoIs(s, callsign) && whoIs(s, callsign)!.plan.does !== 'toParking')
  const callsign = whoDoes(s, 'laps')?.callsign.short ?? heard?.callsign
  return callsign ? { who: 'other', callsign } : undefined
}

function kindOf(s: Scenario, line: PilotLine, lacking: Element[]): QuestionKind | undefined {
  const [first, ...more] = lacking
  if (!first) return undefined
  if (!more.length && isName(first)) return 'callsign'
  if (isAnswer(s, line)) return 'readBack'
  if (more.length || !first.block || first.block === 'station' || first.block === 'self') return undefined
  if ('asks' in first && first.asks) return first.asks === 'nothing' ? undefined : first.asks
  return first.block === 'situation' ? 'position' : 'intentions'
}

/** `raw`: the line of the data. `answered`: the tower talks right after it. Nothing: nobody asks, and the message is only wrong. */
export function questionAbout(s: Scenario, raw: PilotLine, now: { flight: FlightState; detours: readonly Detour[]; log: Heard; answered: boolean }, message: Message): Question | undefined {
  const { questions } = s.texts
  if (!questions || !message.problems || s.leads || raw.flight || raw.optional || raw.unlessSaid) return undefined
  const line = lineAt(s, asSeen(s, raw, now.flight, now.detours), now.flight, message.text, message.begun)
  const said = message.parts ?? partsOf(s, line, message.text, questions.empty)
  const parts = said?.filter((x) => !questions.empty.includes(x))
  const problems = parts && compose(s, line, parts).problems
  if (!problems?.missing.length || isMisplaced(s, line, parts!)) return undefined
  const lacking = line.elements.filter((x) => problems.missing.includes(x.role))
  // Any other reason is about something wrong.
  const reasons = lacking.flatMap((x) => ('needed' in x && x.needed ? [s.interpolate(x.needed)] : []))
  if (problems.whys.some((x) => !reasons.includes(x))) return undefined
  const kind = kindOf(s, line, lacking)
  const asked = kind && questions[kind]
  const by = asked && asker(s, line, now.answered, now.log)
  if (!by) return undefined
  const alone = line.elements.some((x) => 'text' in x && x.text === '{self}')
  const announced = choicesOf(line).find((x) => parts!.includes(s.interpolate(x.text)))
  return {
    kind, ...by, roles: problems.missing,
    text: s.fill(asked.value, { callsign: alone ? memberOf(s.callsign.short, 1) : s.callsign.short, other: by.callsign ?? '' }),
    intent: announced?.intent ?? withoutChoice(line),
  }
}

/**
 * In a mock exam, the tower does not stay silent after a wrong message, and does not say what is wrong. After a wrong read-back it
 * gives its own message again, like a controller. `answered`: as above. `heard`: what the tower said last.
 */
export function askAgain(s: Scenario, line: PilotLine, answered: boolean, heard?: string): Question | undefined {
  const again = s.texts.questions?.again
  if (!again || !s.exercise.controlled || s.leads || line.flight || line.optional || line.unlessSaid || !(answered || isAnswer(s, line))) return undefined
  const wrong = isAnswer(s, line) && heard ? s.texts.questions?.wrongReadBack : undefined
  return { kind: 'again', who: 'tower', roles: [], text: wrong ? s.fill(wrong.value, { said: heard! }) : s.fill(again.value, { callsign: s.callsign.short }) }
}

/** In a mock exam, after a call that came too early: where to call again. It says no more than the pilot did, so only for the right call: see `tooEarly`. */
export function callBack(s: Scenario, step: string): string | undefined {
  const place = s.texts.steps[step]?.callBack
  const phrase = s.texts.questions?.callBack
  return place && phrase && s.exercise.controlled && !s.leads ? s.fill(phrase.value, { callsign: s.callsign.short, place: s.interpolate(place) }) : undefined
}

/**
 * In a mock exam, what the tower says to a message that comes too early. The place to call again would tell the next message to a
 * pilot who said something else, and it is past for who reads back an order not given yet: these are only asked to say again.
 */
export function tooEarly(s: Scenario, step: string, nth: number, right: boolean): string | undefined {
  const place = callBack(s, step)
  const first = s.texts.steps[step]?.radio?.findIndex((x) => x.who === 'pilot') === nth
  const again = s.texts.questions?.again
  return place && !(first && right) ? again && s.fill(again.value, { callsign: s.callsign.short }) : place
}

/** Only what was missing, with the callsign of the pilot. A read-back, or a wrong message, is said again in full: nothing. `line`: as it is now. */
export function shortAnswers(s: Scenario, line: PilotLine, { kind, who, roles, intent }: Question): Message[] {
  const name = line.elements.find(isName)
  if (kind === 'readBack' || kind === 'again' || !name || !('text' in name)) return []
  const mine = s.interpolate(name.text)
  if (kind === 'callsign') return [{ text: `${mine}.`, parts: [mine], intent }]
  return line.elements.filter((x) => roles.includes(x.role)).flatMap(waysOf).map((way): Message => {
    const label = s.interpolate(way.text)
    // To the tower, the callsign ends the answer.
    const parts = who === 'tower' ? [label, mine] : [mine, label]
    const text = parts.join(', ')
    return { text: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, parts, intent: way.intent ?? intent }
  })
}

/** What the pilot chooses from: what was missing, other parts of the message, wrong words, then the whole message. Nothing: the usual list. */
export function answersToChoose(s: Scenario, line: PilotLine, question: Question, whole: readonly Message[]): Message[] | undefined {
  const right = shortAnswers(s, line, question)
  if (!right.length) return undefined
  const name = line.elements.find(isName)
  const mine = s.interpolate(name && 'text' in name ? name.text : '{callsign}')
  const others = line.elements.filter((x) => x !== name && x.block !== 'station' && !question.roles.includes(x.role) && !('anywhere' in x && x.anywhere)).map((x) => waysOf(x)[0]!.text)
  const wrong = [...others.slice(0, 2), ...line.traps.slice(0, 2).map((x) => x.text)].map((x) => s.interpolate(x))
    .map((x) => compose(s, line, question.kind === 'callsign' ? [x] : question.who === 'tower' ? [x, mine] : [mine, x]))
  return [...right, ...wrong.filter((x) => x.problems && !right.some((y) => y.text === x.text)), ...whole].slice(0, MOST_CHOICES)
}

/** The short answer that the pilot gives, whatever the order. Nothing: their words are judged like the whole message. */
export function answerTo(s: Scenario, raw: PilotLine, question: Question, now: { flight: FlightState; detours: readonly Detour[] }, message: Message): Message | undefined {
  const line = lineAt(s, asSeen(s, raw, now.flight, now.detours), now.flight, message.text, message.begun)
  const same = (x: Message) => x.text === message.text || (message.parts && x.parts!.length === message.parts.length && x.parts!.every((part) => message.parts!.includes(part)))
  const right = shortAnswers(s, line, question).find(same)
  return right && { ...right, text: message.text }
}

/** Every short answer that this message may need, for the sounds. */
export function everyShortAnswer(s: Scenario, line: PilotLine): string[] {
  if (!s.texts.questions || s.leads || line.flight || line.optional || line.unlessSaid) return []
  const who = s.exercise.controlled ? 'tower' : 'other'
  return line.elements.flatMap((x) => {
    const kind = kindOf(s, line, [x])
    return kind ? shortAnswers(s, line, { kind, who, text: '', roles: [x.role] }).map(({ text }) => text) : []
  })
}

/** Everything that may be asked in this exercise, for the sounds. */
export function everyQuestion(s: Scenario, callsigns: readonly string[]): Pick<Question, 'who' | 'text'>[] {
  const { questions } = s.texts
  if (!questions || (!s.exercise.controlled && !s.exercise.traffic)) return []
  const names = [s.callsign.short, ...(s.exercise.flights ? [memberOf(s.callsign.short, 1)] : [])]
  const who = s.exercise.controlled ? 'tower' : 'other'
  const back = [...new Set(s.exercise.steps.flatMap(({ id }) => callBack(s, id) ?? []))].map((text) => ({ who: 'tower', text }) as const)
  return questionKinds.flatMap((kind) => questions[kind] ?? []).flatMap(({ value }) => names.flatMap((callsign) =>
    (who === 'tower' ? [''] : callsigns).map((other) => ({ who, text: s.fill(value, { callsign, other }) }) as const))).concat(back)
}
