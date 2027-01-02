import { describe, expect, it } from 'vitest'
import { soundOf } from '../src/audio/lines'
import { exercises, lessons, sources } from '../src/data'
import { lessonSchema, type Lesson } from '../src/data/schema'
import { exampleText } from '../src/components/lessonCards'
import { places } from '../src/exercise/history'
import { briefingText } from '../src/exercise/briefing'
import { cardAt, cardNow, cardOfSlip, cardOfStep, cardsOf, everyLesson, flyLesson, flyLessonFor, goOn, hasOthers, isOver, lessonRate, lessonFilm, lessonOfFlight, lessonRefs, lessonScenario, lessonSeen, lessonsOf, markedAt, pauseOf, placeInFilm, startLesson, wordsAt, type LessonSession, notForPilot } from '../src/exercise/lesson'
import { flyLiveOn, readyToTalk, script, startLive, wholeRouteOf, type LiveSession, type Transmission } from '../src/exercise/live'
import { circuitCorners } from '../src/exercise/reference'
import { firstStep, knowsRunway, reachable, stepAt, wholeRoute } from '../src/exercise/route'
import { inCircuit, loadScenario, runwayDirections, startT, wingmenOf, type Flight } from '../src/exercise/scenario'
import { happened } from '../src/exercise/wingmen'
import { cosDeg, inside, onAxis, turnTo } from '../src/sim/geo'
import { heightFt, isTurning, warnings } from '../src/sim/flight'
import { allWho, whoDoes } from '../src/exercise/participants'
import { othersAt } from '../src/exercise/traffic'
import { unlisted } from './listed'

const all = everyLesson
/** These ones stop in the air. The others go back to the parking. */
const endsInFlight = ['ailier-depart', 'depart', 'arrivee-points', 'depart-tour', 'depart-batumi', 'depart-a-quatre', 'depart-patrouille-tour', 'retardement-360', 'circuit-blanc', 'remise-de-gaz', 'retour-mission', 'retour-mission-tour']
const stepOf = (s: ReturnType<typeof lessonScenario>, x: LessonSession) => stepAt(s, x.route, x.stepIndex).id

/** Flies to the end, going on after each pause. `sentenceS`: how long the sentences last. */
function fly(lesson: Lesson, s: ReturnType<typeof lessonScenario>, session: LessonSession, sentenceS: number, visit?: (x: LessonSession) => void): LessonSession {
  visit?.(session)
  while (session.phase === 'flying') {
    session = session.explaining ? goOn(session) : flyLesson(lesson, s, session, isOver(session, sentenceS))
    visit?.(session)
    if (session.flight.t > 3000) throw new Error(`Never ends: ${stepOf(s, session)}`)
  }
  return session
}

it('the list goes from the first lesson of a beginner to the flights of four', () => {
  expect(all.map((x) => [x.group, x.id])).toEqual([
    ['alone', 'tour-de-piste-a10'], ['alone', 'depart'], ['alone', 'arrivee-circuit-a10'], ['alone', 'arrivee-points'],
    ['tower', 'tour-de-piste-tour'], ['tower', 'depart-tour'], ['tower', 'depart-derriere-tour'], ['tower', 'arrivee-tour'],
    ['tower', 'depart-batumi'], ['tower', 'arrivee-batumi'], ['tower', 'approche-ils'], ['tower', 'approche-tacan'],
    ['flight', 'depart-a-quatre'], ['flight', 'break-a-quatre-a10'], ['flight', 'break-tour'], ['flight', 'depart-patrouille-tour'],
    ['flight', 'ailier-depart'], ['flight', 'ailier-break'],
    ['short', 'retardement-360'], ['short', 'circuit-blanc'], ['short', 'remise-de-gaz'], ['short', 'erreurs-des-autres'],
    ['short', 'retour-mission'], ['short', 'retour-mission-tour'],
  ])
  expect(all.map((x) => x.order)).toEqual(all.map((_, i) => i + 1))
  expect(lessonsOf('tour-de-piste')).toEqual(all.filter((x) => (x.group === 'tower' && x.exercise === 'tour-de-piste') || ['break-tour', 'depart-patrouille-tour', 'circuit-blanc', 'retour-mission-tour'].includes(x.id)))
})

describe('each message of the pilot has its card', () => {
  /** An answer to the mistake of another aircraft is no message of a step: its explanation is in the note about it. */
  it.each(Object.keys(exercises).filter((id) => !exercises[id]!.retired))('%s', (id) => {
    const s = loadScenario(id)
    // The way to the AWACS and back, with two radios, has no lesson yet.
    const { step: first, call, back } = s.exercise.handover?.value ?? {}
    const missing = s.exercise.steps.flatMap(({ id: step }, i) =>
      (step !== first && step !== call && step !== back && [...reachable(s, false), ...(wingmenOf(s.exercise, s.aircraft).length ? reachable(s, true) : [])].includes(step) ? (s.rawTexts.steps[step]?.radio ?? []) : []).flatMap((line, nth) => (line.who === 'pilot' && !cardOfStep(s, [i], i, nth) ? [`${step} ${nth}`] : [])))
    expect(missing).toEqual([])
  })
})

