import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { soundFile, soundOf, type Sound } from '../src/audio/lines'
import sentences from '../src/audio/sentences.json'
import HomeView from '../src/components/HomeView.vue'
import ListeningView from '../src/components/ListeningView.vue'
import { useChoices, type Plan } from '../src/components/useChoices'
import { useUnsaved } from '../src/components/useStored'
import { airfields } from '../src/data'
import { isFlying, placeNames, placesHeard, rightOnes, runwayNumbers, silenceBefore, type Place } from '../src/exercise/listening'
import { callsignOf, otherNames, runwayNumber } from '../src/exercise/scenario'
import type { Said } from '../src/exercise/session'
import { drawListening, frequencies, listeningFields } from '../src/scenario/listening'
import { ui } from '../src/ui'

/** Only to listen: every frequency, and what the app asks about it. */

const NUMBERS = [1, 2, 3, 4]
const all = frequencies.flatMap((x) => NUMBERS.map((n) => ({ name: `${x.exercise} ${n}`, ...drawListening(x, n) })))
const page = (view: Parameters<typeof createSSRApp>[0], props: Record<string, unknown>) => renderToString(createSSRApp(view, props)).then((x) => x.replaceAll('&#39;', "'"))

describe('what the pilot hears', () => {
  it('covers each airfield, with and without a controller', () => {
    expect(listeningFields.toSorted()).toEqual(Object.keys(airfields).toSorted())
    for (const airfield of listeningFields) expect(frequencies.filter((x) => x.airfield === airfield).map((x) => x.controlled).toSorted()).toEqual([false, true])
    for (const { scenario } of all) expect(listeningFields).toContain(scenario.airfield.id)
  })
  it('is the same with the same number', () => {
    const [x] = frequencies
    expect(drawListening(x!, 1).excerpt).toEqual(all[0]!.excerpt)
  })
  it('is in the closed list of the sentences, and never talks to the pilot', () => {
    const files = new Set(sentences.map((x) => `${x.name}-radio.mp3`))
    const known = (x: Sound) => ('parts' in x ? x.parts : [x]).every((y) => files.has(soundFile(y, true)))
    for (const { name, scenario, excerpt } of all) for (const said of excerpt.heard) {
      expect(known(soundOf(scenario, said)), `${name}: ${said.text}`).toBe(true)
      expect(said.who, name).not.toBe('pilot')
      // An aircraft says its own name, and the tower says the one of whom it talks to.
      const names = said.who === 'other' ? [said.callsign!.split(' ')[0]!] : excerpt.places.map((x) => x.callsign)
      expect(names.some((x) => said.text.includes(x)), `${name}: ${said.text}`).toBe(true)
    }
  })
  it('gives its own name to each one with a tower, even one that no pilot may choose', () => {
    const invented = new Set(otherNames.map((x) => x.short).filter((x) => callsignOf({ name: x }).short !== x))
    const said = all.filter((x) => x.scenario.exercise.controlled).flatMap((x) => x.excerpt.heard).filter((x) => x.who === 'other' && invented.has(x.callsign!))
    expect(said.length).toBeGreaterThan(0)
    for (const x of said) expect(x.text).toContain(x.callsign)
  })
  it('never makes the pilot wait for long', () => {
    for (const { excerpt: { heard } } of all) for (const i of heard.keys()) {
      expect(silenceBefore(heard, i)).toBeGreaterThan(0)
      expect(silenceBefore(heard, i)).toBeLessThanOrEqual(8)
    }
  })
})

