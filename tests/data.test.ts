import { describe, expect, it } from 'vitest'
import { aircraft, airfields, callsigns, radio, exercises, exerciseTexts, maps, sources } from '../src/data'
import { aircraftSchema, airfieldSchema, callsignsSchema, exerciseSchema, exerciseTextsSchema, mapSchema, radioSchema, sourcesSchema } from '../src/data/schema'
import { everyFlight, loadScenario, type Scenario } from '../src/exercise/scenario'
import { allRefs } from '../src/exercise/refs'

/** The place in the circuit has its own values, known when it is said. */
const allTexts = (s: Scenario) => s.fill(JSON.stringify(s.texts), { number: '2', ahead: 'Ninja', other: 'Bengal', where: 'en base', otherRunway: '25', leg: 'base', said: 'Négatif.', labels: '« négatif »', label: 'négatif', before: 'Bengal', turn: '', from: '', by: '', point: '', minutes: '', last: '4', numbers: '3, 4', who: 'Bengal', what: 'finale 25', place: 'base' })

describe('data files', () => {
  it('have the expected shape', () => {
    sourcesSchema.parse(sources)
    callsignsSchema.parse(callsigns)
    radioSchema.parse(radio)
    Object.values(aircraft).forEach((x) => aircraftSchema.parse(x))
    Object.values(airfields).forEach((x) => airfieldSchema.parse(x))
    Object.values(maps).forEach((x) => mapSchema.parse(x))
    Object.values(exercises).forEach((x) => exerciseSchema.parse(x))
    Object.values(exerciseTexts).forEach((x) => exerciseTextsSchema.parse(x))
  })
  it('are named after their id', () => {
    for (const files of [aircraft, airfields, exercises]) {
      for (const [name, content] of Object.entries(files)) expect((content as { id: string }).id).toBe(name)
    }
  })
})

describe.each(Object.keys(exercises))('exercise %s', (id) => {
  const s = loadScenario(id)

  it('has one right answer per step, and a duration for each mistake', () => {
    for (const step of s.exercise.steps) {
      expect(step.options.filter((o) => o.correct), step.id).toHaveLength(1)
      for (const o of step.options) expect(o.correct ? o.showForS === undefined : o.showForS! > 0, `${step.id}/${o.id}`).toBe(true)
    }
  })
  it('has a text for each step and each option, and none left over', () => {
    expect(Object.keys(s.texts.steps)).toEqual(s.exercise.steps.map((x) => x.id))
    for (const step of s.exercise.steps) {
      const texts = s.texts.steps[step.id]!
      expect(Object.keys(texts.options).sort()).toEqual(step.options.map((o) => o.id).sort())
      expect(Boolean(texts.radio), step.id).toBe(Boolean(step.radioAt))
      // Nothing to say there, or only when another aircraft has the place.
      const usual = texts.radio?.some((x) => x.who !== 'pilot' || !x.optional)
      if (!texts.radio) expect(texts.silence, step.id).toBeDefined()
      if (usual) expect(texts.silence, step.id).toBeUndefined()
    }
  })
  it('has a window for each message of the pilot, and a clearance for each step that needs one', () => {
    for (const step of s.exercise.steps) {
      const texts = s.texts.steps[step.id]!
      expect(step.calls?.length ?? 0, step.id).toBe((texts.radio ?? []).filter((x) => x.who === 'pilot').length)
      expect(Boolean(texts.noClearance), step.id).toBe(Boolean(step.needsClearance))
      const from = step.needsClearance?.from
      if (from) expect(s.texts.steps[from]?.radio?.some((x) => x.who === 'tower'), step.id).toBe(true)
    }
  })
  it('fills every placeholder', () => {
    expect(allTexts(s)).not.toMatch(/\{[a-zA-Z.]+\}/)
  })
  it('can be flown with each aircraft it accepts', () => {
    for (const plane of s.exercise.aircraft) expect(aircraft).toHaveProperty(plane)
    for (const flight of everyFlight(id)) expect(allTexts(flight)).not.toMatch(/\{[a-zA-Z.]+\}/)
  })
  it('only quotes known sources', () => {
    const refs = allRefs(s)
    expect(refs.length).toBeGreaterThan(20)
    for (const { ref } of refs) if ('source' in ref) expect(Object.keys(sources)).toContain(ref.source)
  })
})