describe.each(all.map((x) => [x.id, x] as const))('lesson %s', (id, lesson) => {
  const s = lessonScenario(lesson)
  const film = lessonFilm(lesson, s)
  const end = film.at(-1)!.session

  it('has the expected shape, and names what exists', () => {
    lessonSchema.parse(lesson)
    expect(lesson.id).toBe(id)
    expect(s.aircraft.id).toBe(lesson.flight.aircraft)
    expect(s.wingmen).toBe(lesson.flight.wingmen ?? 0)
    const steps = s.exercise.steps.map((x) => x.id)
    for (const { step } of lesson.pauses) expect(steps).toContain(step)
    for (const [exercise, { through, cards }] of Object.entries(lesson.reviews)) {
      const known = loadScenario(exercise).exercise.steps.map((x) => x.id)
      for (const step of [...through, ...Object.keys(cards)]) expect(known).toContain(step.split(':')[0])
      for (const step of Object.values(cards)) expect(lesson.pauses.map((x) => x.step)).toContain(step.split(':')[0])
    }
    for (const step of Object.keys(lesson.announces)) expect(steps).toContain(step)
    for (const { ref } of lessonRefs(lesson.exercise)) if ('source' in ref) expect(Object.keys(sources)).toContain(ref.source)
  })
  it('has a weather that the exercise could draw', () => {
    const { weather, wind } = s.exercise
    const drawn = weather?.value ?? wind!.value
    // The same wind for each flight.
    if (!('offRunwayDeg' in drawn)) return void expect(s.wind).toEqual(drawn)
    const { windKt, offRunwayDeg } = drawn
    // Where the wind does not give the runway, it may blow along the other end.
    const ends = runwayDirections(s.airfield).filter((x) => x.name === s.runway || s.exercise.runwayUse)
    expect(Math.max(...ends.map(({ deg }) => cosDeg(deg - s.wind.fromDeg)))).toBeGreaterThanOrEqual(cosDeg(offRunwayDeg))
    expect(s.wind.kt).toBeGreaterThanOrEqual(windKt[0])
    expect(s.wind.kt).toBeLessThanOrEqual(windKt[1])
    if ('stepDeg' in drawn) expect(s.wind.fromDeg % drawn.stepDeg).toBe(0)
    if (!weather) return
    expect(s.conditions!.qnhHpa).toBeGreaterThanOrEqual(weather.value.qnhHpa[0])
    expect(s.conditions!.qnhHpa).toBeLessThanOrEqual(weather.value.qnhHpa[1])
  })
  it('has short texts, without a hole', () => {
    for (const { title, gist, doing, why, note = '', landmark, briefing } of lesson.pauses.flatMap(({ withWingmen = {}, ...x }) => [x, ...Object.values(withWingmen).map((y) => ({ ...x, ...y }))])) {
      const words = [...[title, gist, doing, why, note, landmark?.value ?? ''].map(s.interpolate), briefing ? briefingText(s, briefing.value) : ''].join(' ')
      expect(words).not.toMatch(/[{}]|AMSL/)
      // The aircraft of the pilot gives its name and its speeds: a card does not write them.
      expect([title, gist, doing, why, note].join(' ')).not.toMatch(/A-10|\d kt/)
      // Each half: a sentence or two, so three or four for a pause.
      for (const half of [doing, why]) expect(s.interpolate(half).split(/[.!?](?= |$)/).filter(Boolean).length, half).toBeLessThanOrEqual(2)
    }
    // One sentence, with a big title and a picture above it.
    for (const { gist } of lesson.pauses) expect(s.interpolate(gist), gist).toMatch(/^[^.!?]{10,85}\.$/)
    expect(s.interpolate(lesson.summary)).not.toMatch(/[{}]/)
  })

  // The sentences do not last as long as in the film: the voices, or the time to read them.
  it.each([2, 4, 9])('goes to its end without a mistake, each pause once and in order, with sentences of %i seconds', (sentenceS) => {
    const seen: string[] = []
    let before: LessonSession | undefined
    const last = fly(lesson, s, startLesson(lesson, s), sentenceS, (x) => {
      expect(warnings(x.flight, s.world.performance)).toEqual([])
      if (x.explaining && !before?.explaining) {
        const pause = pauseOf(lesson, x)
        seen.push(pause.title)
        // At its own moment, not at a later one.
        const whole = wholeRouteOf(s, x)
        // The tower clears the aircraft for the next step before it begins.
        expect(pause.at === 'call' ? stepAt(s, whole, script(s, whole)[x.lineIndex]!.stepIndex).id : stepOf(s, x), pause.title).toBe(pause.step)
        expect(x.onAir).toBeUndefined()
        expect(wordsAt(lesson, s, x) !== undefined, pause.title).toBe(pause.at === 'call' || pause.at === 'mistake')
      }
      before = x
    })
    expect(seen).toEqual(lesson.pauses.map((x) => x.title))
    expect(last.phase).toBe('finished')
    expect(last.faults).toEqual([])
    expect(last.flight.onGround).toBe(!endsInFlight.includes(id))
    // With slow sentences, the aircraft is closer when the pilot says how far it is.
    const words = (x: LessonSession) => x.log.map(({ text }) => text.replace(/à \d minutes?/, 'à … minutes'))
    // The time for the first call of the other aircraft may then be over: it has just taken off when the flight begins.
    const early = /, airborne\.$|appell?ez? vent arrière/
    const heard = (x: LessonSession) => (whoDoes(s, 'lands') ? words(x).filter((text) => !(text.includes(whoDoes(s, 'lands')!.callsign.short) && early.test(text.replace(`, ${whoDoes(s, 'lands')!.callsign.short}.`, '.')))) : words(x))
    expect(heard(last)).toEqual(heard(end))
    expect(last.log.some((x) => x.text.includes('remise de gaz'))).toBe(false)
  })
  it('begins with its first explanation, before anything moves', () => {
    const first = startLesson(lesson, s)
    expect(first).toMatchObject({ explaining: true, reached: 1 })
    // A short lesson begins at the moment that it is about.
    expect(first.flight.t > 0).toBe(Boolean(lesson.startsLate))
    if (!lesson.startsLate) expect(first.flight.t).toBe(startT(s))
    expect(flyLesson(lesson, s, first)).toBe(first)
  })
  it('says what it has just shown', () => {
    for (const [i, { session: x }] of film.entries()) {
      const words = wordsAt(lesson, s, x)
      if (!words) continue
      const next = film.slice(i + 1).find((m) => m.session.log.length > x.log.length)!.session
      expect(next.log.at(-1)).toMatchObject({ who: 'pilot', text: words, ...(pauseOf(lesson, x).at !== 'mistake' && { passed: true }) })
    }
  })
  it('stops at each message of the pilot, or explains it with the one before, in the same exchange with the tower', () => {
    const cards = cardsOf(lesson, s, film).filter((x) => !x.pause.briefing)
    const before = lesson.startsLate ? startLesson(lesson, s).log.length : 0
    // The one about the mistakes of the others has no card for the usual messages.
    const onlyMistakes = lesson.pauses.every((x) => x.at === 'mistake')
    const about = (x: Transmission) => (!onlyMistakes && !notForPilot(s, x)) || cards.some((c) => c.pause.at === 'mistake' && c.exchange.includes(x))
    expect(cards.flatMap((x) => x.exchange)).toEqual(end.log.filter((x, i) => about(x) && (i >= before || cards[0]!.exchange.includes(x))))
    for (const { exchange, said, pause } of cards) {
      expect(exchange.length > 0).toBe(pause.at === 'call' || pause.at === 'mistake')
      if (said) expect(exchange).toContain(said)
      if (!s.exercise.controlled && pause.at !== 'mistake') expect(exchange.length).toBeLessThanOrEqual(1)
      expect(exchange.length).toBeLessThanOrEqual(3)
    }
  })
  it('says each message at its place, not in the seconds before, and in full', () => {
    // On their own frequency, nobody waits for the end of a message.
    const onFlight = (step: string) => s.texts.steps[step]!.radio?.some((x) => x.who === 'pilot' && x.flight)
    // Nor does an answer to the others belong to a step.
    const talks = film.filter(({ session: x }, i) => x.onAir?.who === 'pilot' && x.onAir.line >= 0 && x.onAir !== film[i - 1]?.session.onAir)
    expect(talks.length).toBeGreaterThanOrEqual(lesson.pauses.filter((x) => x.at === 'call' && !onFlight(x.step)).length)
    for (const { session: x } of talks) {
      const { opens } = script(s, wholeRouteOf(s, x))[x.onAir!.line]!
      if (opens) expect(happened(s, x, opens), x.onAir!.text).toBe(true)
      expect(opens ?? '').not.toMatch(/^near(?!Point|ExitPoint|Iaf)/)
      expect(x.onAir!.text).toMatch(s.exercise.controlled ? /^((Kutaisi|Batumi|Magic), )?Archer|, Archer(, au revoir)?\.$|^Leader, |^Run up/ : /^((Kobuleti|Magic), )?Archer/)
    }
  })

  it('goes on at its speed without the voices, and says the same things', () => {
    let [session, owed, frames] = [startLesson(lesson, s), 0, 0]
    while (session.phase === 'flying' && frames++ < 100_000) {
      if (session.explaining) session = goOn(session)
      const rate = lessonRate(session, { fast: 10, voices: false })
      expect(rate).toBe(10)
      const t = session.flight.t
      const next = flyLessonFor(lesson, s, session, owed + rate / 60, false)
      // A message costs no time: only an explanation stops the flight.
      if (!next.session.explaining && next.session.phase === 'flying') expect(next.session.flight.t + next.owed).toBeCloseTo(t + owed + rate / 60)
      ;({ session, owed } = next)
    }
    expect(session.phase).toBe('finished')
    expect(session.reached).toBe(lesson.pauses.length)
    expect(session.log.map((x) => x.text)).toEqual(end.log.map((x) => x.text))
  })
  it('gives its own time to a voice, and takes its speed back as soon as the voices are cut', () => {
    let first = startLesson(lesson, s)
    // Something may be explained, or said on the frequency of the flight, before the first message.
    while (!['call', 'mistake'].includes(lesson.pauses[first.reached - 1]!.at) || lesson.pauses[first.reached - 1]!.step === 'lead-check-in') first = first.explaining ? goOn(first) : flyLesson(lesson, s, first, isOver(first))
    const { session: talking, owed } = flyLessonFor(lesson, s, goOn(first), 60, true)
    expect(talking.onAir).toBeDefined()
    expect(owed).toBe(0)
    expect(lessonRate(talking, { fast: 10, voices: true })).toBe(1)
    // As long as the voice is heard, the sentence is there.
    expect(flyLessonFor(lesson, s, talking, 3, true).session.onAir).toBe(talking.onAir)
    expect(lessonRate(talking, { fast: 10, voices: false })).toBe(10)
    const cut = flyLessonFor(lesson, s, talking, 1, false).session
    expect(cut.onAir).not.toBe(talking.onAir)
    expect(cut.log.slice(0, talking.log.length)).toEqual(talking.log)
    // With a tower, the answer is there at once, and what it asks for is explained. Or what the pilot has just announced begins at once.
    if (!cut.explaining) expect(cut.flight.t).toBeCloseTo(talking.flight.t + 1)
    // On the way back from a mission, the leader turns to the wingmen at once.
    else expect(s.exercise.controlled || lesson.flight.mission || pauseOf(lesson, cut).at !== 'call').toBe(true)
  })
  it('leaves time for an answer after the first call of a flight from the parking', () => {
    const pause = lesson.pauses.findIndex((x) => x.quietS)
    // With a tower, the answer comes.
    if (lesson.flight.start !== 'parking' || s.exercise.controlled || s.leads) return expect(pause).toBe(-1)
    expect(pause).toBe(lesson.pauses.findIndex((x) => x.at === 'call' && x.step !== 'lead-check-in'))
    const calls = (x: LessonSession) => x.log.filter((l) => l.who === 'pilot' && !l.flight).length
    const over = film.find(({ session: x }) => calls(x) && !x.onAir)!.session
    const next = film.find(({ session: x }) => x.reached === pause + 2)!.session
    expect(next.flight.t - over.flight.t).toBeCloseTo(5, 0)
    expect(calls(next)).toBe(1)
    expect(next.flight.speedKt).toBe(0)
  })
  it('has a card for each pause, with what is said there', () => {
    const cards = cardsOf(lesson, s, film)
    expect(cards.map((x) => x.pause)).toEqual(lesson.pauses)
    for (const { session, said, pause } of cards) {
      expect(session.explaining).toBe(true)
      if (!pause.briefing) expect(said?.text).toBe(wordsAt(lesson, s, session))
    }
  })
  it('tells that one message is enough for the runway and the way to the parking', () => {
    if (s.exercise.controlled || !lesson.pauses.some((x) => x.step === 'taxi-back')) return
    const texts = lesson.pauses.filter((x) => x.note && ['roll-out', 'runway-clear', 'taxi-back'].includes(x.step)).map((x) => [x.step, s.interpolate(x.note!).replaceAll('\u00a0', ' ')])
    expect(texts).toHaveLength(2)
    expect(texts[0]![1]).toContain(`« Kobuleti, Archer, piste dégagée, ${s.wingmen ? 'on' : 'je'} roule pour le parking. »`)
    expect(texts[1]).toEqual(['taxi-back', 'Si vous l\'avez déjà annoncé avec « piste dégagée », ne le répétez pas.'])
  })
  it('has one part of the time bar for each pause, and each part begins with it', () => {
    const where = places(film)
    expect([...new Set(film.map((x) => x.step))]).toEqual(lesson.pauses.map((_, i) => i))
    lesson.pauses.forEach((pause, i) => {
      const at = film[where.findLastIndex((x) => x <= i)]!.session
      if (i) expect(at).toMatchObject({ explaining: true, reached: i + 1 })
      expect(pauseOf(lesson, at)).toBe(pause)
    })
  })
  it('goes back, or jumps, to any pause, and flies the same flight from there', () => {
    for (const { session } of film.filter((x) => x.session.explaining)) {
      const again = fly(lesson, s, session, 4)
      expect(again.log).toEqual(end.log)
      expect(again.flight).toEqual(end.flight)
      expect(again.reached).toBe(lesson.pauses.length)
    }
  })
  it('knows where it is on the bar, and never goes back on it, however long the sentences last', () => {
    let last = 0
    fly(lesson, s, startLesson(lesson, s), 9, (x) => {
      const i = placeInFilm(film, x)
      expect(i).toBeGreaterThanOrEqual(last)
      expect(film[i]!.session.reached).toBe(x.reached)
      last = i
    })
    expect(last).toBe(film.length - 1)
    expect(placeInFilm(film, film[40]!.session)).toBe(40)
  })
  it('points at a place of the chart at each pause', () => {
    const corners = circuitCorners(s)
    for (const { session: x } of film.filter((m) => m.session.explaining)) {
      const pause = pauseOf(lesson, x)
      const points = markedAt(s, corners, pause, x)
      expect(points.length, pause.title).toBeGreaterThan(0)
      for (const p of points) expect(Number.isFinite(p.x + p.y)).toBe(true)
    }
  })
  it('is the same flight as an exercise: weather, arrival and wingmen', () => {
    const own = { callsign: { name: 'Ninja' } }
    const mine = lessonScenario(lesson, { ...own, slips: true })
    const quiet = lessonScenario(lesson, own)
    expect(mine.callsign.short).toBe('Ninja')
    // Who is there has another name, and the lesson keeps its own flight.
    if (hasOthers(lesson)) return expect(othersAt(mine, 200).map((x) => x.callsign)).not.toContain('Ninja')
    expect(allWho(mine, 'laps')).toEqual([])
    expect(startLive(mine).flight).toEqual(film[0]!.session.flight)
    // Answering the others is possible, and nobody makes a mistake.
    const [a, b] = [mine, quiet].map((x) => flyLiveOn(x, startLive(x)))
    expect(a!.log).toEqual(b!.log)
    expect(a!.faults).toEqual([])
  })
})

