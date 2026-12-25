import type { RadioLine } from '../data/schema'
import { labels, rightMessages } from '../exercise/live'
import { sentence, type Scenario } from '../exercise/scenario'
import { everyCall } from '../exercise/traffic'

export interface SpokenLine {
  /** `other`: the pilot of another aircraft. */
  who: 'pilot' | 'tower' | 'other'
  /** The words on screen. */
  text: string
  /** The same words, written for the synthetic voice: spoken callsign, station, digits, pause inside the wind. */
  spoken: string
  /** A label: a piece of a sentence, that the app puts together with others. See `PART`. */
  part?: true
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
const digitByDigit = (number: string) => [...number].map((d) => digits[Number(d)]).join(' ')

/** Runways and directions are said digit by digit. A comma keeps the two numbers of the wind apart. */
const spell = (text: string, runways: string[]) =>
  text
    .replace(new RegExp(`\\b(?:${runways.join('|')})\\b`, 'g'), digitByDigit)
    .replace(/\d{3}(?= degrés)/g, digitByDigit)
    .replace(/degrés (?=\d)/, 'degrés, ')
    // « 1 100 ft »
    .replace(/(\d)\s(?=\d{3}\b)/g, '$1')
    .replace(/\sft\b/g, ' pieds')

/** A sentence as it is on screen. */
export function spokenText(s: Scenario, who: SpokenLine['who'], text: string): SpokenLine {
  const { callsign, traffic } = s.exercise
  const callsigns = Object.fromEntries([callsign.value, ...(traffic?.value.callsigns ?? [])].map((x) => [x.short, x.spoken]))
  const { station, stationSpoken = station } = s.airfield
  // What the voice would read badly: names first, then the words of this exercise.
  const said = Object.entries({ ...callsigns, [station]: stationSpoken, ...s.exercise.spoken })
    .reduce((all, [written, heard]) => all.replace(new RegExp(written, 'gi'), heard), text)
  return { who, text, spoken: spell(said, [s.runway, s.otherRunway]) }
}

/** `intent`: what the pilot announces, for a message that lets them choose. `null`: nothing. */
export const spokenLine = (s: Scenario, line: RadioLine, intent?: string | null): SpokenLine =>
  spokenText(s, line.who, s.interpolate(line.who === 'tower' ? line.text : sentence(line, intent)))

/** A label is said like a short sentence. The same words share one sound, capital letter or not. */
export const spokenPart = (s: Scenario, text: string): SpokenLine => ({
  ...spokenText(s, 'pilot', text.charAt(0).toUpperCase() + text.slice(1) + '.'), part: true,
})

/** Everything that is heard: right sentences, wrong ones, and labels. */
export const allSpokenLines = (s: Scenario): SpokenLine[] => [
  ...everyCall(s).map((text) => spokenText(s, 'other', text)),
  ...Object.values(s.texts.steps).flatMap((step) =>
    (step.radio ?? []).flatMap((line) => [
      ...(line.who === 'tower' ? [spokenLine(s, line)] : rightMessages(s, line).map((x) => spokenLine(s, line, x.intent))),
      ...(line.who === 'pilot' ? line.wrong.map((w) => spokenText(s, 'pilot', s.interpolate(w.text))) : []),
      ...(line.who === 'pilot' ? labels(s, line).map((text) => spokenPart(s, text)) : []),
    ]),
  ),
]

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
