import { writeFileSync } from 'node:fs'
import { allSpokenLines, PART, soundName } from '../../src/audio/lines'
import { exercises } from '../../src/data'
import { loadScenario } from '../../src/exercise/scenario'

/** Writes the list of sentences to synthesise as JSON, for make_audio.py. */
export default function main([output]: string[]) {
  if (!output) throw new Error('Usage: npm run audio:lines -- <output.json>')
  const lines = Object.keys(exercises).flatMap((id) => {
    const s = loadScenario(id)
    return allSpokenLines(s).map((l) => ({ name: soundName(l), who: l.who, spoken: l.spoken, mhz: s.airfield.towerMhz.value, ...(l.part && { margin: PART.margin }) }))
  })
  writeFileSync(output, JSON.stringify([...new Map(lines.map((l) => [l.name, l])).values()], null, 2))
}
