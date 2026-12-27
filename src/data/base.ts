type Step = { id: string }
type Steps = Step[] | Record<string, object>
export type WithBase = { base?: string; steps: Steps }

const byId = (steps: Steps): Record<string, object> => (Array.isArray(steps) ? Object.fromEntries(steps.map((x) => [x.id, x])) : steps)

/**
 * A file may begin with another one, its `base`: it only says what is different. In a step, by its name, what is
 * there takes the place of what the base says. The other steps are the ones of the base. `null`: the base has it, this file does not.
 */
export function withBases<T>(files: Record<string, unknown>): Record<string, T> {
  return Object.fromEntries(Object.entries(files as Record<string, WithBase>).map(([name, file]) => {
    if (!file.base) return [name, file as T]
    const { base, steps, ...rest } = file
    const from = files[base] as WithBase | undefined
    if (!from) throw new Error(`No file ${base}, the base of ${name}`)
    const changed = byId(steps)
    const unknown = Object.keys(changed).find((id) => !byId(from.steps)[id])
    if (unknown) throw new Error(`No step ${unknown} in ${base}, the base of ${name}`)
    const all = Object.entries(byId(from.steps)).map(([id, step]) => [id, { ...step, ...changed[id] }] as const)
    const own = Object.fromEntries(Object.entries({ ...from, ...rest }).filter(([, x]) => x !== null))
    return [name, { ...own, steps: Array.isArray(from.steps) ? all.map(([, x]) => x) : Object.fromEntries(all) } as T]
  }))
}