/** The times of the others are set for each aircraft of the pilot: these flights have to meet. */
describe.each(all.filter(hasOthers).map((x) => [x.id, x] as const))('the others are there in time: %s', (id, lesson) => {
  const { aircraft } = lessonScenario(lesson).exercise
  it.each(aircraft.flatMap((name) => [2, 4, 9].map((sentenceS) => [name, sentenceS] as const)))('%s, sentences of %i seconds', (name, sentenceS) => {
    // In the app, the pilot may answer the others.
    const s = lessonScenario(lesson, { aircraft: name, slips: true })
    const seen: string[] = []
    const end = fly(lesson, s, startLesson(lesson, s), sentenceS, (x) => x.explaining && seen.push(pauseOf(lesson, x).title))
    expect(end.phase).toBe('finished')
    expect(end.faults).toEqual([])
    expect(seen).toEqual(lesson.pauses.map((x) => x.title))
    expect(end.slips.map((x) => x.kind).concat(end.slip ? [end.slip.kind] : []).slice(0, 4)).toEqual(lesson.pauses.flatMap((x) => x.mistake ?? []).slice(0, 4))
    // The leg that the pilot gives does not depend on the time of the sentences: its card says it.
    if (id === 'erreurs-des-autres') expect(end.log.some((x) => x.text.replaceAll('\u00a0', ' ').includes('Archer en base 07, numéro 2 derrière moi'))).toBe(true)
    const gone = end.route.map((_, i) => stepAt(s, end.route, i).id)
    expect(gone.filter((x) => x === 'go-around')).toHaveLength(id === 'remise-de-gaz' ? 1 : 0)
    expect(gone.filter((x) => x === 'delay')).toHaveLength(id === 'retardement-360' ? 1 : 0)
  })
})

