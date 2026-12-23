import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allSpokenLines, CLICKS, soundFile } from '../src/audio/lines'
import { exercises } from '../src/data'
import { everyRunway, loadScenario } from '../src/exercise/scenario'

const wanted = Object.keys(exercises).flatMap(everyRunway).flatMap((s) =>
  allSpokenLines(s).flatMap((line) => [true, false].map((effect) => ({ text: line.text, file: soundFile(line, effect) }))),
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
  expect(spoken).toContain('mille cent cinquante pieds.')
})

it('has every announcement of both runways, written for the voice', () => {
  const spoken = everyRunway('auto-information').flatMap(allSpokenLines).map((line) => line.spoken)
  for (const runway of ['zéro sept', 'deux cinq']) {
    expect(spoken).toContain(`Kobouléti, Archer unité, finale ${runway}, pour un toucher.`)
    expect(spoken).toContain(`Kobouléti, Archer unité, finale ${runway}, pour un complet.`)
    expect(spoken).toContain(`Finale ${runway}.`)
  }
  expect(spoken).toContain('Kobouléti, Archer unité, un A dix au parking, bonjour.')
  expect(spoken.filter((text) => /\d(?!\d* pieds)|A-|airborne/i.test(text))).toEqual([])
})
