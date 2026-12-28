import { soundName, type Sound } from '../src/audio/lines'
import sentences from '../src/audio/sentences.json'

const names = new Set(sentences.map((x) => x.name))

/** What the voice cannot say: the words of this sound that are not in the closed list. `audio.test.ts` checks the list itself. */
export const unlisted = (sound: Sound): string[] => ('parts' in sound ? sound.parts : [sound]).filter((x) => !names.has(soundName(x))).map((x) => x.text)
