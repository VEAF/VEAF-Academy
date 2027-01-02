import { aircraft, callsigns } from '../data'
import { reachable } from '../exercise/route'
import type { PilotLine, RadioLine } from '../data/schema'
import { alsoRight, labels, rightMessages } from '../exercise/live'
import { waitLabels, waitLegs, waitSentence } from '../exercise/waiting'
import { asUnseen, everywhere } from '../exercise/direction'
import { everyBriefingSaid } from '../exercise/follow'
import { everyBriefing } from '../exercise/lesson'
import { callsignOf, memberOf, otherNames, planeNames, runwayNumber, sentence, everyQnhOf, everyWindOf, windText, type Scenario } from '../exercise/scenario'
import { everyCall } from '../exercise/traffic'
import { everyHelicopterCall } from '../exercise/helicopter'
import { everyDepartingCall } from '../exercise/departing'
import { everyFlownCall } from '../exercise/flown'
import { everyLanderCall } from '../exercise/lander'
import { everyKeptPlace } from '../exercise/spacing'
import { everyHandoverCall, everyWingCall } from '../exercise/wingmen'
import { afterwards, replyLabels, replySentences, visitorCalls } from '../exercise/slips'
import { everyQuestion, everyShortAnswer } from '../exercise/questions'
import { turnNumbers, turnText, withTurn } from '../exercise/turn'
import takeGroups from './takes.json'

export interface SpokenLine {
  /** `other`: the pilot of another aircraft. */
  who: 'pilot' | 'tower' | 'other'
  /** The words on screen. */
  text: string
  /** The same words, written for the synthetic voice: spoken callsign, station, digits. */
  spoken: string
  /** A piece of a sentence, that the app puts together with others: a label, or what is around a callsign. See `PART`. */
  part?: true
}

/** What is between two pieces: a comma, only a space, or a full stop. */
export type Joint = '-' | '_' | '~'

/** A sentence with its own sound, or one put together from pieces. `joints`: what comes before each piece but the first. */
export type Sound = (SpokenLine | { parts: SpokenLine[]; joints?: Joint[] }) & {
  /** The place in their flight of the wingman who says it: 2, 3 or 4. The voice on demand gives a voice to some of them. */
  wing?: number
}

/**
 * How the pieces of a composed sentence are put together, in seconds. Each sound has `margin` before and
 * after the voice: silence, or the background noise of the radio. Two voices are `gap` apart, and one
 * margin fades into the other meanwhile, so the noise never stops.
 */
export const PART = { margin: 0.2, gap: 0.12 }
/** The two clicks of the microphone, on their own: a label has none. */
export const CLICKS = { press: 'ptt-press-radio.mp3', release: 'ptt-release-radio.mp3' }

