import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { mostLabels, offeredAt } from '../src/exercise/direction'
import { alsoRight, compose, labels, sentences } from '../src/exercise/live'
import { loadScenario, startState, type Flight, type Scenario } from '../src/exercise/scenario'

const load = (wingmen: Flight['wingmen']): Scenario => loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [], wingmen })

describe.each([[0, 'je quitte'], [3, 'on quitte']] as const)('leaving the zone, %i wingmen', (wingmen, we) => {
  const s = load(wingmen)
  const here = (step: string) => offeredAt(s, s.texts.steps[(wingmen ? 'lead-' : '') + step]!.radio![0] as PilotLine, startState(s))
  const said = (line: PilotLine, ...parts: string[]) => compose(s, line, ['Kobuleti', 'Archer', ...parts])

  it('says « et la fréquence » at the exit point, and every other form is as right', () => {
    const line = here('to-exit')
    const at = labels(s, line)[2]!
    expect(sentences(s, line)[0]!.text).toBe(`Kobuleti, Archer, ${at}, ${we} la zone et la fréquence, au revoir.`)
    expect(alsoRight(s, line)).toHaveLength(2)
    for (const parts of [[`${we} la zone et la fréquence`], [`${we} la zone`, `${we} la fréquence`], [`${we} la fréquence`, `${we} la zone`]]) {
      const x = said(line, at, ...parts)
      expect([x.problems, x.advice], parts.join()).toEqual([undefined, undefined])
    }
  })
  it('has every form by a direction too, with it or without it', () => {
    const line = here('zone-exit')
    const zone = labels(s, line)[2]!
    const by = zone.replace(`${we} la zone `, '')
    expect(sentences(s, line).filter((x) => !x.problems).map((x) => x.text.replace('Kobuleti, Archer, ', ''))).toEqual([
      `${we} la zone ${by}, ${we} la fréquence, au revoir.`, `${we} la zone ${by} et la fréquence.`, `${we} la zone et la fréquence ${by}.`, `sortie de zone ${by}, ${we} la fréquence.`,
    ])
    for (const parts of [[zone, `${we} la fréquence`], [`${we} la fréquence`, zone], [`${we} la zone et la fréquence`]]) {
      const x = said(line, ...parts)
      expect([x.problems, x.advice], parts.join()).toEqual([undefined, undefined])
    }
  })
  it('is not complete without the frequency, and says nothing twice', () => {
    for (const step of ['to-exit', 'zone-exit']) {
      const line = here(step)
      const at = step === 'to-exit' ? [labels(s, line)[2]!] : []
      const zone = labels(s, line).find((x) => x.startsWith(`${we} la zone`) && !x.includes('fréquence'))!
      const both = `${we} la zone et la fréquence`
      expect(said(line, ...at, zone).problems).toMatchObject({ missing: ['Fréquence'], whys: [] })
      expect(said(line, ...at, `${we} la fréquence`).problems!.missing).toEqual(['Sortie'])
      expect(said(line, ...at, both, zone).problems!.whys, step).toEqual([expect.stringContaining('une seule des deux formes')])
      expect(said(line, ...at, both, `${we} la fréquence`).problems!.whys, step).toEqual([expect.stringContaining('une seule des deux formes')])
      expect(said(line, ...at).problems!.missing.length).toBeGreaterThan(0)
      // What is true and useless comes after the nine digits.
      expect(labels(s, line).length).toBeLessThanOrEqual(mostLabels(line))
      expect(sentences(s, line).length).toBeLessThanOrEqual(9)
    }
  })
})