describe('the answers', () => {
  it('are in the words, and true on the chart', () => {
    for (const { name, scenario, excerpt } of all) {
      const { runway, runwayBy, flying, places, others, heard } = excerpt
      expect(runway, name).toBe(runwayNumber(scenario.runway))
      expect(runwayNumbers(scenario), name).toContain(runway)
      expect(runwayBy.text, name).toContain(runway)
      expect(heard, name).toContain(runwayBy)
      expect(flying, name).toBe(places.filter((x) => isFlying(x.place)).length)
      expect(flying, name).toBeGreaterThan(0)
      for (const { callsign, place, by } of places) {
        expect(heard, name).toContain(by)
        for (const x of others.filter((o) => o.callsign === callsign)) expect(x.flight.onGround, `${name}: ${callsign} ${place}`).toBe(place === 'ground')
      }
    }
  })
  it('are not always the same', () => {
    const seen = new Set(all.flatMap((x) => x.excerpt.places.map((y) => y.place)))
    expect(seen.size).toBeGreaterThan(5)
    expect(new Set(all.map((x) => x.excerpt.flying)).size).toBeGreaterThan(1)
  })
  it('are right one by one', () => {
    const { excerpt } = all[0]!
    const places = Object.fromEntries(excerpt.places.map((x) => [x.callsign, x.place])) as Record<string, Place>
    const good = { runway: excerpt.runway, flying: excerpt.flying, places }
    expect(rightOnes(excerpt, good)).toEqual({ runway: true, flying: true, places: excerpt.places.map(() => true) })
    const [first] = excerpt.places
    const other = placeNames.find((x) => x !== first!.place)!
    expect(rightOnes(excerpt, { ...good, flying: excerpt.flying + 1, places: { ...places, [first!.callsign]: other } })).toEqual({ runway: true, flying: false, places: excerpt.places.map((_, i) => i > 0) })
  })
  it('follow the last words of each one', () => {
    const { scenario: s } = all.find((x) => x.scenario.airfield.id === 'kobuleti' && !x.scenario.exercise.controlled)!
    const say = (text: string): Said => ({ who: 'other', callsign: 'Bengal', text: `Kobuleti, Bengal, ${text}.`, t: 0 })
    const placeAfter = (...texts: string[]) => placesHeard(s, texts.map(say))[0]!.place
    expect(placeAfter('aligné 25, je décolle')).toBeUndefined()
    expect(placeAfter('aligné 25, je décolle', 'airborne, je reste dans le circuit')).toBe('climb')
    expect(placeAfter('vent arrière main gauche piste 25, pour un complet', 'base main gauche piste 25')).toBe('base')
    expect(placeAfter('finale 25, pour un complet', 'piste dégagée')).toBe('ground')
    expect(placeAfter("je quitte la zone par l'ouest, je quitte la fréquence, au revoir")).toBe('left')
  })
})

describe('the pages', () => {
  const choices = () => useChoices({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'leader' }, useUnsaved)
  it('the home page only asks for a frequency', async () => {
    const mine = choices()
    mine.plan.value = 'listen'
    const html = await page(HomeView, { choices: mine })
    for (const x of [ui.listenOnly.which, ui.listenOnly.about, ui.start]) expect(html).toContain(x)
    for (const x of [ui.aid.legend, ui.flight.title]) expect(html).not.toContain(x)
  })
  it('the other plans are still there, and keep their own airfield', async () => {
    const mine = choices()
    for (const plan of ['lesson', 'own', 'free', 'listen'] as Plan[]) {
      mine.plan.value = plan
      expect(mine.plan.value).toBe(plan)
      expect(await page(HomeView, { choices: mine })).toContain(ui.plans.listen)
    }
    expect(mine.toHear.value).toEqual({})
    mine.heardField.value = 'batumi'
    mine.heardControl.value = 'no'
    expect(mine.toHear.value).toEqual({ airfield: 'batumi', controlled: false })
    expect(mine.airfield.value).toBe('kobuleti')
  })
  it('the exercise says that it is being made', async () => {
    expect(await page(ListeningView, { choice: {}, asking: false })).toContain(ui.listenOnly.preparing)
  })
  it('each place has a name', () => expect(Object.keys(ui.listenOnly.places)).toEqual([...placeNames]))
})
