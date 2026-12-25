import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { soundFile, soundOf } from '../src/audio/lines'
import { lessons, sources } from '../src/data'
import { lessonSchema, type Lesson } from '../src/data/schema'
import { places } from '../src/exercise/history'
import { cardNow, cardOfStep, cardsOf, flyLesson, flyLessonFor, goOn, lessonRate, lessonFilm, lessonOfFlight, lessonRefs, lessonScenario, lessonSeen, lessonsOf, markedAt, pauseOf, placeInFilm, startLesson, wordsAt, type LessonSession } from '../src/exercise/lesson'
import { flyLiveOn, script, startLive, wholeRouteOf } from '../src/exercise/live'
import { circuitCorners } from '../src/exercise/reference'
import { firstStep, knowsRunway, stepAt, wholeRoute } from '../src/exercise/route'
import { inCircuit, loadScenario, runwayDirections } from '../src/exercise/scenario'
import { happened } from '../src/exercise/wingmen'
import { cosDeg, inside, turnTo } from '../src/sim/geo'
import { heightFt, isTurning, warnings } from '../src/sim/flight'

const all = Object.values(lessons)
const stepOf = (s: ReturnType<typeof lessonScenario>, x: LessonSession) => stepAt(s, x.route, x.stepIndex).id

/** Flies to the end, going on after each pause. `sentenceS`: how long the sentences last. */
function fly(lesson: Lesson, s: ReturnType<typeof lessonScenario>, session: LessonSession, sentenceS: number, visit?: (x: LessonSession) => void): LessonSession {
  visit?.(session)
  while (session.phase === 'flying') {
    session = session.explaining ? goOn(session) : flyLesson(lesson, s, session, session.onAir && session.flight.t - session.onAir.t >= sentenceS)
    visit?.(session)
    if (session.flight.t > 3000) throw new Error(`Never ends: ${stepOf(s, session)}`)
  }
  return session
}

