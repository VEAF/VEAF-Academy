/** The frequencies that a pilot may choose on the way back from a mission. */
import { airfields } from './data'
import { format, ui } from './ui'
import { MAGIC, type Scenario } from './exercise/scenario'

/** The AWACS first, then every airfield. `id`: as in `Orders.tuned`, and the airfield of the exercise has its own. */
export const stationsOf = ({ exercise: { mission } }: Scenario): { id: string; text: string }[] =>
  (mission ? [{ id: MAGIC, mhz: mission.value.mhz, name: mission.value.station }, ...Object.values(airfields).map((x) => ({ id: x.id, mhz: x.towerMhz.value, name: x.name }))] : [])
    .map(({ id, mhz, name }) => ({ id, text: format(ui.talk.station, { mhz: mhz.toFixed(3).replace('.', ','), name }) }))

/** What the radio shows. `tuned`: as in `Orders`. */
export const tunedTo = (s: Scenario, tuned?: string): string => stationsOf(s).find((x) => x.id === (tuned ?? s.airfield.id))?.text ?? ''
