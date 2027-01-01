import { describe, expect, it } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'
import { soundFile, soundOf, type Sound } from '../src/audio/lines'
import { useExchange } from '../src/components/useExchange'
import { useVoices, type Player } from '../src/components/useVoices'
import { exercises } from '../src/data'
import { everyLesson, flyLessonFor, goOn, isOver, flyLesson, lessonScenario, saidNow, startLesson } from '../src/exercise/lesson'
import { offeredAt } from '../src/exercise/direction'
import { choicesOf, stepAt } from '../src/exercise/route'
import { loadScenario, newFlight, type Scenario } from '../src/exercise/scenario'
import { chooseAction, currentLine, isMoving, leaveRadio, messageMissed, messagePassed, startSession, tick, type Said, type Session } from '../src/exercise/session'
import { unlisted } from './listed'

interface Played { sound: Sound; frequency: 'common' | 'flight'; end: (heard?: boolean) => void }
const settled = () => new Promise<void>((resolve) => setTimeout(resolve))

/** The radios of the app, with players that make no sound: `playing` has what is heard now, until its `end`. */
function radios(s: Scenario, sound = true) {
  const played: Played[] = []
  const playing = new Set<Played>()
  const beeps: string[] = []
  let current: Record<string, Played | undefined> = {}
  const voices = ref(sound)
  const player = (frequency: Played['frequency']): Player => {
    const play = (sounds: Sound[]) => new Promise<boolean>((resolve) => {
      stop()
      const now: Played = { sound: sounds[0]!, frequency, end: (heard = true) => { playing.delete(now); resolve(heard) } }
      current[frequency] = now
      played.push(now)
      playing.add(now)
      // Two voices at the same time: the pilot understands neither.
      expect(playing.size).toBe(1)
    })
    const stop = () => { current[frequency]?.end(false); current = { ...current, [frequency]: undefined } }
    return { voices, failed: ref(undefined), play, stop, autoPlay: async (x) => voices.value && play(x), beep: async (kind) => void beeps.push(kind ?? 'common') }
  }
  return { played, playing, beeps, voices, all: useVoices(s, player('common'), player('flight')) }
}

const filesOf = (sound: Sound) => ('parts' in sound ? sound.parts : [sound]).map((x) => soundFile(x, true))
/** What must be heard: the words on screen, by the one who says them, on their frequency. */
const expected = (s: Scenario, log: readonly Said[]) => log.filter((x) => !x.refused).map((x) => ({ files: filesOf(soundOf(s, x)), frequency: x.flight ? 'flight' : 'common' }))
const heard = (played: Played[]) => played.map(({ sound, frequency }) => ({ files: filesOf(sound), frequency }))

const right = (s: Scenario, x: Session) => stepAt(s, x.route, x.stepIndex).options.find((o) => o.correct)!.id

/** Flies step by step and listens, as the screen does. `says`: what the pilot announces, by the name of the step. */
async function listen(s: Scenario, says: Record<string, string> = {}, visit?: (x: Session, onAir?: Said) => void): Promise<{ log: Said[]; played: Played[]; talkingS: number }> {
  const radio = radios(s)
  const session = shallowRef(startSession(s))
  const scope = effectScope()
  const exchange = scope.run(() => useExchange(s, () => ({ log: session.value.log, t: session.value.flight.t }), radio.all))!
  const first = session.value.log
  let talkingS = 0
  for (let i = 0; session.value.phase !== 'finished'; i++) {
    if (i > 200_000) throw new Error('Never ends')
    const x = session.value
    visit?.(x, exchange.onAir.value)
    const onAir = Boolean(exchange.onAir.value)
    if (onAir && !radio.playing.size) await settled()
    if (onAir && x.phase !== 'radioDone' && isMoving(s, x, true)) {
      // Two seconds of a sentence, then its end.
      for (let n = 0; n < 20; n++) session.value = tick(s, session.value, true)
      talkingS += 2
    }
    if (onAir) {
      for (const now of radio.playing) now.end()
      await settled()
    } else if (x.phase === 'decision') session.value = chooseAction(s, x, right(s, x))
    else if (x.phase === 'radio') {
      const line = currentLine(s, x)!
      const wanted = says[stepAt(s, x.route, x.stepIndex).id]
      // The wrong sentences of the list first: they are in the log, and they may be heard again from there.
      for (const wrong of offeredAt(s, line, x.flight).wrong) session.value = messageMissed(session.value, s.interpolate(wrong.text))
      session.value = messagePassed(s, session.value, choicesOf(line).some((c) => c.intent === wanted) ? wanted : undefined)
    } else if (x.phase === 'radioDone') session.value = leaveRadio(s, x)
    else session.value = tick(s, x)
  }
  scope.stop()
  return { log: session.value.log.slice(first.length), played: radio.played, talkingS }
}

