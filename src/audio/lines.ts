import type { RadioLine } from '../data/schema'
import { sentence, type Scenario } from '../exercise/scenario'

export interface SpokenLine {
  who: 'pilot' | 'tower'
  /** The words on screen. */
  text: string
  /** The same words, written for the synthetic voice: spoken callsign, station, digits, pause inside the wind. */
  spoken: string
}

const digits = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf']
const digitByDigit = (number: string) => [...number].map((d) => digits[Number(d)]).join(' ')

/** Runways and directions are said digit by digit. A comma keeps the two numbers of the wind apart. */
const spell = (text: string) =>
  text
    .replace(/(?<=piste )\d\d/gi, digitByDigit)
    .replace(/\d{3}(?= degrés)/g, digitByDigit)
    .replace(/degrés (?=\d)/, 'degrés, ')

export function spokenLine(s: Scenario, line: RadioLine): SpokenLine {
  const text = s.interpolate(line.who === 'tower' ? line.text : sentence(line))
  const { short, spoken } = s.exercise.callsign.value
  const { station, stationSpoken = station } = s.airfield
  return { who: line.who, text, spoken: spell(text.replaceAll(short, spoken).replaceAll(station, stationSpoken)) }
}

export const allSpokenLines = (s: Scenario): SpokenLine[] =>
  Object.values(s.texts.steps).flatMap((step) => (step.radio ?? []).map((line) => spokenLine(s, line)))

/**
 * Name of the sound of a line. It depends on the words: change the words, and the test that looks
 * for the files fails until the sounds are made again.
 */
export function soundName(line: SpokenLine): string {
  // FNV-1a on the UTF-8 bytes, 2 × 32 bits.
  const bytes = new TextEncoder().encode(`${line.who}|${line.spoken}`)
  const hash = (seed: number) => {
    let h = seed
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0
    return h.toString(16).padStart(8, '0')
  }
  return hash(0x811c9dc5) + hash(0x01234567)
}

export const soundFile = (line: SpokenLine, effect: boolean) => `${soundName(line)}-${effect ? 'radio' : 'clean'}.mp3`
