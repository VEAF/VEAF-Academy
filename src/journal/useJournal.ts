import { onScopeDispose, watch, type ShallowRef } from 'vue'
import type { FastSpeed, LiveSession } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import type { Session } from '../exercise/session'
import { useSettings } from '../settings/useSettings'
import { drawOf } from '../scenario/draw'
import { drawnFor, FORMAT, type Journal } from './format'
import { opened, startRecorder } from './record'
import { keep } from './store'
import { sendToTrial } from './trial'

/** What the pilot does that the engine does not know. `looks`: the second of flight that they look at on the time bar. */
interface Watched {
  pause?: () => boolean
  compose?: () => boolean
  card?: () => boolean
  looks?: () => number | undefined
  speed?: () => { rate: FastSpeed; kept: boolean } | undefined
}
type Info = Pick<Journal, 'mode'> & { exam?: boolean; lesson?: string } & { settings?: Journal['settings'] }

/** « 2026-12-26-14h03m22-steps-k3f9 »: in the order of the flights, and a name that a file may have. */
function nameFor(mode: string, now: Date): string {
  const two = (x: number) => String(x).padStart(2, '0')
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-')
  return `${day}-${two(now.getHours())}h${two(now.getMinutes())}m${two(now.getSeconds())}-${mode}-${Math.random().toString(36).slice(2, 6)}`
}

/** Keeps the journal of this flight, up to the moment when the pilot leaves it. The flight itself does not change. */
export function useJournal(s: Scenario, session: Readonly<ShallowRef<LiveSession | Session>>, { settings, exam = false, ...info }: Info, watched: Watched = {}): void {
  const { voices, beep, radioEffect } = useSettings()
  const now = new Date()
  const save = (journal: Journal) => {
    keep(journal)
    sendToTrial(journal)
  }
  const draw = drawOf(s)
  const recorder = startRecorder(
    { format: FORMAT, id: nameFor(info.mode, now), version: __COMMIT__, date: now.toISOString(), exam, ...info, ...drawnFor(s), ...(draw && { draw: { number: draw.number, scenario: draw.file } }), settings: { voices, beep, radioEffect, ...settings } },
    session.value, () => performance.now() / 1000, save,
  )
  save(recorder.journal)
  const close = opened(recorder)
  const mine = useSettings()
  watch(session, recorder.follow, { flush: 'sync' })
  watch(() => mine.voices, (on) => recorder.note({ do: 'voices', on }))
  for (const what of ['pause', 'compose', 'card'] as const) {
    const is = watched[what]
    if (is) watch(is, (on) => recorder.note({ do: what, on }))
  }
  if (watched.looks) watch(watched.looks, (to) => recorder.note({ do: 'look', ...(to !== undefined && { to: Math.round(to * 10) / 10 }) }))
  if (watched.speed) watch(watched.speed, (now, before) => {
    if (now?.rate !== before?.rate || now?.kept !== before?.kept) recorder.note({ do: 'speed', ...(now && { rate: now.rate, ...(now.kept && { kept: true }) }) })
  }, { flush: 'sync' })
  onScopeDispose(() => {
    recorder.note({ do: 'left' })
    close()
  })
}