const flights: [string, () => Scenario, Record<string, string>?][] = [
  ['Kobuleti, the circuit alone', () => loadScenario('auto-information')],
  ['Kutaisi, the circuit', () => loadScenario('tour-de-piste')],
  ...Object.keys(exercises).flatMap((id) => ([0, 1, 3] as const).map((wingmen): [string, () => Scenario] => [`${id}, an arrival, ${wingmen} wingmen`, () => newFlight(id, () => 0.3, { start: 'arrival', from: 'any', traffic: 'some', wingmen })])),
  ['Kutaisi, from the parking, out by a point', () => loadScenario('tour-de-piste'), { 'first-contact': 'taxi:point', airborne: 'leave' }],
  ['Kobuleti, two aircraft out of the zone', () => newFlight('auto-information', () => 0.4, { start: 'parking', from: 'any', traffic: 'some', wingmen: 1 }), { airborne: 'leave' }],
  ['Kobuleti, a break of four, by a point', () => newFlight('auto-information', () => 0.2, { start: 'arrival', from: 'west', traffic: 'some', wingmen: 3, points: true }), { arrival: 'break' }],
]
describe('step by step, what is on screen is what is heard', () => {
  it.each(flights)('%s', async (_, make, says) => {
    const s = make()
    const { log, played } = await listen(s, says)
    expect(log.some((x) => x.who === 'pilot')).toBe(true)
    expect(heard(played)).toEqual(expected(s, log))
    expect(log.flatMap((x) => unlisted(soundOf(s, x)))).toEqual([])
  })
  it('hears nothing, and nothing waits, without the voices', async () => {
    const s = loadScenario('auto-information')
    const radio = radios(s, false)
    const log = shallowRef<Said[]>([])
    const exchange = effectScope().run(() => useExchange(s, () => ({ log: log.value, t: 10 }), radio.all))!
    log.value = [{ who: 'other', callsign: 'Archer 2', text: '2, airborne.', t: 10, flight: true }]
    await settled()
    expect(exchange.onAir.value).toBeUndefined()
    expect(radio.played).toEqual([])
    expect(radio.beeps).toEqual(['flight'])
  })
  it('plays nothing after a move to another moment, and keeps what failed to be read', async () => {
    const s = loadScenario('tour-de-piste')
    const radio = radios(s)
    const said = (text: string, t: number): Said => ({ who: 'tower', text, t })
    const now = shallowRef<{ log: Said[]; t: number } | undefined>({ log: [], t: 0 })
    const exchange = effectScope().run(() => useExchange(s, () => now.value, radio.all))!
    const [a, b, c] = [said('Archer, Kutaisi, bonjour.', 1), said('Archer, rappelez en finale.', 9), said('Archer, rappelez prêt.', 9)]
    // A skipped part: only the last moment is heard.
    now.value = { log: [a, b], t: 9 }
    await settled()
    expect(radio.played).toHaveLength(1)
    radio.played[0]!.end(false)
    await settled()
    expect(exchange.unheard.value).toEqual([b])
    now.value = undefined
    now.value = { log: [a, b, c], t: 9 }
    now.value = { log: [a], t: 1 }
    await settled()
    expect(radio.played).toHaveLength(1)
  })
})

describe('in a lesson, each message of the log is heard once, in order, one at a time', () => {
  it.each(everyLesson.map((x) => [x.id, x] as const))('%s', (_, lesson) => {
    const s = lessonScenario(lesson)
    let session = startLesson(lesson, s)
    // A short lesson begins later: what was said until then is only written.
    const before = session.log.length
    const played: Said[] = []
    let owed = 0
    while (session.phase === 'flying') {
      const said = saidNow(session)
      if (session.explaining) {
        expect(said, 'a card opens in the middle of a sentence').toBeUndefined()
        session = goOn(session)
      }
      if (said && said !== played.at(-1)) played.push(said)
      if (isOver(session)) session = flyLesson(lesson, s, session, true)
      else ({ session, owed } = flyLessonFor(lesson, s, session, owed + 0.1, true))
    }
    const log = session.log.slice(before)
    expect(played.map((x) => x.text).toSorted()).toEqual(log.map((x) => x.text).toSorted())
    // Of one frequency, the order is that of the log.
    for (const flight of [true, undefined]) expect(played.filter((x) => x.flight === flight)).toEqual(log.filter((x) => x.flight === flight))
  })
})
