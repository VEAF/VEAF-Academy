import { aircraft, exerciseTexts, lexicon } from '../data'
import { format, ui } from '../ui'
import { lessonRefs } from './lesson'
import { aircraftRefs, allRefs, type NamedRef } from './refs'
import { exerciseIds, loadScenario } from './scenario'

type Entry<K extends 'source' | 'toValidate'> = { about: string; ref: Extract<NamedRef['ref'], Record<K, string>> }
export interface SourceGroup {
  title: string
  toValidate: Entry<'toValidate'>[]
  sourced: Entry<'source'>[]
}

const keyOf = ({ about, ref }: NamedRef) => JSON.stringify([about, ref])

/**
 * Everything the app says or uses, with where it comes from. Each element is there once: what several flights share comes
 * first, then each flight, then each aircraft, then the lexicon. Never the weather of the flight in progress: the sentences are those of
 * the first runway.
 */
export function sourceGroups(): SourceGroup[] {
  const planes = Object.values(aircraft).map((a) => ({ title: format(ui.sourcesAircraft, { name: a.name }), refs: aircraftRefs(a) }))
  const ofPlanes = new Set(planes.flatMap((x) => x.refs.map(keyOf)))
  const flights = exerciseIds.map((id) => ({ title: exerciseTexts[id]!.title, refs: [...allRefs(loadScenario(id)), ...lessonRefs(id)].filter((x) => !ofPlanes.has(keyOf(x))) }))
  const times = new Map<string, number>()
  for (const { refs } of flights) for (const key of new Set(refs.map(keyOf))) times.set(key, (times.get(key) ?? 0) + 1)
  const isShared = (x: NamedRef) => times.get(keyOf(x))! > 1
  return [
    { title: ui.sourcesShared, refs: flights.flatMap((x) => x.refs.filter(isShared)) },
    ...flights.map(({ title, refs }) => ({ title, refs: refs.filter((x) => !isShared(x)) })),
    ...planes,
    { title: ui.lexicon.title, refs: lexicon.groups.flatMap((x) => x.entries.map(({ term, ref }) => ({ about: term, ref }))) },
  ].map(({ title, refs }) => {
    const once = [...new Map(refs.map((x) => [keyOf(x), x])).values()]
    return {
      title,
      toValidate: once.flatMap(({ about, ref }) => ('toValidate' in ref ? [{ about, ref }] : [])),
      sourced: once.flatMap(({ about, ref }) => ('source' in ref ? [{ about, ref }] : [])),
    }
  })
}