it('the go-around: nobody lands on a runway in use, and the other aircraft leaves it', () => {
  const lesson = lessons['remise-de-gaz']!
  const s = lessonScenario(lesson)
  const film = lessonFilm(lesson, s)
  for (const { session: x } of film) {
    if (x.flight.onGround) throw new Error('The pilot lands')
    expect(heightFt(x.flight, s.world)).toBeGreaterThan(50)
  }
  const words = film.at(-1)!.session.log.map((x) => x.text.replaceAll('\u00a0', ' '))
  expect(words).toContain('Kobuleti, Archer, je remets les gaz.')
  // Nobody hears the pilot, so nobody answers « je maintiens ».
  expect(words.join(' ')).not.toContain('maintiens')
  expect(words).toContain('Kobuleti, Ninja, aligné 07, je décolle.')
})

it('a mistake of the others has its card, without a tower only', () => {
  const [alone, tower] = ['auto-information', 'tour-de-piste'].map((x) => loadScenario(x))
  for (const kind of ['wrongRunway', 'turn', 'final', 'runway'] as const) {
    const { lesson, card } = cardOfSlip(alone!, kind)!
    expect(lesson.id).toBe('erreurs-des-autres')
    expect(lesson.pauses[card!]!.mistake).toBe(kind)
    expect(cardOfSlip(tower!, kind)).toBeUndefined()
  }
})

it('the break: everybody lands, and the pilot speaks for the flight at the end', () => {
  const lesson = lessons['break-a-quatre-a10']!
  const s = lessonScenario(lesson)
  const end = lessonFilm(lesson, s).at(-1)!.session
  expect(end.wing).toHaveLength(3)
  for (const x of [end.flight, ...end.wing.map((w) => w.flight)]) expect(heightFt(x, s.world)).toBeLessThan(1)
  const texts = end.log.map((x) => x.text)
  expect(texts.findIndex((x) => x === 'Kobuleti, Archer, piste dégagée.')).toBeGreaterThan(texts.indexOf('Archer 4, sorti.'))
})

it('says that « autorisé » belongs to the controller, on every card where the tower says it', () => {
  // The pilot reads back an approach with this word: see its own card.
  const isApproach = (title: string) => title === 'Autorisé approche'
  let cards = 0
  for (const lesson of Object.values(lessons)) {
    const s = lessonScenario(lesson)
    for (const { exchange, pause } of cardsOf(lesson, s, lessonFilm(lesson, s))) {
      if (!exchange.some((x) => x.who === 'tower' && x.text.includes('autorisé')) || isApproach(pause.title)) continue
      const rule = lesson.id.startsWith('approche-') ? /Pour l'atterrissage, on ne répète pas « autorisé » : ce mot est réservé au contrôleur\.$/ : /^Ne répétez jamais « autorisé » : ce mot est réservé au contrôleur\. Vous /
      expect(pause.doing, pause.title).toMatch(rule)
      cards++
    }
  }
  expect(cards).toBe(12)
  for (const x of Object.values(lessons).filter((l) => !l.id.startsWith('approche-')).flatMap((l) => l.pauses)) {
    if (x.title.startsWith('Autorisé')) expect(x.doing, x.title).toMatch(/^Ne répétez jamais « autorisé »/)
    expect([x.gist, x.doing].join(' '), x.title).not.toContain("répétez l'autorisation")
  }
})

describe('each pause is where its text says', () => {
  const NM = 1852
  const cardsBy = (id: string) => {
    const s = lessonScenario(lessons[id]!)
    const film = lessonFilm(lessons[id]!, s)
    const at = (title: string) => {
      const card = cardsOf(lessons[id]!, s, film).find((x) => x.pause.title === title)!
      const { flight } = card.session
      const { along, out } = inCircuit(s, flight)
      return { ...flight, orders: card.orders, along: along / NM, out: out / NM, fromRunwayDeg: turnTo(s.world.runway.deg, flight.headingDeg), turns: isTurning(flight), marks: markedAt(s, circuitCorners(s), card.pause, card.session) }
    }
    return { s, film, at }
  }
  const near = (value: number, wanted: number, room: number) => expect(Math.abs(value - wanted), `${value} for ${wanted}`).toBeLessThanOrEqual(room)

  it.each(['tour-de-piste-a10', 'arrivee-circuit-a10'])('in the circuit of %s', (id) => {
    const { at } = cardsBy(id)
    const downwind = at(id === 'tour-de-piste-a10' ? 'Vent arrière' : 'Début de vent arrière')
    for (const [leg, deg, kt] of [[downwind, 180, 220], [at('Base'), 270, 180], [at('Finale'), 0, 140]] as const) {
      near(turnTo(deg, leg.fromRunwayDeg), 0, 11)
      // After the arrival, the aircraft levels off right there.
      near(leg.altitudeFt, 1000, leg === downwind ? 20 : 10)
      near(leg.speedKt, kt, 2)
    }
    expect(at('Finale')).toMatchObject({ speedBrake: 0.4, flapsDeg: 20, gearDown: true })
    const slow = at('Fin de vent arrière')
    near(slow.speedKt, 220, 1)
    expect(slow.along).toBeLessThan(-1)
    expect(slow.gearDown).toBe(false)
    expect(slow.orders.speedKt).toBe(180)
    const turn = at('Virer en base')
    near(turn.speedKt, 180, 1)
    near(-turn.along, turn.out, 0.05)
    expect(turn).toMatchObject({ gearDown: true, flapsDeg: 7, turns: false })
  })
  it('on the way from above the airfield', () => {
    const { at } = cardsBy('arrivee-circuit-a10')
    near(at("S'annoncer de loin").altitudeFt, 4500, 5)
    for (const title of ['Verticale terrain', 'Virage large', 'Regarder avant de descendre', 'Descendre']) near(at(title).altitudeFt, 3000, 5)
    expect(at("S'annoncer de loin").out).toBeGreaterThan(9)
    near(at('Verticale terrain').out, 1.35, 0.05)
    near(at('Virage large').out, 0, 0.15)
    // In the wide turn, not before it.
    for (const [a, b] of [['Virage large', 'Regarder avant de descendre'], ['Regarder avant de descendre', 'Descendre']] as const) expect(turnTo(at(a).fromRunwayDeg, at(b).fromRunwayDeg)).toBeGreaterThan(30)
    expect(at('Descendre').t - at('Regarder avant de descendre').t).toBeLessThan(20)
    expect(at('Descendre').orders.vertical).toMatchObject({ ft: 1000 })
  })
  it('in the break', () => {
    const { at } = cardsBy('break-a-quatre-a10')
    near(at('Descendre vers la zone').altitudeFt, 3000, 5)
    const { s, film } = cardsBy('break-a-quatre-a10')
    const enters = film.find(({ session: { flight } }) => inside(s.zone!.corners, flight))!.session.flight
    expect(enters.altitudeFt).toBeLessThanOrEqual(2000)
    expect(enters.t).toBeGreaterThan(at('Descendre vers la zone').t)
    near(at("Vers l'initial").altitudeFt, 1650, 200)
    near(at("Vers l'initial").out, 0, 0.1)
    near(at('Initial').altitudeFt, 1500, 10)
    near(at('Initial').along, -3, 0.05)
    near(at('Break').along, 0, 0.05)
    const turn = at('Dernier virage')
    near(-turn.along, turn.out, 0.05)
    expect(turn.marks).toHaveLength(3)
    near(at('Laisser de la piste').speedKt, 140, 2)
  })
})

