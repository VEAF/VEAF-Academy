import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allSpokenLines, CLICKS, soundFile } from '../src/audio/lines'
import { exercises } from '../src/data'
import { loadScenario } from '../src/exercise/scenario'

const wanted = Object.keys(exercises).flatMap((id) =>
  allSpokenLines(loadScenario(id)).flatMap((line) => [true, false].map((effect) => ({ text: line.text, file: soundFile(line, effect) }))),
)

describe('sounds', () => {
  // Fails after a change of text? Run `uv run tools/audio/make_audio.py`.
  it.each(wanted)('$file: $text', ({ file }) => {
    expect(existsSync(`public/audio/${file}`)).toBe(true)
  })
  it('has no file left over', () => {
    const files = readdirSync('public/audio').filter((f) => f.endsWith('.mp3'))
    expect(files.sort()).toEqual([...new Set([...wanted.map((w) => w.file), ...Object.values(CLICKS)])].sort())
  })
})

it('says runways and directions digit by digit, also at the start of a sentence', () => {
  const spoken = allSpokenLines(loadScenario('tour-de-piste')).map((line) => line.spoken)
  expect(spoken).toContain("Piste zéro sept, j'atterris, Foxtrot Bravo X-ray.")
  expect(spoken).toContain('Foxtrot Bravo X-ray, piste zéro sept, autorisé atterrissage, vent zéro sept zéro degrés, 8 nœuds.')
  expect(spoken.filter((text) => /piste \d/i.test(text))).toEqual([])
  expect(spoken).toContain('1100 pieds.')
})
