/** The briefing that a leader gives before the take-off of the flight: who goes where on the runway, and when. */
import { wingSide } from './orders'
import type { Scenario } from './scenario'

export type Side = 'gauche' | 'droite'
/** `odd`: the side of the runway of the leader and of the third aircraft. The wind decides. `rhythm`: together, or one by one. */
export const briefingValues = (s: Scenario, odd: Side = wingSide(s) > 0 ? 'gauche' : 'droite'): Record<string, string> =>
  ({ odd, even: odd === 'gauche' ? 'droite' : 'gauche', last: String(s.wingmen + 1), rhythm: s.together ? 'ensemble' : `à ${s.exercise.formationTakeoff!.value.everyS} secondes` })
export const briefingWords = (s: Scenario, text: string, odd: Side): string => s.fill(text, briefingValues(s, odd))
export const briefingText = (s: Scenario, text: string): string => s.fill(text, briefingValues(s))