describe('from the report, the pilot sees the lesson again', () => {
  const indexOf = (s: ReturnType<typeof loadScenario>, id: string) => s.exercise.steps.findIndex((x) => x.id === id)
  const about = (s: ReturnType<typeof loadScenario>, route: readonly number[], id: string) => {
    const place = cardOfStep(s, route, indexOf(s, id))
    return place && [place.lesson.id, place.lesson.pauses[place.card!]!.title]
  }
  const flownAs = (id: string) => {
    const s = lessonScenario(lessons[id]!)
    return { s, route: lessonFilm(lessons[id]!, s).at(-1)!.session.route }
  }

  /** These ones only explain the steps before the arrival: the lesson of the flight is the one of its arrival. */
  const isWhole = (x: Lesson) => Boolean(x.reviews[x.exercise]?.through.length)
  // A lesson about the others explains their mistakes, and no whole flight.
  it.each(all.filter((x) => isWhole(x) && !hasOthers(x)).map((x) => x.id))('the flight of %s', (id) => {
    const { s, route } = flownAs(id)
    expect(lessonOfFlight(s, route)?.id).toBe(id)
    // Each message, and not only the first one of its step.
    const lines = script(s, wholeRouteOf(s, lessonFilm(lessons[id]!, s).at(-1)!.session))
    for (const { exchange, pause } of cardsOf(lessons[id]!, s, lessonFilm(lessons[id]!, s))) for (const { who, line } of exchange) {
      if (who !== 'pilot' || line < 0) continue
      const { step, nth } = lines[line]!.id
      const place = cardOfStep(s, route, step, nth)!
      expect(place.lesson.pauses[place.card!]).toBe(pause)
    }
  })
  it('a return from a mission: its own cards, then the ones of the arrival', () => {
    for (const lesson of all.filter((x) => x.flight.mission)) for (const exercise of Object.keys(lesson.reviews)) for (const wingmen of [0, 1, 3] as const) {
      const s = loadScenario(exercise, undefined, { start: 'arrival', from: 'west', weatherKnown: true, others: [], mission: true, wingmen })
      const session = flyLiveOn(s, startLive(s))
      const where = `${exercise} ${wingmen}`
      expect(lessonOfFlight(s, session.route)?.id, where).not.toBe(lesson.id)
      const cards = script(s, session.route).filter((x) => x.who === 'pilot').map(({ id }) => cardOfStep(s, session.route, id.step, id.nth)!)
      const first = cards.findIndex((x) => x.lesson !== lesson)
      expect(cards.slice(0, first).map((x) => x.card), where).toEqual(lesson.pauses.slice(0, wingmen ? -1 : lesson.pauses.findIndex((x) => x.step !== 'mission')).map((_, i) => i))
      expect(cards.slice(first).filter((x) => x.lesson === lesson), where).toEqual([])
      expect(about(s, session.route, wingmen ? 'lead-tune' : 'tune'), where).toEqual([lesson.id, 'Changer de fréquence'])
    }
  })
  it('a circuit with the tower: its own lesson, and the other one for what is only flown', () => {
    const s = loadScenario('tour-de-piste')
    const { route } = flyLiveOn(s, startLive(s))
    expect(about(s, route, 'final')).toEqual(['tour-de-piste-tour', 'Finale'])
    expect(about(s, route, 'abeam')).toEqual(['tour-de-piste-a10', 'Fin de vent arrière'])
  })
  it('an arrival that the tower lets in at once', () => {
    const s = loadScenario('tour-de-piste', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [] })
    const { route } = flyLiveOn(s, startLive(s))
    const lines = script(s, route).filter((x) => x.who === 'pilot' && x.stepIndex === 1).map((x) => x.id)
    expect(route.map((x) => s.exercise.steps[x]!.id)[1]).toBe('to-point')
    const titles = lines.map((x) => cardOfStep(s, route, x.step, x.nth)!).map((x) => x.lesson.pauses[x.card!]!.title)
    expect([...new Set(titles)]).toEqual(['Rappeler au point', 'Entrer dans la zone'])
  })
  it('at Kobuleti with a controller: the tower from the first call, and the lesson flies there', () => {
    const s = loadScenario('tour-kobuleti', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [] })
    const { route } = flyLiveOn(s, startLive(s))
    expect(lessonOfFlight(s, route)?.id).toBe('arrivee-tour')
    const lines = script(s, route).filter((x) => x.who === 'pilot' && x.stepIndex === 0).map((x) => x.id)
    const titles = lines.map((x) => cardOfStep(s, route, x.step, x.nth)!).map((x) => x.lesson.pauses[x.card!]!.title)
    expect([...new Set(titles)]).toEqual(['Appeler avant la zone', "Dire d'où vous venez", 'Collationner'])
    const seen = lessonSeen(lessons['arrivee-tour']!, s, true)
    expect(seen.example).toBeUndefined()
    expect(seen.scenario).toMatchObject({ airfield: { id: 'kobuleti' }, gate: s.gate })
  })
  it('from the parking of Kobuleti with a controller: the lessons of the tower, flown there', () => {
    const of = (x: Partial<Flight>, says?: string) => {
      const s = loadScenario('tour-kobuleti', undefined, { start: 'parking', weatherKnown: true, others: [], ...x })
      const { route } = flyLiveOn(s, { ...startLive(s), ...(says && { intent: says }) })
      const lesson = lessonOfFlight(s, route)!
      const seen = lessonSeen(lesson, s, true)
      expect(seen.example).toBeUndefined()
      expect(seen.scenario).toMatchObject({ airfield: { id: 'kobuleti' }, runway: s.runway, gate: s.gate })
      expect(lessonFilm(lesson, seen.scenario).at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
      return lesson.id
    }
    for (const gate of ['East', 'South']) {
      expect(of({ gate })).toBe('tour-de-piste-tour')
      expect(of({ gate }, 'point')).toBe('depart-tour')
      expect(of({ gate, first: 'Ninja' }, 'point')).toBe('depart-derriere-tour')
      expect(of({ gate, wingmen: 3 })).toBe('depart-patrouille-tour')
    }
  })
  it('a step under another name, or in another lesson', () => {
    const arrival = flownAs('arrivee-circuit-a10')
    expect(about(arrival.s, arrival.route, 'direct-final')).toEqual(['arrivee-circuit-a10', 'Finale'])
    const inBreak = flownAs('break-a-quatre-a10')
    expect(about(inBreak.s, inBreak.route, 'lead-initial')).toEqual(['break-a-quatre-a10', 'Initial'])
    expect(about(inBreak.s, inBreak.route, 'roll-out')).toEqual(['tour-de-piste-a10', 'Piste dégagée'])
  })
  it('« airborne », on the ground run or after a touch: the card about what the pilot did next', () => {
    const s = loadScenario('auto-information')
    const [take, touch, crosswind, leave, points] = ['airborne', 'touch-and-go', 'crosswind', 'leave', 'exit-point'].map((x) => indexOf(s, x)) as [number, number, number, number, number]
    for (const out of [leave, points]) {
      expect(about(s, [take, crosswind, touch, out], 'touch-and-go')).toEqual(['depart', 'Dire que vous partez'])
      expect(about(s, [take, crosswind, touch, out], 'airborne')).toEqual(['tour-de-piste-a10', 'Airborne'])
      expect(about(s, [take, out], 'airborne')).toEqual(['depart', 'Dire que vous partez'])
    }
    expect(about(s, [take, crosswind, touch, crosswind], 'touch-and-go')).toEqual(['tour-de-piste-a10', 'Airborne'])
  })
  it('a departure', () => {
    const s = loadScenario('auto-information')
    const upTo = wholeRoute(s, [firstStep(s)])
    const route = wholeRoute(s, upTo.slice(0, upTo.indexOf(indexOf(s, 'airborne')) + 1), { intent: 'leave' })
    expect(route).toContain(indexOf(s, 'zone-exit'))
    expect(lessonOfFlight(s, route)?.id).toBe('depart')
    expect(about(s, route, 'zone-exit')).toEqual(['depart', 'Sortie de zone'])
    expect(about(s, route, 'line-up')).toEqual(['depart', "Point d'attente"])
  })
})