const digits = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf']
const upToFifteen = [...digits, 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze']
const digitByDigit = (number: string) => [...number].map((d) => digits[Number(d)]).join(' ')

/** Runways, headings and directions are said digit by digit, except the runways with another use in `known`. */
const spell = (text: string, runways: string[], known: Record<string, string> = {}) =>
  text
    .replace(new RegExp(`\\b(?:${runways.join('|')})\\b`, 'g'), (x) => known[x] ?? x.replace(/\d+/, digitByDigit))
    // A frequency: « un trois quatre décimale zéro ».
    .replace(/\b\d{3}(?= décimale)|(?<=décimale )\d+\b/g, digitByDigit)
    .replace(/\d{3}(?= degrés)|(?<=\bcap )\d{3}\b/g, digitByDigit)
    // « 8 nœuds » is a sound of its own: at the start of one, the voice reads a number in figures badly.
    .replace(/\b\d+(?= nœuds)/g, (n) => upToFifteen[Number(n)] ?? n)
    // « à 4 minutes »
    .replace(/\b(\d+) (?=minutes?\b)/g, (_, n: string) => `${n === '1' ? 'une' : (digits[Number(n)] ?? 'dix')} `)
    // « 1 100 ft »
    .replace(/(\d)\s(?=\d{3}\b)/g, '$1')
    .replace(/\sft\b/g, ' pieds')

/** For every exercise and every voice. « QNH » is in one word: letter by letter, the voice often says « ande » or « éne ». Read as in French, « break » loses its end, and « main » after it is said in English. « dix » loses its end before a word in « d »: « A dix dégageant ». « November » loses its end too. « Magic » is said as in English (asked by the VEAF). A level is said in words. « Uniform 1 » runs together: with a comma, a speech recogniser hears the « 1 » each time. */
const SAID_EVERYWHERE = { QNH: 'cuhènache', '\\bbreak\\b': 'brèque', '\\bdix (?=d)': 'disse ', November: 'Novemmbeur', Magic: 'Madjik', FL100: 'niveau cent', '\\b(Uniform|Victor) 1\\b': '$1, 1' }

const typesSpoken = Object.fromEntries(Object.values(aircraft).flatMap(({ radioName }) => (radioName ? [[radioName.value.short, radioName.value.spoken]] : [])))

/** The words of a role, written for the voice. */
function spokenText(s: Scenario, who: SpokenLine['who'], text: string): SpokenLine {
  const { callsign } = s.exercise
  const { station, stationSpoken = station } = s.airfield
  // What the voice would read badly: names first, then the words of this exercise.
  const said = Object.entries({
    ...(callsign !== 'chosen' && { [callsign.value.short]: callsign.value.spoken }),
    // Any type: the one of the pilot, and the one that they see.
    ...typesSpoken,
    [station]: stationSpoken,
    ...SAID_EVERYWHERE,
    ...s.exercise.spoken,
  }).reduce((all, [written, heard]) => all.replace(new RegExp(written, 'gi'), typeof heard === 'string' ? heard : heard[who === 'tower' ? 'tower' : 'pilot']), text)
  return { who, text, spoken: spell(said, runwaysOf(s), s.airfield.runwaysSpoken?.value) }
}

/** Every name of a runway in the messages. The pilot may leave out the side of a parallel one: the number alone comes last. */
const runwaysOf = (s: Scenario) => [s.runway, s.otherRunway, ...(s.parallel ? [s.parallel.runway, runwayNumber(s.runway)] : [])]

/** A piece is said like a short sentence. The same words share one sound, capital letter or not. */
const spokenPart = (s: Scenario, who: SpokenLine['who'], text: string): SpokenLine => {
  const said = partsOf.get(s) ?? new Map<string, SpokenLine>()
  partsOf.set(s, said)
  const key = `${who} ${text}`
  const line = said.get(key) ?? { ...spokenText(s, who, text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith('?') ? '' : '.')), part: true as const }
  said.set(key, line)
  return line
}
/** Already written for the voice: the same piece is in many sentences of a flight. */
const partsOf = new WeakMap<Scenario, Map<string, SpokenLine>>()

const { names, members } = callsigns.value
/** A callsign is one sound, « Archer leader » as well as « Archer »: between two sounds, one would hear a pause. */
const callsignPart = (who: SpokenLine['who'], callsign: string): SpokenLine => {
  const [name, member] = callsign.split(' ')
  const spoken = [names.find((x) => x.short === name)!, ...members.filter((x) => x.short === member)].map((x) => x.spoken).join(' ')
  return { who, text: callsign, spoken: `${spoken}.`, part: true }
}
const chosenCallsign = new RegExp(`\\b((?:${names.map((x) => x.short).join('|')})(?: (?:${members.map((x) => x.short).join('|')}))?)\\b`)

/** The place in the circuit is a piece of its own, and so is what follows a direction, a reporting point, a number of minutes or « négatif »: each one goes with many others. The wind is cut in two, its direction and its speed. The QNH is a piece of its own: each number is another one. */
const CUTS = /(, (?=numéro \d|vent \d|QNH \d)|(?<=QNH \d{4}), |(?<=vent \d{3} degrés) |(?<=négatif), |(?<=nord|sud|est|ouest|au point [^,]+|installations|\d nœuds), )/

const jointOf = (between: string): Joint => (between.includes('.') ? '~' : between.includes(',') ? '-' : '_')

