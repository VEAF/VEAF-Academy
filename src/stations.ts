/** The frequencies that a pilot may choose, and the radio that shows them. */
import { airfields, radio } from './data'
import { format, ui } from './ui'
import { MAGIC, type Scenario } from './exercise/scenario'

export const mhzShown = (khz: number): string => (khz / 1000).toFixed(3).replace('.', ',')
const khzOf = (mhz: number): number => Math.round(mhz * 1000)

/** The AWACS first, when the flight comes back from a mission, then every airfield. `id`: as in `Orders.tuned`, and the airfield of the exercise has its own. */
export const stationsOf = ({ mission, exercise }: Scenario): { id: string; khz: number; text: string }[] =>
  [
    ...(mission && exercise.mission ? [{ id: MAGIC, khz: khzOf(exercise.mission.value.mhz), name: exercise.mission.value.station }] : []),
    ...Object.values(airfields).map((x) => ({ id: x.id, khz: khzOf(x.towerMhz.value), name: x.name })),
  ].map(({ id, khz, name }) => ({ id, khz, text: format(ui.talk.station, { mhz: mhzShown(khz), name }) }))

/** What the radio shows, in kHz. `tuned`: as in `Orders`. */
export const khzTuned = (s: Scenario, tuned?: string): number => stationsOf(s).find((x) => x.id === (tuned ?? s.airfield.id))?.khz ?? khzOf(Number(tuned))
/** The same, with the name of who is there. Nobody: the number alone. */
export const tunedTo = (s: Scenario, tuned?: string): string => stationsOf(s).find((x) => x.id === (tuned ?? s.airfield.id))?.text ?? mhzShown(khzTuned(s, tuned))

// --- The radio to set -----------------------------------------------------------------------------

/**
 * A V/UHF radio with four knobs, as the AN/ARC-182 of the F-14: tens of MHz, MHz, tenths, then 25 kHz. Its two bands for the
 * airfields and the AWACS are in `radio.json`, with their source.
 */
export const BANDS_KHZ = radio.bandsMhz.value.map((band) => band.map(khzOf))
export const knobs = ['tens', 'units', 'tenths', 'hundredths'] as const
export type Knob = (typeof knobs)[number]
/** What one click is worth, and how many places the knob has. */
const KNOBS: Record<Knob, { khz: number; places: number }> = {
  tens: { khz: 10_000, places: 40 }, units: { khz: 1000, places: 10 }, tenths: { khz: 100, places: 10 }, hundredths: { khz: 25, places: 4 },
}
const isInBand = (khz: number) => BANDS_KHZ.some(([min, max]) => khz >= min! && khz <= max!)

/** What each knob shows: « 13 », « 4 », « 0 », « 00 ». */
export const shownBy = (khz: number, knob: Knob): string =>
  knob === 'hundredths' ? String((khz % 100)).padStart(2, '0') : String(Math.floor(khz / KNOBS[knob].khz) % KNOBS[knob].places)

/** One click of a knob. The other ones stay, unless the radio has nothing there: it then goes to the end of the band. */
export function turned(khz: number, knob: Knob, by: 1 | -1): number {
  const { khz: worth, places } = KNOBS[knob]
  const now = Math.floor(khz / worth) % places
  for (let n = 1; n <= places; n++) {
    const next = khz + ((((now + by * n) % places) + places) % places - now) * worth
    if (isInBand(next)) return next
    const ends = knob === 'tens' && BANDS_KHZ.flat().find((end) => Math.floor(end / worth) === Math.floor(next / worth))
    if (ends) return ends
  }
  return khz
}

/** This frequency as the engine has it: see `Orders.tuned`. */
export function stationAt(s: Scenario, khz: number): string | undefined {
  const id = stationsOf(s).find((x) => x.khz === khz)?.id
  return id === s.airfield.id ? undefined : id ?? (khz / 1000).toFixed(3)
}
