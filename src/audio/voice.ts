import { soundName, type Sound } from './lines'

/** Browsers keep the sentences for 30 days. Another number, and they ask again: change it when the voice changes. */
const VERSION = 2
/** Without an answer after this, the sound that the app already has is played. */
const LONGEST_MS = 2000
/** The service is away or too slow: the next sentences do not wait for it. */
const PAUSE_MS = 30_000

/** Where the service says a sentence. It gets the names of the pieces, never words: it only says what is in `sentences.json`. `as`: the wingman whose voice it is. */
export function voiceAddress(sound: Sound, effect: boolean): string {
  const { parts, joints = [] } = 'parts' in sound ? sound : { parts: [sound] }
  const names = parts.map((x, i) => (i ? (joints[i - 1] ?? '-') : '') + soundName(x)).join('')
  return `voice/${effect ? 'radio' : 'clean'}/${names}.mp3?v=${VERSION}${sound.wing ? `&as=${sound.wing}` : ''}`
}

let pausedUntil = 0

/** The whole sentence, said on demand by the service of `voice/`. Undefined when it cannot. */
export async function askVoice(sound: Sound, effect: boolean): Promise<ArrayBuffer | undefined> {
  if (Date.now() < pausedUntil) return undefined
  try {
    const answer = await fetch(import.meta.env.BASE_URL + voiceAddress(sound, effect), { signal: AbortSignal.timeout(LONGEST_MS) })
    if (answer.ok && answer.headers.get('content-type')?.startsWith('audio/')) return await answer.arrayBuffer()
    // It works, but not for this sentence: it does not know it, or it has too much to do.
    if (answer.status === 404 || answer.status === 503) return undefined
  } catch {
    // No answer in time.
  }
  pausedUntil = Date.now() + PAUSE_MS
  return undefined
}

/** For the tests: as in a page that has just been opened. */
export const forgetPause = () => { pausedUntil = 0 }