describe('a lesson in the flight of the pilot', () => {
  it.each(all.filter(hasOthers).map((x) => [x.id, x] as const))('%s keeps its own weather, with the aircraft and the callsign of the pilot', (_, lesson) => {
    const mine = flightOf(flights[1], 0, 'auto-information')
    const { scenario: s, example } = lessonSeen(lesson, mine, true)
    expect(example).toBe(s.exercise.controlled ? 'tower' : 'runway')
    expect(s).toMatchObject({ runway: '07', wind: lessonScenario(lesson).wind })
    expect(s.callsign.short).toBe('Ninja')
    const end = lessonFilm(lesson, s).at(-1)!.session
    expect(end).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
    for (const said of end.log) expect(unlisted(soundOf(s, said))).toEqual([])
  })

  /** Both runways, each direction, a light wind and the strongest ones on each side. */
  const flights = [
    { from: 'south', fromDeg: 104, kt: 15, runway: '07' },
    { from: 'north', fromDeg: 204, kt: 15, runway: '25' },
    { from: 'east', fromDeg: 64, kt: 5, runway: '07' },
    { from: 'east', fromDeg: 284, kt: 15, runway: '25' },
    { from: 'west', fromDeg: 24, kt: 15, runway: '07' },
    { from: 'west', fromDeg: 244, kt: 5, runway: '25' },
  ] as const
  /** With the tower, the wind goes by tens of degrees, and stays within 40° of the runway. */
  const towerFlightOf = ({ from, fromDeg, kt }: (typeof flights)[number], start: 'parking' | 'arrival', gate?: string, exercise = 'tour-de-piste', mission?: true) =>
    loadScenario(exercise, undefined, { start, from, gate, mission, weatherKnown: true, others: [], wind: { fromDeg: { 24: 40, 204: 220 }[fromDeg as number] ?? Math.ceil(fromDeg / 10) * 10, kt }, callsign: { name: 'Ninja' } })
  const flightOf = ({ from, fromDeg, kt }: (typeof flights)[number], wingmen: 0 | 1 | 3 = 0, exercise = 'auto-information', mission?: true) =>
    loadScenario(exercise, { wind: { fromDeg, kt }, temperatureC: 21, dewPointC: 9, qnhHpa: 1009 }, { start: 'arrival', from, weatherKnown: true, others: [{ callsign: { short: 'Bengal', spoken: 'Bengal' }, before: { call: 0, s: 10 } }], callsign: { name: 'Ninja' }, wingmen, mission })
  const NM = 1852

  // The ones of Batumi, with its own runways, are in `batumi.test.ts`. The approaches have one runway and one direction: see `ils.test.ts` and `tacan.test.ts`.
  // The ones about the others keep their own flight: see below.
  describe.each(all.filter((x) => !hasOthers(x) && x.exercise !== 'tour-batumi-deux-sens' && !x.exercise.startsWith('approche-')).map((x) => [x.id, x] as const))('%s', (_, lesson) => {
    // A mission ends where no mountain is in the way.
    it.each(flights.filter((x) => !lesson.flight.mission || x.from === 'west'))('from the $from, wind $fromDeg° $kt kt', (flight) => {
      const mine = loadScenario(lesson.exercise).exercise.controlled ? towerFlightOf(flight, lesson.flight.start, undefined, lesson.exercise, lesson.flight.mission) : flightOf(flight, lesson.flight.wingmen, lesson.exercise, lesson.flight.mission)
      const { scenario: s, example } = lessonSeen(lesson, mine, true)
      expect(example).toBeUndefined()
      expect(s).toMatchObject({ runway: flight.runway, conditions: mine.conditions, wingmen: lesson.flight.wingmen ?? 0 })
      expect(allWho(s, 'laps')).toEqual([])
      expect(s.callsign.short).toBe('Ninja')
      if (lesson.flight.start === 'arrival') expect(s.from).toBe(flight.from)

      const film = lessonFilm(lesson, s)
      const end = film.at(-1)!.session
      expect(end).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
      for (const { session: x } of film) expect(warnings(x.flight, s.world.performance)).toEqual([])
      for (const said of end.log) {
        const sound = soundOf(s, said)
        expect(unlisted(sound)).toEqual([])
      }

      // The texts name a height, a speed and a place: they are the same whatever the wind and the direction.
      const at = Object.fromEntries(cardsOf(lesson, s, film).map(({ pause, session: x }) => {
        if (!s.exercise.controlled) expect(stepOf(s, x), pause.title).toBe(pause.step)
        const { along, out } = inCircuit(s, x.flight)
        return [pause.title, { ...x.flight, along: along / NM, out: out / NM, off: Math.abs(turnTo(s.world.runway.deg, x.flight.headingDeg)) }]
      }))
      const is = (title: string, ft: number, kt: number) => {
        if (!at[title]) return
        // From a reporting point, it joins this leg while coming down.
        if (title === 'Vent arrière' && s.gate && s.start === 'arrival') {
          expect(at[title].altitudeFt).toBeGreaterThan(ft - 10)
          expect(at[title].altitudeFt).toBeLessThanOrEqual(s.transitMaxFt!)
          ft = at[title].altitudeFt
        }
        // It levels off where it reaches the downwind leg.
        expect(Math.abs(at[title].altitudeFt - ft), title).toBeLessThan(title === 'Début de vent arrière' ? 20 : 10)
        expect(Math.abs(at[title].speedKt - kt), title).toBeLessThan(3)
      }
      for (const title of ["S'annoncer de loin", 'Annoncer la patrouille']) is(title, 4500, 250)
      for (const title of ['Verticale terrain', 'Descendre vers la zone']) is(title, 3000, 250)
      for (const title of ['Virage large', 'Regarder avant de descendre', 'Descendre']) is(title, 3000, 220)
      for (const title of ['Vent arrière', 'Début de vent arrière', 'Fin de vent arrière']) is(title, s.patternAltitudeFt, 220)
      for (const title of ['Virer en base', 'Base', 'Dernier virage']) is(title, s.patternAltitudeFt, 180)
      for (const title of ['Initial', 'Break']) is(title, 1500, 250)
      is('Finale', s.patternAltitudeFt, 140)
      for (const title of ['Virer en base', 'Dernier virage']) if (at[title]) expect(Math.abs(-at[title].along - at[title].out), title).toBeLessThan(0.06)
      if (at['Verticale terrain']) expect(Math.hypot(at['Verticale terrain'].along - 0.65, at['Verticale terrain'].out)).toBeLessThan(1.5)
      if (at["Vers l'initial"]) {
        expect(Math.abs(at["Vers l'initial"].out)).toBeLessThan(0.4)
        expect(at["Vers l'initial"].off).toBeLessThan(15)
        // From the other side, it first goes over the zone, above its ceiling: that is not inside.
        const { t: descends } = at['Descendre vers la zone']!
        for (const { session: { flight: x } } of film) if (x.t < descends && inside(s.zone!.corners, x)) expect(x.altitudeFt).toBeGreaterThan(s.zone!.ceilingFt)
        const enters = film.find(({ session: { flight: x } }) => x.t > descends && inside(s.zone!.corners, x))!.session.flight
        expect(enters.altitudeFt).toBeLessThanOrEqual(s.transitMaxFt!)
      }
    })
  })

  it.each(['OQIZO', 'UMZEL', 'ZINDE'])('a departure with the tower goes out by the point of the pilot: %s', (gate) => {
    for (const flight of flights.slice(0, 2)) {
      const { scenario: s } = lessonSeen(lessons['depart-tour']!, towerFlightOf(flight, 'parking', gate), true)
      const film = lessonFilm(lessons['depart-tour']!, s)
      expect(film.at(-1)!.session.faults).toEqual([])
      const out = cardsOf(lessons['depart-tour']!, s, film).find((x) => x.pause.title === 'Au point de sortie')!
      expect(out.said!.text).toContain(s.gate!.said)
      expect(markedAt(s, circuitCorners(s), out.pause, out.session)).toEqual([s.gate])
      expect(Math.hypot(out.session.flight.x - s.gate!.x, out.session.flight.y - s.gate!.y)).toBeLessThan(2.3 * NM)
      expect(s.gate!.name).toBe(gate)
    }
  })
  it('gives the briefing for the aircraft and the wind of the pilot, and its sound is there', () => {
    const lesson = lessons['depart-a-quatre']!
    const sides = flights.map((x) => {
      const { scenario: s } = lessonSeen(lesson, flightOf(x, 3), true)
      const film = lessonFilm(lesson, s)
      const { text } = cardsOf(lesson, s, film).find((x) => x.pause.briefing)!.said!
      expect(text).toContain(`rotation ${s.aircraft.rotateKt.value}. Le 4 annonce airborne.`)
      expect(unlisted(soundOf(s, { who: 'pilot', text }))).toEqual([])
      // Where they really are, once lined up.
      const { flight, wing } = film.find(({ session: x }) => stepOf(s, x) === 'lead-take-off')!.session
      const onLeft = (p: typeof flight) => onAxis(s.world.runway, p).right < 0
      const odd = onLeft(flight)
      expect([onLeft(wing[1]!.flight), onLeft(wing[0]!.flight), onLeft(wing[2]!.flight)]).toEqual([odd, !odd, !odd])
      expect(text).toContain(odd ? 'Impair à gauche. Run up' : 'Impair à droite. Run up')
      return odd
    })
    expect(new Set(sides).size).toBe(2)
    expect(briefingText(lessonScenario(lesson), lesson.pauses.find((x) => x.briefing)!.briefing!.value)).toBe('Briefing décollage. Impair à gauche. Run up à mon annonce. Décollage à 5 secondes, rotation 135. Le 4 annonce airborne.')
  })

  it('never gives the runway away: until the pilot knows it, it is the example, and says so', () => {
    const lesson = lessons['arrivee-circuit-a10']!
    for (const { conditions } of flights.map((x) => flightOf(x))) {
      const s = loadScenario('auto-information', conditions, { start: 'arrival', from: 'north', weatherKnown: false, others: [] })
      const { route } = startLive(s)
      expect(knowsRunway(s, route)).toBe(false)
      const seen = lessonSeen(lesson, s, knowsRunway(s, route))
      expect(seen).toMatchObject({ example: 'runway', scenario: { runway: '07', wind: lesson.flight.conditions!.wind, from: 'south' } })
      expect(seen.scenario.callsign).toEqual(s.callsign)
    }
  })
  it('is flown in the aircraft of the pilot', () => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [], aircraft: 'f16c' })
    const seen = lessonSeen(lessons['arrivee-circuit-a10']!, s, true)
    expect(seen).toMatchObject({ scenario: { aircraft: { id: 'f16c' }, runway: s.runway } })
    expect(exampleText(seen)).toBeUndefined()
  })
  it('with a tower, elsewhere, it is always the example', () => {
    const s = loadScenario('tour-de-piste')
    const { scenario, example } = lessonSeen(lessons['tour-de-piste-a10']!, s, true)
    expect(example).toBe('field')
    expect(scenario.airfield.id).toBe('kobuleti')
  })
  it('takes the wingmen of the pilot for a departure, and says how they take off', () => {
    const lesson = lessons['depart-a-quatre']!
    const flying = (wingmen: 1 | 3, together = false) => {
      const seen = lessonSeen(lesson, loadScenario('auto-information', undefined, { start: 'parking', weatherKnown: true, others: [], wingmen, together }), true)
      expect(seen).toEqual({ scenario: seen.scenario })
      const { scenario: s } = seen
      const film = lessonFilm(lesson, s)
      expect(film.at(-1)!.session).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
      const cards = cardsOf(lesson, s, film)
      const words = cards.flatMap(({ pause: x, said }) => [x.title, x.gist, x.doing, x.why, x.note ?? '', said?.text ?? '']).map(s.interpolate).join(' ').replaceAll('\u00a0', ' ')
      return { words, briefing: cards.find((x) => x.pause.briefing)!.said!.text }
    }
    expect(flying(3).words).toContain('« 4, airborne »')
    const two = flying(1)
    expect(two.words).not.toMatch(/quatre|[34], |« [34] »|ailiers/)
    expect(two.words).toContain('« 2, airborne »')
    expect(two.words).toContain("à 5 secondes d'écart")
    expect(two.briefing).toMatch(/Décollage à 5 secondes, rotation 135\. Le 2 annonce airborne\.$/)
    const together = flying(1, true)
    expect(together.words).not.toMatch(/quatre|ailiers|secondes d'écart/)
    expect(together.words).toContain('Vous décollez ensemble.')
    expect(together.briefing).toMatch(/Décollage ensemble, rotation 135\. Le 2 annonce airborne\.$/)
  })
  it('by the reporting points, a leader joins as their flight has to', () => {
    const lesson = lessons['arrivee-points']!
    const saidBy = (wingmen: 0 | 1 | 3, weatherKnown = true) => {
      const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'south', points: true, weatherKnown, others: [], wingmen })
      const seen = lessonSeen(lesson, s, weatherKnown)
      expect(seen.planes).toBeUndefined()
      const card = cardsOf(lesson, seen.scenario, lessonFilm(lesson, seen.scenario))[1]!
      return { text: card.said!.text, note: card.pause.note!, doing: card.pause.doing }
    }
    expect(saidBy(0).text).toMatch(/un A-10 au point .*début de vent arrière/)
    expect(saidBy(1).text).toMatch(/deux A-10 au point .*début de vent arrière/)
    expect(saidBy(1).note).not.toMatch(/finale/)
    for (const known of [true, false]) {
      expect(saidBy(3, known).text).toMatch(/quatre A-10 au point .*à l'initial 07 pour un break/)
      expect(saidBy(3, known).doing).not.toMatch(/vent arrière/)
      expect(saidBy(3, known).note).toMatch(/^À quatre, il faut un break/)
    }
  })
  it('says how many aircraft it shows, when the pilot has another number of them', () => {
    const seen = (id: string, wingmen: 0 | 1 | 3) =>
      exampleText(lessonSeen(lessons[id]!, loadScenario('auto-information', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [], wingmen }), true))
    expect(seen('break-a-quatre-a10', 0)).toBe('Exemple de la leçon, à quatre avions')
    expect(seen('break-a-quatre-a10', 1)).toBe('Exemple de la leçon, à quatre avions')
    expect(seen('break-a-quatre-a10', 3)).toBeUndefined()
    expect(seen('arrivee-circuit-a10', 1)).toBe('Exemple de la leçon, avec un seul avion')
    expect(seen('arrivee-circuit-a10', 0)).toBeUndefined()
    const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'south', weatherKnown: false, others: [], wingmen: 1 })
    expect(exampleText(lessonSeen(lessons['break-a-quatre-a10']!, s, false))).toBe('Exemple de la leçon, piste 07, à quatre avions')
  })
  it('writes the sign of the holding point as it is read from the apron', () => {
    for (const x of flights) expect(flightOf(x).interpolate('{runways}')).toBe('07\u201125')
  })
})

