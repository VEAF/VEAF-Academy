import { kept, saveNow } from '../journal/store'
import { checkScenario, type Pilot } from '../scenario/draw'
import { fileNameOf, isNumber, readScenario, writeScenario, type ScenarioFile } from '../scenario/format'

/** For the scenario of the home page: the one of the editor that it comes from. */
export const editedAs = new WeakMap<ScenarioFile, string>()

/** Gives a scenario to the pilot, as a file. */
export function saveFile(scenario: ScenarioFile): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([writeScenario(scenario)], { type: 'application/json' }))
  link.download = fileNameOf(scenario)
  link.click()
  // The browser may read it a little later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/** The last flight that came from a scenario, when it can still be made. */
export function lastFlight(pilot: Pilot): { file: ScenarioFile; number: number } | undefined {
  // The journal is written once in a while: the flight that is just over too.
  saveNow()
  const draw = kept().find((x) => x.draw)?.draw
  try {
    // The app may have changed since.
    if (!draw || !isNumber(draw.number)) return undefined
    const found = { file: readScenario(draw.scenario), number: draw.number }
    checkScenario(found.file, pilot)
    return found
  } catch {
    // That flight cannot be made any more: it is not offered.
    return undefined
  }
}
