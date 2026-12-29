import type { Exercise, ExerciseTexts } from './schema'

type Step = { id: string; like?: string }
type Steps = Step[] | Record<string, object>
export type WithBase = { base?: string; steps: Steps }

const byId = (steps: Steps): Record<string, object> => (Array.isArray(steps) ? Object.fromEntries(steps.map((x) => [x.id, x])) : steps)

const dropped = (x: object): object => Object.fromEntries(Object.entries(x).filter(([, y]) => y !== null))

/**
 * A file may begin with another one, its `base`: it only says what is different. In a step, by its name, what is
 * there takes the place of what the base says. The other steps are the ones of the base. `null`: the base has it, this file does not.
 * A step that the base does not have is a whole one, with its options: it comes after the others. `like`: it is the same as this
 * other step of the base, and only says what is different.
 */
export function withBases<T>(files: Record<string, unknown>): Record<string, T> {
  return Object.fromEntries(Object.entries(files as Record<string, WithBase>).map(([name, file]) => {
    if (!file.base) return [name, file as T]
    const { base, steps: given, ...rest } = file
    const from = files[base] as WithBase | undefined
    if (!from) throw new Error(`No file ${base}, the base of ${name}`)
    const changed = Object.fromEntries(Object.entries(byId(given)).map(([id, step]) => {
      const { like, ...own } = step as Partial<Step>
      if (like && !byId(from.steps)[like]) throw new Error(`No step ${like} in ${base}, the base of ${name}`)
      return [id, like ? { ...byId(from.steps)[like], ...(Array.isArray(from.steps) && { id }), ...own } : step]
    }))
    const unknown = Object.keys(changed).find((id) => !byId(from.steps)[id] && !('options' in changed[id]!))
    if (unknown) throw new Error(`No step ${unknown} in ${base}, the base of ${name}`)
    const all = Object.entries(byId(from.steps)).map(([id, step]) => [id, dropped({ ...step, ...changed[id] })] as const)
    all.push(...Object.entries(changed).filter(([id]) => !byId(from.steps)[id]))
    const own = dropped({ ...from, ...rest })
    return [name, { ...own, steps: Array.isArray(from.steps) ? all.map(([, x]) => x) : Object.fromEntries(all) } as T]
  }))
}

/**
 * The exercise of the last wingman says which one the leader flies (`follows`). It takes everything from it but the steps: the
 * rules that replace one step by another are the ones of the leader, and the wingman does not need them. The leader always
 * knows the runway: finding it is not the work of a wingman.
 */
export function withLeaders(files: Record<string, Exercise>): Record<string, Exercise> {
  return Object.fromEntries(Object.entries(files).map(([name, own]) => {
    if (!own.follows) return [name, own]
    const lead = files[own.follows]
    if (!lead?.flights || !lead.arrival || !own.arrival) throw new Error(`${name} needs an exercise that a leader flies: ${own.follows}`)
    const { points } = lead.arrival.value
    const tower = points?.tower && { ...points.tower, wait: { ...points.tower.wait, instead: {} }, ...(points.tower.taken && { taken: { ...points.tower.taken, instead: {} } }) }
    return [name, {
      ...lead, ...own,
      arrival: { ...lead.arrival, value: { ...lead.arrival.value, ...own.arrival.value, noWeather: 0, ...(points && { points: { ...points, instead: {}, ...(tower && { tower }) } }) } },
      flights: { ...lead.flights, value: { wingmen: lead.flights.value.wingmen, offsetM: lead.flights.value.offsetM, instead: {} } },
      ...(lead.landsFirst && { landsFirst: { ...lead.landsFirst, value: { ...lead.landsFirst.value, instead: {} } } }),
    }]
  }))
}

/** The same for the texts: only what is about the airfield and the flight. */
export const textsWithLeaders = (files: Record<string, ExerciseTexts>, exercises: Record<string, Exercise>): Record<string, ExerciseTexts> =>
  Object.fromEntries(Object.entries(files).map(([name, own]) => {
    const lead = files[exercises[name]?.follows ?? '']
    return [name, lead ? { ...own, wingmen: { ...lead.wingmen!, ...own.wingmen } } : own]
  }))