describe('during a pause, the cards open at the one of now', () => {
  const cardsDuring = (s: ReturnType<typeof loadScenario>, announces?: string) => {
    const seen = new Map<string, string | undefined>()
    let x = startLive(s)
    if (announces) x = { ...x, intent: announces }
    const route = wholeRouteOf(s, x)
    route.forEach((_, i) => {
      const place = cardNow(s, route, i)
      seen.set(stepAt(s, route, i).id, place && `${place.lesson.id}: ${place.lesson.pauses[place.card!]!.title}`)
    })
    return seen
  }
  it('from the parking: the one of the step', () => {
    const seen = cardsDuring(loadScenario('auto-information'))
    expect(seen.get('contact')).toBe('tour-de-piste-a10: Au parking')
    expect(seen.get('base')).toBe('tour-de-piste-a10: Base')
    expect([...seen.values()]).not.toContain(undefined)
  })
  it('on arrival, alone or with three wingmen', () => {
    const arrival = (wingmen: 0 | 3) => loadScenario('auto-information', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [], wingmen })
    expect(cardsDuring(arrival(0)).get('arrival')).toBe("arrivee-circuit-a10: S'annoncer de loin")
    expect(cardsDuring(arrival(3), 'break').get('arrival')).toBe('break-a-quatre-a10: Annoncer la patrouille')
  })
  it('to a break by the overhead: on the way to the initial, the lesson of the break', () => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'south', weatherKnown: false, others: [], wingmen: 3 })
    expect(cardsDuring(s, 'break').get('leave-to-initial')).toBe('break-a-quatre-a10: Descendre vers la zone')
  })
  describe('with the tower, never the card of a message already answered', () => {
    /** The cards one after the other, if the pilot stopped the clock at each moment of the flight. */
    const read = (s: ReturnType<typeof loadScenario>, intent?: string) => {
      const titles: string[] = []
      const look = (x: LiveSession) => {
        const place = x.phase === 'flying' ? cardAt(s, x)! : undefined
        const title = place && place.lesson.pauses[place.card!]!.title
        if (title && title !== titles.at(-1)) titles.push(title)
        // The message on screen, once the pilot may say it.
        const next = script(s, wholeRouteOf(s, x))[x.lineIndex]
        if (x.phase !== 'flying' || next?.who !== 'pilot' || x.dueSinceT === undefined || !readyToTalk(s, x)) return
        const wanted = cardOfStep(s, wholeRouteOf(s, x), next.id.step, next.id.nth)!
        expect(title).toBe(wanted.lesson.pauses[wanted.card!]!.title)
      }
      const start = { ...startLive(s), ...(intent && { intent }) }
      look(start)
      expect(flyLiveOn(s, start, look)).toMatchObject({ phase: 'finished', faults: [] })
      return titles
    }
    const arrival = (id: string, waits: boolean) => loadScenario(id, undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [], waits })
    const titlesOf = (id: string, without: string[] = []) => lessons[id]!.pauses.map((x) => x.title).filter((x) => !without.includes(x))
    it('a circuit', () => expect(read(loadScenario('tour-de-piste'))).toEqual(titlesOf('tour-de-piste-tour')))
    it('a departure', () => expect(read(loadScenario('tour-de-piste'), 'point')).toEqual(titlesOf('depart-tour', ['Vers le point de sortie'])))
    it('an arrival that waits', () => expect(read(arrival('tour-de-piste', true))).toEqual(titlesOf('arrivee-tour')))
    it('an arrival that goes in', () => expect(read(arrival('tour-de-piste', false))).toEqual(titlesOf('arrivee-tour', ['Attendre au point'])))
    // The cards that go with no message are only read in the exercise of their lesson.
    it('at Kobuleti, a flight for a break', () => {
      const s = loadScenario('tour-kobuleti', undefined, { start: 'arrival', from: 'south', weatherKnown: true, others: [], wingmen: 3 })
      expect(read(s)).toEqual(titlesOf("break-tour", ["Rejoindre l'axe", "Vent arrière, en silence"]))
    })
    it('at Kobuleti', () => expect(read(arrival('tour-kobuleti', false))).toEqual(titlesOf('arrivee-tour', ['Attendre au point'])))
  })
  it('for a departure, and with the tower', () => {
    const s = loadScenario('auto-information')
    const upTo = wholeRoute(s, [firstStep(s)])
    const airborne = upTo.findIndex((x) => s.exercise.steps[x]!.id === 'airborne')
    const leaving = wholeRoute(s, upTo.slice(0, airborne + 1), { intent: 'leave' })
    leaving.forEach((_, i) => expect(cardNow(s, leaving, i)?.lesson.id).toBe('depart'))
    const tower = cardsDuring(loadScenario('tour-de-piste'))
    expect(tower.get('contact')).toBe('tour-de-piste-tour: Appeler la tour')
    expect(tower.get('final')).toBe('tour-de-piste-tour: Finale')
    // What the pilot has to say next, in the same step.
    const t = loadScenario('tour-de-piste')
    const route = wholeRouteOf(t, startLive(t))
    const place = cardNow(t, route, 0, script(t, route).filter((x) => x.stepIndex === 0 && x.who === 'pilot').at(-1)!.id.nth)!
    expect(place.lesson.pauses[place.card!]!.title).toBe('Collationner')
  })
})
