import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allSpokenLines, CLICKS, soundAddress, soundFile, soundOf, soundOfLabels, type Sound } from '../src/audio/lines'
import takes from '../src/audio/takes.json'
import { callsigns, exercises } from '../src/data'
import { directions } from '../src/exercise/arrival'
import { offeredAt } from '../src/exercise/direction'
import { dueIntent, lineNow, lineOver, readyToTalk, reply, rightMessage, speak, startLive, tickLive } from '../src/exercise/live'
import { replyName, replySentences, rightReply } from '../src/exercise/slips'
import { turnNow } from '../src/exercise/traffic'
import { everyFlight, everyRunway, loadScenario, newFlight, startState, wingmenCounts } from '../src/exercise/scenario'
import type { PilotLine } from '../src/data/schema'

/** The text of each file. Most of them serve in many flights: once is enough. */
const wanted = new Map<string, string>()
// One flight after the other: with the sentences of all of them at once, there is not enough memory.
for (const id of Object.keys(exercises)) for (const s of everyFlight(id)) for (const line of allSpokenLines(s)) for (const effect of [true, false]) wanted.set(soundFile(line, effect), line.text)

describe('sounds', () => {
  // Fails after a change of text? Run `uv run tools/audio/make_audio.py`.
  it('has a file for everything that may be heard', () => {
    expect(wanted.size).toBeGreaterThan(400)
    expect([...wanted].filter(([file]) => !existsSync(`public/audio/${file}`))).toEqual([])
  })
  // The voice would leave out the end of « break », and say « main » as in English.
  it('never writes « break » as it is for the voice', () => {
    const spoken = Object.keys(exercises).flatMap((id) => allSpokenLines(loadScenario(id))).map((x) => x.spoken).filter((x) => /br(eak|èque)/i.test(x))
    expect(spoken.length).toBeGreaterThan(10)
    expect(spoken.filter((x) => /break/i.test(x))).toEqual([])
    expect(spoken).toContain('brèque.')
  })
  it('has another address for each take of the voice, so that no browser keeps the old one', () => {
    const chosen = new Map(takes.flatMap((x) => Object.entries(x.takes)))
    for (const line of Object.keys(exercises).flatMap((id) => allSpokenLines(loadScenario(id)))) for (const effect of [true, false]) {
      const file = soundFile(line, effect)
      const take = chosen.get(file.split('-')[0]!)
      expect(soundAddress(line, effect)).toBe(take ? `${file}?take=${take}` : file)
    }
    // No take for a sound that is no longer used.
    expect([...chosen.keys()].filter((name) => !wanted.has(`${name}-radio.mp3`))).toEqual([])
  })
  it('has no file left over', () => {
    const files = readdirSync('public/audio').filter((f) => f.endsWith('.mp3'))
    expect(files.sort()).toEqual([...wanted.keys(), ...Object.values(CLICKS)].sort())
  })
})

describe('the sentences of any flight, whatever is drawn', () => {
  let state = 1
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]!
  const flights = Array.from({ length: 60 }, (_, i) =>
    newFlight('auto-information', random, { start: i % 2 ? 'arrival' : 'parking', from: 'any', traffic: 'any', slips: true, points: i % 3 === 0, callsign: { name: pick(callsigns.value.names).short } }))
  // A few at a time: each one flies the other aircraft in its own weather, and that takes time on a slow machine.
  it.each([0, 15, 30, 45])('have their sounds, from flight %i', (first) => {
    for (const s of flights.slice(first, first + 15)) expect(allSpokenLines(s).filter((line) => !wanted.has(soundFile(line, true))).map((line) => line.text)).toEqual([])
  })
})