/** The pieces of a text: the callsigns, and what is said around them. Each one with what was before it. */
function cutWithJoints(s: Scenario, who: SpokenLine['who'], text: string): { line: SpokenLine; joint: Joint }[] {
  const pieces: { line: SpokenLine; joint: Joint }[] = []
  let between = ''
  // The callsigns are captured, so they stay in the list: words, callsign, words... The same for what is between two cuts.
  text.split(chosenCallsign).forEach((piece, i) => {
    if (i % 2) {
      pieces.push({ line: callsignPart(who, piece), joint: jointOf(between) })
      between = ''
      return
    }
    piece.split(CUTS).forEach((x, n) => {
      const [, before, words, after] = n % 2 ? ['', x, '', ''] : /^([\s,.]*)(.*?)([\s,.]*)$/s.exec(x)!
      between += before
      if (!words) return
      pieces.push({ line: spokenPart(s, who, words), joint: jointOf(between) })
      between = after!
    })
  })
  return pieces
}
const cut = (s: Scenario, who: SpokenLine['who'], text: string): SpokenLine[] => cutWithJoints(s, who, text).map((x) => x.line)
const joined = (pieces: ReturnType<typeof cutWithJoints>): Sound => ({ parts: pieces.map((x) => x.line), joints: pieces.slice(1).map((x) => x.joint) })

/** « Archer 2 » is a wingman. « Archer » and « Archer leader » are not. */
const wingOf = (callsign = ''): number => members.findIndex((x) => x.short === callsign.split(' ')[1]) + 1

/** What is heard for a sentence on screen. With a callsign that the pilot chooses, it is put together from pieces. `callsign`: who talks. */
export function soundOf(s: Scenario, { who, text, callsign }: Pick<SpokenLine, 'who' | 'text'> & { callsign?: string }): Sound {
  const sound = s.exercise.callsign === 'chosen' && chosenCallsign.test(text) ? joined(cutWithJoints(s, who, text)) : spokenText(s, who, text)
  const wing = who === 'other' ? wingOf(callsign) : 0
  return wing > 1 ? { ...sound, wing } : sound
}

/** The same, for a sentence made of labels. */
export const soundOfLabels = (s: Scenario, labels: string[]): Sound =>
  // A comma between two labels.
  joined(labels.flatMap((x) => cutWithJoints(s, 'pilot', x).map((piece, i) => (i ? piece : { ...piece, joint: '-' as const }))))

/** The words on screen. `intent`: what the pilot announces, for a message that lets them choose. `null`: nothing. `turn`: their place. */
export const lineText = (s: Scenario, line: RadioLine, intent?: string | null, turn?: string): Pick<SpokenLine, 'who' | 'text'> =>
  ({ who: line.who, text: withTurn(s.interpolate(line.who === 'pilot' ? sentence(line, intent) : line.text), turn) })

/** What the pilot answers to the others, and what they say about their mistakes. */
function slipSounds(s: Scenario): Sound[] {
  if (!s.texts.replies || !s.exercise.traffic) return []
  const other = callsignOf().short
  const said = [
    ...Object.values(visitorCalls).map((call) => call(s, other)),
    // Whoever comes from far away says what they fly: any type that may be drawn.
    ...s.exercise.traffic.value.aircraft.map((id) => visitorCalls.fromFar(s, other, aircraft[id])),
    afterwards.goAround(s, other), afterwards.hold(s, other),
    // The rest of the sentence is a call like the others.
    afterwards.correct(s, `${other}.`),
  ]
  const answers = [false, ...(s.wingmen ? [true] : [])]
  return [...answers.flatMap((alone) => replySentences(s, undefined, alone)).map(({ text }) => soundOf(s, { who: 'pilot', text })), ...answers.map((alone) => soundOfLabels(s, replyLabels(s, undefined, alone))), ...said.map((text) => soundOf(s, { who: 'other', text }))]
}

/** To say that the pilot waits, for every leg. */
function waitSounds(s: Scenario, { waiting, ...line }: PilotLine): Sound[] {
  if (!waiting) return []
  const mine = { ...line, waiting }
  return [...waitLegs.map((leg) => soundOf(s, { who: 'pilot', text: waitSentence(s, mine, leg).text })), soundOfLabels(s, waitLabels(s, mine))]
}