it('there are three lessons at Kobuleti, in this order', () => {
  expect(lessonsOf('auto-information').map((x) => x.id)).toEqual(['tour-de-piste-a10', 'arrivee-circuit-a10', 'break-a-quatre-a10'])
  expect(lessonsOf('tour-de-piste')).toEqual([])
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
      for (const step of [...through, ...Object.keys(cards)]) expect(known).toContain(step)
      for (const step of Object.values(cards)) expect(lesson.pauses.map((x) => x.step)).toContain(step)
    }
    for (const step of Object.keys(lesson.announces)) expect(steps).toContain(step)
    for (const { ref } of lessonRefs(lesson.exercise)) if ('source' in ref) expect(Object.keys(sources)).toContain(ref.source)
  })
  it('has a weather that the exercise could draw', () => {
    const { windKt, offRunwayDeg, qnhHpa } = s.exercise.weather!.value
    const { deg } = runwayDirections(s.airfield).find((x) => x.name === s.runway)!
    expect(cosDeg(deg - s.wind.fromDeg)).toBeGreaterThanOrEqual(cosDeg(offRunwayDeg))
    expect(s.wind.kt).toBeGreaterThanOrEqual(windKt[0])
    expect(s.wind.kt).toBeLessThanOrEqual(windKt[1])
    expect(s.conditions!.qnhHpa).toBeGreaterThanOrEqual(qnhHpa[0])
    expect(s.conditions!.qnhHpa).toBeLessThanOrEqual(qnhHpa[1])
  })
  it('has short texts, without a hole', () => {
    for (const { title, gist, doing, why, note = '', landmark } of lesson.pauses) {
      const words = [title, gist, doing, why, note, landmark?.value ?? ''].map(s.interpolate).join(' ')
      expect(words).not.toMatch(/[{}]|AMSL/)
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
        expect(stepOf(s, x), pause.title).toBe(pause.step)
        expect(x.onAir).toBeUndefined()
        expect(wordsAt(lesson, s, x) !== undefined, pause.title).toBe(pause.at === 'call')
      }
      before = x
    })
    expect(seen).toEqual(lesson.pauses.map((x) => x.title))
    expect(last.phase).toBe('finished')
    expect(last.faults).toEqual([])
    expect(last.flight.onGround).toBe(true)
    expect(last.log.map((x) => x.text)).toEqual(end.log.map((x) => x.text))
    expect(last.log.some((x) => x.text.includes('remise de gaz'))).toBe(false)
  })
  it('begins with its first explanation, before anything moves', () => {
    const first = startLesson(lesson, s)
    expect(first).toMatchObject({ explaining: true, reached: 1 })
    expect(first.flight.t).toBe(0)
    expect(flyLesson(lesson, s, first)).toBe(first)
  })
  it('says what it has just shown', () => {
    for (const [i, { session: x }] of film.entries()) {
      const words = wordsAt(lesson, s, x)
      if (!words) continue
      const next = film.slice(i + 1).find((m) => m.session.log.length > x.log.length)!.session
      expect(next.log.at(-1)).toMatchObject({ who: 'pilot', text: words, passed: true })
    }
  })
  it('stops at each message of the pilot, to explain it', () => {
    const calls = lesson.pauses.filter((x) => x.at === 'call')
    expect(end.log.filter((x) => x.who === 'pilot')).toHaveLength(calls.length)
  })
  it('says each message at its place, not in the seconds before, and in full', () => {
    const talks = film.filter(({ session: x }, i) => x.onAir?.who === 'pilot' && x.onAir !== film[i - 1]?.session.onAir)
    expect(talks.length).toBeGreaterThan(5)
    for (const { session: x } of talks) {
      const { opens } = script(s, x.route)[x.onAir!.line]!
      if (opens) expect(happened(s, x, opens), x.onAir!.text).toBe(true)
      expect(opens ?? '').not.toMatch(/^near(?!Point)/)
      expect(x.onAir!.text).toMatch(/^(Kobuleti, )?Archer/)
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
    const { session: talking, owed } = flyLessonFor(lesson, s, goOn(startLesson(lesson, s)), 60, true)
    expect(talking.onAir).toBeDefined()
    expect(owed).toBe(0)
    expect(lessonRate(talking, { fast: 10, voices: true })).toBe(1)
    // As long as the voice is heard, the sentence is there.
    expect(flyLessonFor(lesson, s, talking, 3, true).session.onAir).toBe(talking.onAir)
    expect(lessonRate(talking, { fast: 10, voices: false })).toBe(10)
    const cut = flyLessonFor(lesson, s, talking, 1, false).session
    expect(cut.onAir).toBeUndefined()
    expect(cut.log).toEqual(talking.log)
    expect(cut.flight.t).toBeCloseTo(talking.flight.t + 1)
  })
  it('leaves time for an answer after the first call of a flight from the parking', () => {
    const pause = lesson.pauses.findIndex((x) => x.quietS)
    if (lesson.flight.start !== 'parking') return expect(pause).toBe(-1)
    expect(pause).toBe(0)
    const over = film.find(({ session: x }) => x.log.length && !x.onAir)!.session
    const next = film.find(({ session: x }) => x.reached === 2)!.session
    expect(next.flight.t - over.flight.t).toBeCloseTo(5, 0)
    expect(next.log).toHaveLength(1)
    expect(next.flight.speedKt).toBe(0)
  })
  it('has a card for each pause, with what is said there', () => {
    const cards = cardsOf(lesson, s, film)
    expect(cards.map((x) => x.pause)).toEqual(lesson.pauses)
    for (const { session, said } of cards) {
      expect(session.explaining).toBe(true)
      expect(said?.text).toBe(wordsAt(lesson, s, session))
    }
  })
  it('tells that one message is enough for the runway and the way to the parking', () => {
    const texts = lesson.pauses.filter((x) => x.note && x.step !== 'arrival').map((x) => [x.step, s.interpolate(x.note!).replaceAll('\u00a0', ' ')])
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
    expect(mine.others).toEqual([])
    expect(startLive(mine).flight).toEqual(film[0]!.session.flight)
    // Answering the others is possible, and nobody makes a mistake.
    const [a, b] = [mine, quiet].map((x) => flyLiveOn(x, startLive(x)))
    expect(a!.log).toEqual(b!.log)
    expect(a!.faults).toEqual([])
  })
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
    for (const title of ["S'annoncer de loin", 'Verticale terrain', 'Virage large', 'Regarder avant de descendre', 'Descendre']) near(at(title).altitudeFt, 3000, 5)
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

  it.each(all.map((x) => x.id))('the flight of %s', (id) => {
    const { s, route } = flownAs(id)
    expect(lessonOfFlight(s, route)?.id).toBe(id)
    for (const { step, title, at } of lessons[id]!.pauses) if (at === 'call') expect(about(s, route, step)).toEqual([id, title])
  })
  it('a circuit with the tower: what is the same there', () => {
    const s = loadScenario('tour-de-piste')
    const { route } = flyLiveOn(s, startLive(s))
    expect(lessonOfFlight(s, route)?.id).toBe('tour-de-piste-a10')
    expect(about(s, route, 'final')).toEqual(['tour-de-piste-a10', 'Finale'])
    expect(about(s, route, 'landing')).toEqual(['tour-de-piste-a10', 'Piste dégagée'])
    // The lesson says nothing there, or something else than the tower waits for.
    for (const id of ['contact', 'holding-point', 'crosswind']) expect(about(s, route, id)).toBeUndefined()
  })
  it('a step under another name, or in another lesson', () => {
    const arrival = flownAs('arrivee-circuit-a10')
    expect(about(arrival.s, arrival.route, 'direct-final')).toEqual(['arrivee-circuit-a10', 'Finale'])
    const inBreak = flownAs('break-a-quatre-a10')
    expect(about(inBreak.s, inBreak.route, 'initial')).toEqual(['break-a-quatre-a10', 'Initial'])
    expect(about(inBreak.s, inBreak.route, 'roll-out')).toEqual(['tour-de-piste-a10', 'Piste dégagée'])
  })
  it('a departure has no lesson yet', () => {
    const s = loadScenario('auto-information')
    const upTo = wholeRoute(s, [firstStep(s)])
    const route = wholeRoute(s, upTo.slice(0, upTo.indexOf(indexOf(s, 'airborne')) + 1), { intent: 'leave' })
    expect(route).toContain(indexOf(s, 'zone-exit'))
    expect(lessonOfFlight(s, route)).toBeUndefined()
    expect(about(s, route, 'zone-exit')).toBeUndefined()
    expect(about(s, route, 'line-up')).toEqual(['tour-de-piste-a10', "Point d'attente"])
  })
})