describe('the minutes to the airfield', () => {
  it.each(wingmenCounts)('have their sounds, from every direction, with %i wingmen', (wingmen) => {
    for (const { conditions } of everyRunway('auto-information')) for (const from of directions) {
      const s = loadScenario('auto-information', conditions, { start: 'arrival', from, weatherKnown: true, others: [], wingmen, callsign: { name: 'Archer' } })
      const line = offeredAt(s, s.texts.steps.arrival!.radio![0] as PilotLine, startState(s))
      const { text } = rightMessage(s, line, wingmen ? 'break' : 'downwind')
      expect(text).toContain('à 3 minutes de')
      for (const minutes of ['2 minutes', '3 minutes', '4 minutes']) {
        const sound = soundOf(s, { who: 'pilot', text: text.replace('3 minutes', minutes) })
        for (const part of 'parts' in sound ? sound.parts : [sound]) expect(wanted.has(soundFile(part, true)), part.text).toBe(true)
      }
    }
  })
})

/** What the interface plays, in flights where the others make mistakes, and where the pilot answers them well or badly. */
it('has the sound of every sentence really said in flight', () => {
  const callsign = (name: string) => ({ short: `${name}`, spoken: name })
  const said = new Map<string, string[]>()
  for (const weather of everyRunway('auto-information')) for (const start of ['parking', 'arrival'] as const) {
    for (const when of ['takeoff', 'landing', 'holding', 'laps'] as const) for (const answers of ['right', 'wrong', 'none'] as const) {
      if (when === 'takeoff' && start === 'arrival') continue
      const s = loadScenario('auto-information', weather.conditions, {
        start, from: 'south', weatherKnown: true, others: when === 'laps' || when === 'holding' ? [{ callsign: callsign('Bengal'), before: { call: 2, s: { right: 15, wrong: 60, none: 100 }[answers] } }] : [],
        slips: { calls: [{ runway: false, turn: true }, { runway: true, turn: false }, { runway: false, turn: false }], ...(when !== 'laps' && { visitor: { callsign: callsign('Nitro'), when } }) },
        helicopter: { callsign: callsign('Blade'), t: 30, offDeg: 0 }, callsign: { name: 'Archer' },
      })
      let touches = 0
      let x = startLive(s)
      while (x.phase === 'flying' && x.flight.t < 1500) {
        if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
        else if (x.slip && !x.slip.tried && answers !== 'none') x = reply(s, x, answers === 'right' ? rightReply(s, x.slip, x.flight) : replySentences(s, replyName(s, x.log)).at(-1)!)
        else if (readyToTalk(s, x)) {
          const line = lineNow(s, x)
          x = speak(s, x, x.lineIndex, rightMessage(s, line, dueIntent(s, x) ?? (touches++ < 3 ? 'touch' : 'stop'), turnNow(s, line, x.flight, x.detours)))
        } else x = tickLive(s, x)
      }
      for (const { who, text, parts } of x.log) {
        const sound = parts ? soundOfLabels(s, parts) : soundOf(s, { who, text })
        const missing = ('parts' in sound ? sound.parts : [sound]).filter((line) => !wanted.has(soundFile(line, true)))
        said.set(`${who}: ${text}`, missing.map((line) => line.text))
      }
    }
  }
  const all = [...said.keys()]
  // The kinds of sentences that this test is for.
  for (const kind of [/^other: .*numéro 2 derrière Archer/, /^pilot: .*numéro 2 derrière Bengal/, /^other: Correction/, /^other: .*je remets les gaz/, /^pilot: Négatif \w+, Archer/, /^other: .*un Huey au/, /^other: .*360 de retardement/, /^pilot: .*360 de retardement/]) {
    expect(all.some((x) => kind.test(x)), String(kind)).toBe(true)
  }
  expect([...said].filter(([, missing]) => missing.length)).toEqual([])
}, 60_000)