/** The steps of those who never come back from a mission, nor go to the AWACS: only the pilot does. */
const usualSteps = (s: Scenario) => {
  const { mission, handover, steps } = s.exercise
  const tunes = new Set(steps.filter((x) => x.options.some((o) => o.orders.some((y) => y.do === 'tune'))).map((x) => x.id))
  const withAwacs = [mission?.value.step, handover?.value.step, handover?.value.call, handover?.value.back]
  return reachable({ ...s, handover: undefined, exercise: { ...s.exercise, mission: undefined, handover: undefined } }).filter((id) => !withAwacs.includes(id) && !tunes.has(id))
}

/** What the last wingman hears: the leader, in the voice of another pilot, and all those that the leader hears. */
function ledSounds(s: Scenario, leads: Scenario): Sound[] {
  const mine = usualSteps(leads).flatMap((id) => leads.texts.steps[id]!.radio ?? []).flatMap((x) => (x.who === 'pilot' ? everywhere(leads, x).flatMap((line) => [line, asUnseen(line)]) : []))
  // Only one number of minutes is in the sentence: the others are among the traps.
  const minutes = mine.flatMap((x) => x.traps).filter((x) => /\d minutes?\b/.test(x.text))
  return [
    // The tower and the aircraft around say the same as in the leader's own exercise, which has their sounds.
    ...everyWingCall(leads).map((x) => soundOf(leads, x)),
    ...mine.flatMap((line) => rightMessages(leads, line)).map(({ text }) => soundOf(leads, { who: 'other', text })),
    ...[...minutes.map((x) => x.text), ...everyQnhOf(leads).map((x) => `QNH ${x}`)].map((text): Sound => ({ parts: cut(leads, 'other', leads.interpolate(text)) })),
    ...(leads.texts.replies ? [false, true].flatMap((alone) => replySentences(leads, undefined, alone)).map(({ text }) => soundOf(leads, { who: 'other', text })) : []),
    ...everyBriefingSaid(s).map(({ text }) => soundOf(s, { who: 'other', text })),
    ...planeNames.flatMap((x) => [callsignPart('other', memberOf(x.short, 1)), ...[2, 4].map((n) => callsignPart('pilot', memberOf(x.short, n)))]),
  ]
}

/** What those who come and go say: the same right messages as the pilot, in the voice of another one. */
function movingSounds(s: Scenario): Sound[] {
  const types = s.exercise.traffic?.value
  if (!types?.movements || !types.aircraft.includes(s.aircraft.id)) return []
  return [
    ...[s.texts, ...(s.textsOnceSeen ? [s.textsOnceSeen] : [])].flatMap((x) => usualSteps(s).flatMap((id) => x.steps[id]!.radio ?? [])).flatMap((x) => (x.who === 'pilot' && !x.flight ? everywhere(s, x) : []))
      .flatMap((line) => rightMessages(s, line)).map(({ text }) => soundOf(s, { who: 'other', text })),
    ...otherNames.flatMap((x) => [1, 2, 3, 4].map((n) => callsignPart('other', memberOf(x.short, n)))),
  ]
}

