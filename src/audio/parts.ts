import { CLICKS, PART } from './lines'

/** One sound to put after another: how much of it is only a margin, on each side. */
interface Piece {
  file: string
  lead: number
  tail: number
}

/** When a piece plays. Times in seconds from the beginning. */
export interface Placed {
  start: number
  /** It takes over from the piece before, which fades out meanwhile. */
  fadeIn?: { at: number; for: number }
  fadeOut?: { at: number; for: number }
}

/** The labels, with a click of the microphone on both sides when they go through the radio. */
export function piecesOf(files: string[], effect: boolean): Piece[] {
  const { margin } = PART
  const pieces = files.map((file) => ({ file, lead: margin, tail: margin }))
  if (!effect) return pieces
  return [{ file: CLICKS.press, lead: 0, tail: margin }, ...pieces, { file: CLICKS.release, lead: margin, tail: 0 }]
}

/** Puts the voices `PART.gap` apart. `durations` are those of the whole sounds, margins included. */
export function place(pieces: Pick<Piece, 'lead' | 'tail'>[], durations: number[]): Placed[] {
  const { gap } = PART
  let voiceAt = pieces[0]?.lead ?? 0
  let fadeIn: Placed['fadeIn']
  return pieces.map(({ lead, tail }, i) => {
    const start = voiceAt - lead
    const voiceEnd = start + durations[i]! - tail
    const fadeOut = i < pieces.length - 1 ? { at: voiceEnd, for: gap } : undefined
    const placed = { start, fadeIn, fadeOut }
    voiceAt = voiceEnd + gap
    fadeIn = fadeOut
    return placed
  })
}

let context: AudioContext | undefined
/** Every sound goes through it. The volume of a page element would do nothing on an iPhone. */
let output: GainNode | undefined
let level = 1

/** The loudness that is heard does not follow the level of the sound: half of the way has to sound like half. */
export const levelOf = (percent: number) => (percent / 100) ** 2

/** From 10 to 100. At once, even during a sentence. */
export function setVolume(percent: number) {
  level = levelOf(percent)
  if (output) output.gain.value = level
}

async function opened(): Promise<{ audio: AudioContext; out: GainNode }> {
  context ??= new AudioContext()
  if (!output) {
    output = new GainNode(context, { gain: level })
    output.connect(context.destination)
  }
  await context.resume()
  return { audio: context, out: output }
}

/** Gives the sound of a page element the volume of the others. */
export async function throughVolume(element: HTMLAudioElement): Promise<void> {
  const { audio, out } = await opened()
  audio.createMediaElementSource(element).connect(out)
}
const decoded = new Map<string, Promise<AudioBuffer>>()

function load(audio: AudioContext, file: string): Promise<AudioBuffer> {
  const known = decoded.get(file)
  if (known) return known
  const buffer = fetch(`${import.meta.env.BASE_URL}audio/${file}`).then(async (answer) => {
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
    return audio.decodeAudioData(await answer.arrayBuffer())
  })
  // Another try later, if it failed.
  buffer.catch(() => decoded.delete(file))
  decoded.set(file, buffer)
  return buffer
}

/** Two noises that cross keep the same loudness when their powers, not their levels, add up to one. */
const rise = Float32Array.from({ length: 17 }, (_, i) => Math.sin((i / 16) * (Math.PI / 2)))
const fall = rise.toReversed()

/** A short tone, not a voice nor a click of the radio: somebody has talked while the time was fast. */
export async function playBeep(kind: Beep): Promise<void> {
  const { audio, out } = await opened()
  const { start, for: lasts, level } = BEEP
  const at = audio.currentTime + start
  const tone = new OscillatorNode(audio, { frequency: BEEP.hz[kind] })
  const gain = new GainNode(audio, { gain: 0 })
  // Up and down softly: a tone that starts at once makes a click.
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(level, at + 0.01)
  gain.gain.setValueAtTime(level, at + lasts - 0.02)
  gain.gain.linearRampToValueAtTime(0, at + lasts)
  tone.connect(gain).connect(out)
  tone.start(at)
  tone.stop(at + lasts)
  await new Promise<void>((resolve) => (tone.onended = () => resolve()))
}
/** On which frequency somebody talks: the low tone is for the one of the pilot's flight. */
export type Beep = 'common' | 'flight'
/** Seconds, and a level well under that of the voices. */
const BEEP = { start: 0.02, for: 0.12, hz: { common: 880, flight: 440 }, level: 0.12 }

/** Plays a whole sentence that has just been received. `onStart` receives what stops it. Resolves at its end. */
export async function playReceived(sound: ArrayBuffer, onStart: (stop: () => void) => void): Promise<void> {
  const { audio, out } = await opened()
  const source = new AudioBufferSourceNode(audio, { buffer: await audio.decodeAudioData(sound) })
  source.connect(out)
  source.start()
  onStart(() => source.stop())
  await new Promise<void>((resolve) => (source.onended = () => resolve()))
}

/** Plays labels as one sentence. `onStart` receives what stops it. Resolves at its end. */
export async function playParts(files: string[], effect: boolean, onStart: (stop: () => void) => void): Promise<void> {
  const { audio, out } = await opened()
  const pieces = piecesOf(files, effect)
  const buffers = await Promise.all(pieces.map(({ file }) => load(audio, file)))
  const zero = audio.currentTime + 0.05
  const nodes = place(pieces, buffers.map((x) => x.duration)).map(({ start, fadeIn, fadeOut }, i) => {
    const source = new AudioBufferSourceNode(audio, { buffer: buffers[i]! })
    const gain = new GainNode(audio, { gain: fadeIn ? 0 : 1 })
    if (fadeIn) gain.gain.setValueCurveAtTime(rise, zero + fadeIn.at, fadeIn.for)
    if (fadeOut) gain.gain.setValueCurveAtTime(fall, zero + fadeOut.at, fadeOut.for)
    source.connect(gain).connect(out)
    source.start(zero + start)
    return source
  })
  onStart(() => nodes.forEach((x) => x.stop()))
  await new Promise<void>((resolve) => (nodes.at(-1)!.onended = () => resolve()))
}