it('says runways and directions digit by digit, also at the start of a sentence', () => {
  const spoken = allSpokenLines(loadScenario('tour-de-piste')).map((line) => line.spoken)
  expect(spoken).toContain("Piste zéro sept, j'atterris.")
  expect(spoken).toEqual(expect.arrayContaining(['Piste zéro sept, autorisé atterrissage.', 'Vent zéro sept zéro degrés.', 'huit nœuds.']))
  expect(spoken.filter((text) => /piste \d/i.test(text))).toEqual([])
  expect(spoken).toContain('mille cent cinquante pieds.')
})

it('writes QNH for the voice in every exercise, and leaves the words on screen', () => {
  for (const id of ['tour-de-piste', 'tour-kobuleti']) {
    const lines = everyRunway(id).flatMap(allSpokenLines)
    expect(lines.filter((line) => line.text.includes('QNH')).map((line) => line.spoken)).not.toHaveLength(0)
    expect(lines.filter((line) => line.text.includes('QNH') && !line.spoken.includes('cuhènache'))).toEqual([])
    expect(lines.filter((line) => /QNH|\d nœuds/.test(line.spoken))).toEqual([])
  }
})

it('has every announcement of both runways, written for the voice', () => {
  const spoken = everyRunway('auto-information').flatMap(allSpokenLines).map((line) => line.spoken)
  for (const runway of ['zéro sept', 'vingt-cinq']) {
    expect(spoken).toContain(`Finale ${runway}, pour un toucher.`)
    expect(spoken).toContain(`Finale ${runway}, pour un complet.`)
    expect(spoken).toContain(`Finale ${runway}.`)
  }
  expect(spoken).toContain('Un A dix au parking, bonjour.')
  expect(spoken).toContain('Vent arrière main gauche piste vingt-cinq, pour un toucher.')
  // With a tower too.
  for (const id of ['auto-information', 'tour-de-piste', 'tour-kobuleti']) {
    const all = everyRunway(id).flatMap(allSpokenLines).map((line) => line.spoken)
    expect(all.filter((text) => /deux cinq(?! zéro degrés)/i.test(text))).toEqual([])
    expect(all.filter((text) => /piste vingt-cinq/i.test(text))).not.toHaveLength(0)
  }
  expect(spoken.filter((text) => /\d(?!\d* pieds)|A-|airborne/i.test(text))).toEqual([])
})

describe('a callsign that the pilot chooses', () => {
  const heard = (sound: Sound) => ('parts' in sound ? sound.parts.map((x) => x.spoken) : sound.spoken)
  const as = (name: string) => loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [], callsign: { name } })
  const s = as('Bengal')

  it('has its own sounds, and the words around it are said in one go', () => {
    expect(heard(soundOf(s, { who: 'pilot', text: 'Kobuleti, Bengal, finale 07, pour un toucher.' }))).toEqual(['Kobouléti.', 'Bengale.', 'Finale zéro sept, pour un toucher.'])
    expect(heard(soundOf(s, { who: 'pilot', text: 'Bengal, je décolle.' }))).toEqual(['Bengale.', 'Je décolle.'])
    expect(heard(soundOfLabels(s, ['finale 07', 'Bengal']))).toEqual(['Finale zéro sept.', 'Bengale.'])
  })
  it('leaves the other sentences whole', () => {
    expect(heard(soundOf(s, { who: 'pilot', text: 'Kobuleti, un A-10 au parking, bonjour.' }))).toBe('Kobouléti, un A dix au parking, bonjour.')
  })
  it('is said by the tower too', () => {
    expect(heard(soundOf(loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [], callsign: { name: 'Bengal' } }), { who: 'tower', text: 'Bengal, rappelez finale piste 07.' }))).toEqual(['Bengale.', 'Rappelez finale piste zéro sept.'])
  })
  it.each(['auto-information', 'tour-de-piste'])('adds no other sound: each one needs the same files (%s)', (id) => {
    const files = (name: string) => new Set(allSpokenLines(loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], callsign: { name } })).map((line) => soundFile(line, true)))
    expect(files('Bengal')).toEqual(files('Ninja'))
  })
})