/** Everything that is heard: right sentences, wrong ones, and labels. Each callsign that may be chosen is there. */
export function allSpokenLines(s: Scenario): SpokenLine[] {
  const sounds: Sound[] = [
    ...(s.leads ? ledSounds(s, s.leads) : [
      ...movingSounds(s),
      ...slipSounds(s),
      ...everyQuestion(s, [callsignOf().short]).map((x) => soundOf(s, x)),
      ...everyHelicopterCall(s, callsignOf().short).map((text) => soundOf(s, { who: 'other', text })),
      ...everyWingCall(s).map((x) => soundOf(s, x)),
      ...everyHandoverCall(s).map((x) => soundOf(s, x)),
      ...[...everyLanderCall(s), ...everyFlownCall(s), ...everyDepartingCall(s)].map((x) => soundOf(s, x)),
      ...[...everyCall(s), ...everyKeptPlace(s)].map((text) => soundOf(s, { who: 'other', text })),
    ]),
    ...everyBriefing(s).map((text) => soundOf(s, { who: 'pilot', text })),
    ...[s.texts, ...(s.textsOnceSeen ? [s.textsOnceSeen] : [])].flatMap((x) => reachable(s).map((id) => x.steps[id]!)).flatMap((step) =>
      (step.radio ?? []).flatMap((x): RadioLine[] => (x.who === 'pilot' ? everywhere(s, x) : [x])).flatMap((line) =>
        line.who !== 'pilot'
          ? [soundOf(s, lineText(s, line))]
          : [
              ...[...rightMessages(s, line), ...alsoRight(s, line)].map(({ text }) => soundOf(s, { who: 'pilot', text })),
              ...line.wrong.map((w) => soundOf(s, { who: 'pilot', text: s.interpolate(w.text) })),
              soundOfLabels(s, labels(s, line)),
              ...waitSounds(s, line),
              ...everyShortAnswer(s, line).map((text) => soundOf(s, { who: 'pilot', text })),
            ],
      ),
    ),
  ]
  const { callsign, traffic, flights, landsFirst } = s.exercise
  const tower = Object.values(s.texts.steps).some((step) => step.radio?.some((x) => x.who === 'tower'))
  return [
    ...everyWindOf(s).flatMap((x) => (['tower', 'pilot'] as const).flatMap((who) => cut(s, who, windText(x)))),
    ...everyQnhOf(s).flatMap((x) => (['tower', 'pilot'] as const).flatMap((who) => cut(s, who, `QNH ${x}`))),
    ...sounds.flatMap((x) => ('parts' in x ? x.parts : [x])),
    // The pilot is alone, leads a flight, or names another aircraft.
    ...(callsign === 'chosen' ? planeNames.flatMap((x) => [x.short, ...(flights ? [memberOf(x.short, 1)] : [])]).map((x) => callsignPart('pilot', x)) : []),
    ...(callsign === 'chosen' && tower ? planeNames.map((x) => callsignPart('tower', x.short)) : []),
    // Those of the others only: the pilot names them, and the tower talks to them.
    ...otherNames.flatMap((x) => [...(callsign === 'chosen' && s.texts.turn ? [callsignPart('pilot', x.short)] : []), ...(landsFirst ? [callsignPart('tower', x.short)] : [])]),
    ...(traffic || landsFirst ? names.map((x) => callsignPart('other', x.short)) : []),
    // The aircraft of any flight. The leader, once out of it for a break: somebody may ask what their message lacks.
    ...(callsign === 'chosen' && flights ? planeNames.flatMap((x) => [1, 2, 3, 4].flatMap((n) => (!tower ? (['other'] as const) : n === 1 ? (['tower'] as const) : (['other', 'tower'] as const)).map((who) => callsignPart(who, memberOf(x.short, n))))) : []),
    ...(traffic && s.texts.turn ? turnNumbers.flatMap((n) => (['pilot', 'other'] as const).flatMap((who) => [...cut(s, who, turnText(s, n, callsignOf().short)), ...cut(s, who, turnText(s, n))])) : []),
  ]
}

/**
 * Name of the sound of a line. It depends on the words: change the words, and the test that looks
 * for the files fails until the sounds are made again.
 */
export function soundName(line: SpokenLine): string {
  // FNV-1a on the UTF-8 bytes, 2 × 32 bits.
  const bytes = new TextEncoder().encode(`${line.who}|${line.part ? 'part|' : ''}${line.spoken}`)
  const hash = (seed: number) => {
    let h = seed
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0
    return h.toString(16).padStart(8, '0')
  }
  return hash(0x811c9dc5) + hash(0x01234567)
}

export const soundFile = (line: SpokenLine, effect: boolean) => `${soundName(line)}-${effect ? 'radio' : 'clean'}.mp3`

/** Which take of the voice each file is, when it is not the first one. */
const takes: Record<string, number> = Object.assign({}, ...takeGroups.map((x) => x.takes))
/** Where the browser finds it. Another take has another address: a browser that keeps the old one asks for the new one. */
export function soundAddress(line: SpokenLine, effect: boolean): string {
  const take = takes[soundName(line)]
  return `${soundFile(line, effect)}${take ? `?take=${take}` : ''}`
}
