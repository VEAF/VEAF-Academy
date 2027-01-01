import { describe, expect, it } from 'vitest'
import { aircraft, sources } from '../src/data'
import { lessonRefs } from '../src/exercise/lesson'
import { allRefs } from '../src/exercise/refs'
import { exerciseIds, loadScenario } from '../src/exercise/scenario'
import { sourceGroups } from '../src/exercise/sourceList'
import { ui } from '../src/ui'

const groups = sourceGroups()
const listed = groups.flatMap((x) => [...x.toValidate, ...x.sourced]).map((x) => JSON.stringify([x.about, x.ref]))

describe('the list of the sources', () => {
  it('has every element of every flight, once', () => {
    const wanted = exerciseIds.flatMap((id) => [...allRefs(loadScenario(id)), ...lessonRefs(id)]).map((x) => JSON.stringify([x.about, x.ref]))
    expect(new Set(listed).size).toBe(listed.length)
    expect(wanted.filter((x) => !listed.includes(x))).toEqual([])
  })
  it('has the values of every aircraft, not only the first one', () => {
    for (const { name } of Object.values(aircraft)) {
      const group = groups.find((x) => x.title.endsWith(`: ${name}`))!
      expect(group.toValidate.length + group.sourced.length, name).toBeGreaterThan(10)
    }
  })
  it('uses every document that the page shows', () => {
    const used = new Set(groups.flatMap((x) => x.sourced.map((r) => r.ref.source)))
    expect(Object.keys(sources).filter((x) => !used.has(x))).toEqual([])
  })
})

describe('the credits', () => {
  it('have a secure link each', () => {
    for (const { url } of ui.creditsList) expect(url).toMatch(/^https:\/\//)
  })
})
