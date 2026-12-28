/** A scenario in words, for the pilot who reads it before they fly it. */
import { aircraft, airfields } from '../data'
import { format, ui } from '../ui'
import { isRandom, names, type Name, type Param, type ScenarioFile, type Values } from './format'

const texts = ui.scenario
/** Whatever the name of the choice, as in the choices of the home page. */
export function valueName(name: Name, value: unknown): string {
  const lists: { [N in Name]?: Record<string, string> } = {
    flight: texts.flights, wingmen: ui.flight.wing, role: ui.flight.roles, from: ui.flight.directions, others: ui.flight.others, together: texts.together,
    aircraft: Object.fromEntries(Object.values(aircraft).map((x) => [x.id, x.name])),
    airfield: Object.fromEntries(Object.values(airfields).map((x) => [x.id, x.name])),
  }
  const units: Partial<Record<Name, string>> = texts.units
  if (typeof value === 'boolean' && !lists[name]) return value ? texts.yes : texts.no
  return lists[name]?.[String(value)] ?? format(units[name] ?? '{x}', { x: name === 'windFromDeg' ? String(value).padStart(3, '0') : String(value) })
}

export function describeParam<N extends Name>(name: N, param: Param<Values[N]> | undefined): string {
  if (isRandom(param)) return texts.random
  if (typeof param !== 'object') return valueName(name, param)
  if ('among' in param) return format(texts.among, { values: param.among.map((x) => valueName(name, x)).join(', ') })
  const [min, max] = param.between as [number, number]
  return format(texts.between, { min: valueName(name, min), max: valueName(name, max) })
}

export interface Line {
  name: Name
  label: string
  value: string
}
/** What the scenario says, one line for each choice. What it leaves to chance is on a line of its own: see `drawnNames`. */
export const describe = (file: ScenarioFile): Line[] =>
  names.flatMap((name) => (isRandom(file[name]) ? [] : [{ name, label: texts.names[name], value: describeParam(name, file[name] as Param<Values[Name]>) }]))
/** What it leaves to chance, among these choices. The aircraft and the callsign, when it does not name them, are those of the pilot. */
export const drawnNames = (file: ScenarioFile, among: readonly Name[]): string[] =>
  among.filter((name) => isRandom(file[name]) && (file[name] !== undefined || (name !== 'aircraft' && name !== 'callsign'))).map((name) => texts.names[name])
