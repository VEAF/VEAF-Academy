import { describe, expect, it } from 'vitest'
import { exampleText } from '../../src/components/lessonCards'
import { briefingText } from '../../src/exercise/briefing'
import { cardsOf, everyLesson, hasOthers, lessonFilm, lessonScenario, lessonSeen } from '../../src/exercise/lesson'
import { inCircuit, loadScenario, phaseOf, traitsOf, type Scenario } from '../../src/exercise/scenario'
import { warnings } from '../../src/sim/flight'
import type { Lesson } from '../../src/data/schema'
import { silentWords } from './checks'

const NM = 1852
/** Both runways, each direction, a light wind and strong ones on each side. By tens of degrees, as a tower gives it. */
const flights = [
  { from: 'south', fromDeg: 100, kt: 15 },
  { from: 'north', fromDeg: 220, kt: 15 },
  { from: 'east', fromDeg: 280, kt: 15 },
  { from: 'west', fromDeg: 40, kt: 5 },
] as const

/** The cards say what this aircraft does, and only that. */
function check(lesson: Lesson, s: Scenario) {
  const film = lessonFilm(lesson, s)
  const end = film.at(-1)!.session
  expect(end).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
  for (const { session } of film) for (const x of [session.flight, ...session.wing.map((w) => w.flight)]) expect(warnings(x, s.world.performance)).toEqual([])
  expect(silentWords(s, end)).toEqual([])
  const { flaps, brakes } = traitsOf(s.aircraft)
  for (const { pause: x, session } of cardsOf(lesson, s, film)) {
    const words = [x.title, x.gist, x.doing, x.why, x.note ?? '', x.landmark?.value ?? ''].map(s.interpolate).join(' ') + (x.briefing ? briefingText(s, x.briefing.value) : '')
    expect(words, x.title).not.toMatch(/[{}[\]]|undefined|A-10/)
    if (!flaps) expect(words, x.title).not.toMatch(/volet/)
    if (!brakes) expect(words, x.title).not.toMatch(/aérofrein/)
    if (x.briefing) {
      expect(words).toContain(`rotation ${s.aircraft.rotateKt.value}.`)
      expect(silentWords(s, { ...end, log: [{ ...end.log[0]!, who: 'pilot', text: briefingText(s, x.briefing.value), parts: undefined }] })).toEqual([])
    }
    // The speed that the card gives is the one of the aircraft at its place.
    const { flight } = session
    const at = { 'Vent arrière': 'downwind', 'Début de vent arrière': 'downwind', 'Fin de vent arrière': 'downwind', 'Virer en base': 'approach', 'Dernier virage': 'approach', Base: 'base', Finale: 'final', Initial: 'arrival', Break: 'arrival' } as const
    const phase = at[x.title as keyof typeof at]
    if (phase) expect(Math.abs(flight.speedKt - phaseOf(s, phase).speedKt), `${x.title}: ${flight.speedKt} kt`).toBeLessThan(3)
    if (x.title === 'Fin de vent arrière') expect(flight.gearDown).toBe(false)
    if (x.title === 'Finale') expect(flight).toMatchObject({ gearDown: true, flapsDeg: phaseOf(s, 'final').flapsDeg })
    const { along, out } = inCircuit(s, flight)
    // Its texts say 45°.
    if (x.title === 'Virer en base' || x.title === 'Dernier virage') expect(Math.abs(-along - out) / NM, x.title).toBeLessThan(0.06)
  }
  return end
}

/** Every lesson, in this aircraft: as it is, then in the flight of the pilot. */
export function lessonsWith(plane: string) {
  describe.each(everyLesson.map((x) => [x.id, x] as const))(`${plane}, the lesson %s`, (_, lesson) => {
    const { start, wingmen } = lesson.flight
    it('goes to its end, and its cards are right', () => {
      const s = lessonScenario(lesson, { aircraft: plane })
      expect(s.aircraft.id).toBe(plane)
      const end = check(lesson, s)
      const like = lessonScenario(lesson)
      expect(end.log.length).toBe(lessonFilm(lesson, like).at(-1)!.session.log.length)
    })
    it.each(flights)('in the flight of the pilot, from the $from, wind $fromDeg° $kt kt', ({ from, fromDeg, kt }) => {
      const wind = { fromDeg, kt }
      const conditions = { wind, temperatureC: 21, dewPointC: 9, qnhHpa: 1009 }
      const controlled = lesson.exercise === 'tour-de-piste'
      const mine = loadScenario(lesson.exercise, controlled ? undefined : conditions, { start, from, weatherKnown: true, others: [], aircraft: plane, wingmen: wingmen ?? 0, ...(controlled && { wind }), callsign: { name: 'Ninja' } })
      const seen = lessonSeen(lesson, mine, true)
      // About the others, a lesson keeps its own weather: they would not meet in another one.
      expect(exampleText(seen)).toBe(hasOthers(lesson) ? exampleText({ ...seen, example: 'runway' }) : undefined)
      check(lesson, seen.scenario)
    })
  })
}
