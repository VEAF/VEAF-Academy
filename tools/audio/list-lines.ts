import { writeFileSync } from 'node:fs'
import { allSpokenLines, PART, soundName } from '../../src/audio/lines'
import words from '../../src/audio/words.json'
import { exercises } from '../../src/data'
import { everyFlight } from '../../src/exercise/scenario'
import { newWords } from './words'

export interface ListedLine {
  name: string
  who: string
  spoken: string
  mhz: number
  margin?: number
}

/** Every sentence that the app may say, and every piece of one. In the order of the words, so that a change is easy to read. */
export function everyLine(): ListedLine[] {
  const found = new Map<string, ListedLine>()
  // One flight after the other: the sentences of all of them at once take a lot of memory.
  for (const id of Object.keys(exercises)) for (const s of everyFlight(id)) for (const l of allSpokenLines(s)) {
    const name = soundName(l)
    found.set(name, { name, who: l.who, spoken: l.spoken, mhz: s.airfield.towerMhz.value, ...(l.part && { margin: PART.margin }) })
  }
  const key = (x: ListedLine) => `${x.who} ${x.spoken} ${x.name}`
  // Not `localeCompare`: its order depends on the machine.
  return [...found.values()].sort((a, b) => (key(a) < key(b) ? -1 : 1))
}

/** One sentence per line. */
export const written = (lines: ListedLine[]): string => `[\n${lines.map((x) => `  ${JSON.stringify(x)}`).join(',\n')}\n]\n`

/** Writes the closed list of the sentences, then says which words nobody has listened to. `make_audio.py` asks for its own copy. */
export default function main([output = 'src/audio/sentences.json']: string[]) {
  const lines = everyLine()
  writeFileSync(output, written(lines))
  const unheard = newWords(lines, words)
  console.log(`${lines.length} sentences and pieces in ${output}`)
  if (unheard.size) console.log(`Words to listen to, before they go in src/audio/words.json:\n${[...unheard].map(([word, line]) => `  ${word}: ${line.who}, « ${line.spoken} »`).join('\n')}`)
}
