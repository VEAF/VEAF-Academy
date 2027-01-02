/** A scenario in words, for the pilot who reads it before they fly it. */
import { aircraft, airfields } from '../data'
import { visitorOf, type PlanFor } from '../exercise/participants'
import { format, ui } from '../ui'
import type { Drawn, WeatherName } from './draw'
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

/** A list of values in words, by spans: « de 030° à 110°, de 10 en 10 ». They come from the smallest to the largest. */
export function describeSpans(name: WeatherName, values: readonly number[]): string {
  const { span, step, one } = texts.editor.spans
  // The winds of some exercises are drawn from ten to ten, those of the others from one to one.
  const by = values.length > 1 && values.every((x) => x % 10 === values[0]! % 10) ? 10 : 1
  const spans: [number, number][] = []
  for (const x of values) {
    const last = spans.at(-1)
    if (last && x - last[1] <= by) last[1] = x
    else spans.push([x, x])
  }
  const said = spans.map(([min, max]) => format(min === max ? one : span, { min: valueName(name, min), max: valueName(name, max) })).join(', ')
  return by > 1 && spans.some(([min, max]) => max > min) ? format(step, { said, by }) : said
}

/** What somebody who comes and goes does, one thing after the other. */
function movement({ from, laps, then, wingmen }: PlanFor<'moves'> | PlanFor<'passes'>): Record<string, string> {
  const { moves } = texts.editor.drawn
  return { wing: wingmen ? format(moves.wing, { count: wingmen + 1 }) : '', begins: from ? moves.outside : moves.parking, laps: laps ? format(laps > 1 ? moves.laps : moves.oneLap, { count: laps }) : '', ends: moves[then] }
}

/** Everything about a drawn flight, for its author: a pilot would find the end of it in flight. */
export function describeDrawn({ kind, scenario: s }: Drawn): { title: string; lines: string[] } {
  const { drawn } = texts.editor
  // The last wingman hears the others from the flight of their leader.
  const from = s.others.length || !s.leads ? s : s.leads
  const visitor = visitorOf(from)
  const others = from.others.filter((x) => x.plan.does !== 'visits' || x === visitor).map(({ plan, callsign }) => format(drawn.does[plan.does === 'passes' ? 'moves' : plan.does], { name: callsign.short, ...((plan.does === 'moves' || plan.does === 'passes') && movement(plan)) }))
  const mistakes = visitor || from.slips?.calls.length || from.others.some((x) => x.plan.does === 'lands' && x.plan.slips)
  const sequence = from.sequence && drawn.sequence[from.sequence]
  const there = [...others, ...(sequence ? [sequence] : [])]
  return {
    title: [valueName('flight', kind.flight), valueName('airfield', kind.airfield), kind.controlled ? drawn.controlled : drawn.free].join(', '),
    lines: [
      [s.aircraft.name, s.callsign.short, valueName('wingmen', kind.wingmen), ...(kind.wingmen ? [valueName('role', kind.role)] : []), ...(kind.flight === 'departure' && kind.wingmen === 1 ? [valueName('together', s.together)] : []), ...(kind.flight === 'arrival' ? [valueName('from', s.from)] : []), ...(s.mission ? [texts.names.mission] : []), ...(s.radio ? [texts.names.radio] : []), ...(s.handover ? [texts.names.handover] : []), ...(kind.flight === 'arrival' && kind.points && s.points ? [texts.names.points] : [])].join(' · '),
      [format(drawn.runway, { runway: s.runway }), format(drawn.wind, { from: valueName('windFromDeg', s.wind.fromDeg), kt: valueName('windKt', s.wind.kt) }), ...(s.conditions ? [valueName('temperatureC', s.conditions.temperatureC)] : []), ...((s.conditions?.qnhHpa ?? s.qnhHpa) ? [format(drawn.qnh, { qnh: (s.conditions?.qnhHpa ?? s.qnhHpa)! })] : [])].join(' · '),
      there.length ? there.join(' · ') + (mistakes ? drawn.mistakes : '') : drawn.nobody,
    ],
  }
}