describe('a lesson in the flight of the pilot', () => {
  /** Both runways, each direction, a light wind and the strongest ones on each side. */
  const flights = [
    { from: 'south', fromDeg: 104, kt: 15, runway: '07' },
    { from: 'north', fromDeg: 204, kt: 15, runway: '25' },
    { from: 'east', fromDeg: 64, kt: 5, runway: '07' },
    { from: 'east', fromDeg: 284, kt: 15, runway: '25' },
    { from: 'west', fromDeg: 24, kt: 15, runway: '07' },
    { from: 'west', fromDeg: 244, kt: 5, runway: '25' },
  ] as const
  const flightOf = ({ from, fromDeg, kt }: (typeof flights)[number]) =>
    loadScenario('auto-information', { wind: { fromDeg, kt }, temperatureC: 21, dewPointC: 9, qnhHpa: 1009 }, { start: 'arrival', from, weatherKnown: true, others: [{ callsign: { short: 'Bengal', spoken: 'Bengal' }, before: { call: 0, s: 10 } }], callsign: { name: 'Ninja' } })
  const NM = 1852

  describe.each(all.map((x) => [x.id, x] as const))('%s', (_, lesson) => {
    it.each(flights)('from the $from, wind $fromDeg° $kt kt', (flight) => {
      const mine = flightOf(flight)
      const { scenario: s, example } = lessonSeen(lesson, mine, true)
      expect(example).toBeUndefined()
      expect(s).toMatchObject({ runway: flight.runway, conditions: mine.conditions, wingmen: lesson.flight.wingmen ?? 0, others: [] })
      expect(s.callsign.short).toBe('Ninja')
      if (lesson.flight.start === 'arrival') expect(s.from).toBe(flight.from)

      const film = lessonFilm(lesson, s)
      const end = film.at(-1)!.session
      expect(end).toMatchObject({ phase: 'finished', faults: [], reached: lesson.pauses.length })
      for (const { session: x } of film) expect(warnings(x.flight, s.world.performance)).toEqual([])
      for (const said of end.log) {
        const sound = soundOf(s, said)
        for (const line of 'parts' in sound ? sound.parts : [sound]) expect(existsSync(`public/audio/${soundFile(line, true)}`), line.text).toBe(true)
      }

      // The texts name a height, a speed and a place: they are the same whatever the wind and the direction.
      const at = Object.fromEntries(cardsOf(lesson, s, film).map(({ pause, session: x }) => {
        expect(stepOf(s, x), pause.title).toBe(pause.step)
        const { along, out } = inCircuit(s, x.flight)
        return [pause.title, { ...x.flight, along: along / NM, out: out / NM, off: Math.abs(turnTo(s.world.runway.deg, x.flight.headingDeg)) }]
      }))
      const is = (title: string, ft: number, kt: number) => {
        if (!at[title]) return
        // It levels off where it reaches the downwind leg.
        expect(Math.abs(at[title].altitudeFt - ft), title).toBeLessThan(title === 'Début de vent arrière' ? 20 : 10)
        expect(Math.abs(at[title].speedKt - kt), title).toBeLessThan(3)
      }
      for (const title of ["S'annoncer de loin", 'Verticale terrain', 'Annoncer la patrouille', 'Descendre vers la zone']) is(title, 3000, 250)
      for (const title of ['Virage large', 'Regarder avant de descendre', 'Descendre']) is(title, 3000, 220)
      for (const title of ['Vent arrière', 'Début de vent arrière', 'Fin de vent arrière']) is(title, 1000, 220)
      for (const title of ['Virer en base', 'Base', 'Dernier virage']) is(title, 1000, 180)
      for (const title of ['Initial', 'Break']) is(title, 1500, 250)
      is('Finale', 1000, 140)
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

  it('never gives the runway away: until the pilot knows it, it is the example, and says so', () => {
    const lesson = lessons['arrivee-circuit-a10']!
    for (const { conditions } of flights.map(flightOf)) {
      const s = loadScenario('auto-information', conditions, { start: 'arrival', from: 'north', weatherKnown: false, others: [] })
      const { route } = startLive(s)
      expect(knowsRunway(s, route)).toBe(false)
      const seen = lessonSeen(lesson, s, knowsRunway(s, route))
      expect(seen).toMatchObject({ example: 'runway', scenario: { runway: '07', wind: lesson.flight.conditions.wind, from: 'south' } })
      expect(seen.scenario.callsign).toEqual(s.callsign)
    }
  })
  it('stays in its own aircraft, and says so to a pilot who flies another one', () => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', from: 'north', weatherKnown: true, others: [], aircraft: 'f16c' })
    expect(lessonSeen(lessons['arrivee-circuit-a10']!, s, true)).toMatchObject({ example: 'aircraft', scenario: { aircraft: { id: 'a10c' }, runway: s.runway } })
  })
  it('with a tower, elsewhere, it is always the example', () => {
    const s = loadScenario('tour-de-piste')
    const { scenario, example } = lessonSeen(lessons['tour-de-piste-a10']!, s, true)
    expect(example).toBe('field')
    expect(scenario.airfield.id).toBe('kobuleti')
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
  it('for a departure, or before the lesson has something to say with the tower: none', () => {
    const s = loadScenario('auto-information')
    const upTo = wholeRoute(s, [firstStep(s)])
    const airborne = upTo.findIndex((x) => s.exercise.steps[x]!.id === 'airborne')
    const leaving = wholeRoute(s, upTo.slice(0, airborne + 1), { intent: 'leave' })
    leaving.forEach((_, i) => expect(cardNow(s, leaving, i)).toBeUndefined())
    const tower = cardsDuring(loadScenario('tour-de-piste'))
    expect(tower.get('contact')).toBeUndefined()
    expect(tower.get('final')).toBe('tour-de-piste-a10: Finale')
  })
})
