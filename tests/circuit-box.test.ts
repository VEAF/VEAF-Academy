import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useCircuit } from '../src/components/useCircuit'
import { circuitCorners, circuitOutline, flyPerfectly, neutralCorners } from '../src/exercise/reference'
import { lineNow, lineOver, rightMessage, speak, startLive, tickLive } from '../src/exercise/live'
import { circuitGivesRunway, knowsRunway, stepAt } from '../src/exercise/route'
import { inCircuit, loadScenario } from '../src/exercise/scenario'
import { chooseAction, leaveRadio, messageMissed, messagePassed, startSession, tick } from '../src/exercise/session'
import { ui } from '../src/ui'

describe('the box of the circuit, in an exercise', () => {
  const box = (wanted = true, exam = false) => {
    const gives = ref(true)
    return { gives, ...useCircuit(ref(wanted), () => gives.value, { exam }) }
  }
  it('unticks by itself, says why, and comes back with the runway', () => {
    const { gives, shown, note } = box()
    expect([shown.value, note.value]).toEqual([false, ui.circuitHidden])
    gives.value = false
    expect([shown.value, note.value]).toEqual([true, undefined])
  })
  it('does what the pilot says when they tick it again', () => {
    const { gives, shown, note } = box()
    shown.value = true
    expect([shown.value, note.value]).toEqual([true, undefined])
    gives.value = false
    expect(shown.value).toBe(true)
  })
  it('stays unticked for a pilot who does not want it, without a reason to give', () => {
    const { gives, shown, note } = box()
    shown.value = true
    shown.value = false
    expect(note.value).toBeUndefined()
    gives.value = false
    expect(shown.value).toBe(false)
  })
  it('has nothing to hide with a neutral circuit, even in an exam: it only says when the names come', () => {
    for (const exam of [false, true]) {
      const gives = ref(true)
      const { shown, note, locked } = useCircuit(ref(true), () => gives.value, { exam, neutral: true })
      expect([shown.value, note.value, locked.value]).toEqual([true, ui.circuitNeutral, false])
      shown.value = false
      expect([shown.value, note.value]).toEqual([false, undefined])
      shown.value = true
      gives.value = false
      expect([shown.value, note.value]).toEqual([true, undefined])
    }
  })
  it('is locked in an exam until the runway is known, then it is up to the pilot', () => {
    const { gives, shown, note, locked } = box(false, true)
    expect([shown.value, note.value, locked.value]).toEqual([false, ui.circuitHidden, true])
    shown.value = true
    expect(shown.value).toBe(false)
    gives.value = false
    expect([shown.value, note.value, locked.value]).toEqual([true, undefined, false])
  })
})

describe('the neutral circuit', () => {
  const flight = (deg: number, aircraft?: string, other = {}) =>
    loadScenario('auto-information', { wind: { fromDeg: deg, kt: 12 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }, { start: 'parking', weatherKnown: true, others: [], aircraft, ...other } as never)
  it.each(loadScenario('auto-information').exercise.aircraft)('is the same picture for both runways: %s', (plane) => {
    const [a, b] = [flight(70, plane), flight(250, plane)]
    expect([a.runway, b.runway]).toEqual(['07', '25'])
    const [x, y] = [circuitOutline(neutralCorners(a)!), circuitOutline(neutralCorners(b)!)]
    expect(x.length).toBe(y.length)
    // In the same order too: the dashes begin at the same place.
    x.forEach((p, i) => expect(Math.hypot(p.x - y[i]!.x, p.y - y[i]!.y)).toBeLessThan(1))
  })
  it('is as long as the longest side of the real one, on both sides', () => {
    const s = flight(70)
    const along = (points: { x: number; y: number }[]) => points.map((p) => Math.abs(inCircuit(s, p).along - s.runwayLengthM / 2))
    const [real, neutral] = [Math.max(...along(circuitCorners(s))), along(neutralCorners(s)!)]
    for (const m of neutral) {
      expect(m).toBeGreaterThanOrEqual(real - 1)
      expect(m).toBeLessThan(real + 201)
    }
  })
  it('does not exist where its side would tell the runway', () => {
    for (const id of ['tour-de-piste', 'tour-kobuleti']) for (const from of ['north', 'south', 'east', 'west'] as const) {
      expect(neutralCorners(loadScenario(id, undefined, { start: 'arrival', from, weatherKnown: true, others: [] }))).toBeUndefined()
    }
    expect(neutralCorners(loadScenario('tour-de-piste'))).toBeUndefined()
  })
})

describe('the circuit gives the runway in use', () => {
  it('until the pilot has said the right one, step by step and in real time', () => {
    const s = loadScenario('auto-information')
    flyPerfectly(s, (x) => expect(circuitGivesRunway(s, x)).toBe(!x.log.some((l) => l.who === 'pilot' && l.text.includes(s.runway))))
    let x = startLive(s)
    const say = (text?: string) => {
      const line = lineNow(s, x)
      const right = rightMessage(s, line)
      x = lineOver(s, speak(s, x, x.lineIndex, text ? { text, problems: { whys: ['no'], missing: [], order: false } } : right))
    }
    const wait = () => { while (x.openSinceT === undefined || x.onAir) x = x.onAir ? lineOver(s, x) : tickLive(s, x) }
    wait(); say(); wait()
    expect(circuitGivesRunway(s, x)).toBe(true)
    // Refused: it tells nothing, though the right runway is in it.
    say(`Kobuleti, Archer, demande roulage pour la ${s.runway}.`)
    expect(x.log.at(-1)).toMatchObject({ who: 'pilot', passed: false })
    expect(circuitGivesRunway(s, x)).toBe(true)
    const before = x
    say()
    expect(x.flight.onGround).toBe(true)
    expect(circuitGivesRunway(s, x)).toBe(false)
    // Back to an earlier moment: what was said then.
    expect(circuitGivesRunway(s, before)).toBe(true)
  })
  it('step by step, a refused message tells nothing either', () => {
    const s = loadScenario('auto-information')
    let x = startSession(s)
    while (x.phase !== 'radio' || stepAt(s, x.route, x.stepIndex).id !== 'taxi') {
      if (x.phase === 'decision') x = chooseAction(s, x, stepAt(s, x.route, x.stepIndex).options.find((o) => o.correct)!.id)
      else if (x.phase === 'radio') x = messagePassed(s, x)
      else x = x.phase === 'radioDone' ? leaveRadio(s, x) : tick(s, x)
    }
    const refused = messageMissed(x, `Kobuleti, Archer, demande roulage pour la ${s.runway}.`)
    expect(refused.log.at(-1)).toMatchObject({ who: 'pilot', refused: true })
    expect(circuitGivesRunway(s, refused)).toBe(true)
    expect(circuitGivesRunway(s, messagePassed(s, refused))).toBe(false)
  })
  it('before the take-off only, when the pilot leaves the parking', () => {
    const s = loadScenario('auto-information')
    const seen: boolean[] = []
    flyPerfectly(s, (x) => seen.push(circuitGivesRunway(s, x)))
    expect(seen[0]).toBe(true)
    // It never comes back once the aircraft has flown, not even on the way to the parking.
    expect(seen.lastIndexOf(true)).toBeLessThan(seen.indexOf(false))
    expect(seen.at(-1)).toBe(false)
  })
  it('as long as an arrival has not found it', () => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', weatherKnown: false, others: [] })
    flyPerfectly(s, (x) => expect(circuitGivesRunway(s, x)).toBe(!knowsRunway(s, x.route)))
  })
})
