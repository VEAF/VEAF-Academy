import { aircraft } from '../data'
import { planeNames, roles } from '../exercise/scenario'
import type { ChosenCallsign, Role } from '../exercise/scenario'
import { actions, defaultKeys, isUsable, type Keys } from './keys'

/** What the pilot chooses once for all. Plain data: it can be saved anywhere, for instance with an account later. */
export interface Settings {
  callsign: ChosenCallsign
  /** For all the exercises. One that does not accept it is flown in its own aircraft. */
  aircraft: string
  /** Whom the pilot flies in a flight. Alone, it changes nothing. */
  role: Role
  keys: Keys
  /** The messages said out loud, of the pilot and of the others. */
  voices: boolean
  /** In place of the voice of another aircraft, in a fast flight. Also before a message on the frequency of the flight. */
  beep: boolean
  radioEffect: boolean
  /** Of all the sounds, in percent. The pilot never turns everything off by mistake: that is what the boxes are for. */
  volume: number
  /** The approach chart: when it is useful, always, or never. */
  chart: ChartChoice
}

export const VOLUMES = { min: 10, max: 100, step: 10 } as const

export const chartChoices = ['auto', 'shown', 'hidden'] as const
export type ChartChoice = (typeof chartChoices)[number]

/** Is the chart on screen? `useful`: the pilot reads it at this moment of the flight. */
export const showsChart = (choice: ChartChoice, useful: boolean): boolean => (choice === 'auto' ? useful : choice === 'shown')

/** What a click on the box of the chart means. Back to what the app does by itself: it goes on doing it. */
export const chartChoice = (show: boolean, useful: boolean): ChartChoice => (show === useful ? 'auto' : show ? 'shown' : 'hidden')

/** Changes when a saved value changes its meaning. A new setting does not need it: it starts with its default value. */
export const VERSION = 1

export const defaultSettings = (): Settings => ({
  callsign: { name: planeNames[0]!.short },
  aircraft: 'a10c',
  role: 'leader',
  keys: { ...defaultKeys },
  voices: true,
  beep: true,
  radioEffect: true,
  volume: VOLUMES.max,
  chart: 'auto',
})

const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

/** The mistakes of the others were a setting once. They are now a choice of the home page, which begins with what was saved here. */
export function savedSlips(text: string | null | undefined): 'on' | 'off' | undefined {
  try {
    const { slips } = asObject(JSON.parse(text ?? ''))
    return typeof slips === 'boolean' ? (slips ? 'on' : 'off') : undefined
  } catch {
    return undefined
  }
}

const SPARE_KEYS = [...'tyuiopqsdfghjklm']

function readKeys(saved: unknown): Keys {
  const from = asObject(saved)
  const keys = { ...defaultKeys }
  for (const action of actions) {
    const key = from[action]
    if (typeof key === 'string' && isUsable(key)) keys[action] = key
  }
  // An action that did not exist when these were saved must not cost the pilot the keys they chose.
  for (const action of actions.filter((x) => Object.keys(from).length && !(x in from))) {
    const others = actions.filter((x) => x !== action).map((x) => keys[x])
    if (others.includes(keys[action])) keys[action] = SPARE_KEYS.find((x) => !others.includes(x)) ?? keys[action]
  }
  // A default key may have come back on one that is taken: one key for two actions would lose one of them.
  return new Set(Object.values(keys)).size === actions.length ? keys : { ...defaultKeys }
}

/** The settings saved as text. Each value that is missing, unreadable or no longer offered becomes its default one. */
export function readSettings(text: string | null | undefined): Settings {
  const settings = defaultSettings()
  let saved: Record<string, unknown>
  try {
    saved = asObject(JSON.parse(text ?? ''))
  } catch {
    return settings
  }
  // A number was saved once: it is left out.
  const { name } = asObject(saved.callsign)
  if (planeNames.some((x) => x.short === name)) settings.callsign.name = name as string
  // One was saved for each exercise once, when there was only one aircraft: it is left out.
  if (typeof saved.aircraft === 'string' && Object.hasOwn(aircraft, saved.aircraft)) settings.aircraft = saved.aircraft
  settings.role = roles.find((x) => x === saved.role) ?? settings.role
  settings.keys = readKeys(saved.keys)
  // One box was for both once.
  for (const x of ['voices', 'beep'] as const) settings[x] = [saved[x], saved.sound].find((value) => typeof value === 'boolean') ?? settings[x]
  if (typeof saved.radioEffect === 'boolean') settings.radioEffect = saved.radioEffect
  if (typeof saved.volume === 'number' && saved.volume >= VOLUMES.min && saved.volume <= VOLUMES.max) settings.volume = saved.volume
  settings.chart = chartChoices.find((x) => x === saved.chart) ?? settings.chart
  return settings
}

export const writeSettings = (settings: Settings): string => JSON.stringify({ version: VERSION, ...settings })
