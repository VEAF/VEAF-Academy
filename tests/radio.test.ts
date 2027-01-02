import { describe, expect, it } from 'vitest'
import { airfields, exercises } from '../src/data'
import { flyLiveOn, lineNow, lineOver, mayTune, nextMessage, nextWords, speak, startLive, tickLive, tune, type LiveSession } from '../src/exercise/live'
import { exerciseIds, loadScenario, MAGIC, newFlight, QUIET_MHZ, type Flight, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { startSession } from '../src/exercise/session'
import { drawnFor, FORMAT, lastOf, scenarioOf, type Entry, type Journal } from '../src/journal/format'
import { replay } from '../src/journal/replay'
import { linesOf, tell } from '../src/journal/tell'
import { drawScenario, kindsLeft, namesThatCount } from '../src/scenario/draw'
import { freeTraining, newScenario, readScenario, Refused } from '../src/scenario/format'
import { BANDS_KHZ, khzTuned, knobs, mhzShown, shownBy, stationAt, stationsOf, turned, tunedTo } from '../src/stations'

const flightOf = (more: Partial<Flight> = {}): Flight => ({ start: 'parking', weatherKnown: true, others: [], radio: true, ...more })
const load = (id: string, more: Partial<Flight> = {}) => loadScenario(id, undefined, flightOf(more))
const mine = exerciseIds.filter((id) => !exercises[id]!.follows)
const TOWER = 'tour-de-piste'
const AUTO = 'auto-information'
const say = (s: Scenario, session: LiveSession) => speak(s, session, nextMessage(s, session)!, nextWords(s, session, undefined, lineNow(s, session, nextMessage(s, session)!)))
const whys = (x: LiveSession) => x.faults.flatMap((f) => f.message?.problems?.whys ?? []).join(' ')
function fly(s: Scenario, session: LiveSession, until: (x: LiveSession) => boolean, most = 400): LiveSession {
  const end = session.flight.t + most
  while (!until(session) && session.phase === 'flying' && session.flight.t < end) {
    session = session.onAir && session.flight.t - session.onAir.t >= 4 ? lineOver(s, session) : tickLive(s, session)
  }
  return session
}
const startsOf = (id: string): Flight['start'][] => (exercises[id]!.ils || exercises[id]!.tacan ? ['arrival'] : exercises[id]!.arrival ? ['parking', 'arrival'] : ['parking'])

describe('the knobs of the radio', () => {
  it('give every station of the app, a few clicks away', () => {
    const fields = Object.values(airfields).map((x) => x.towerMhz.value * 1000)
    for (const wanted of [...fields, 282_200]) {
      // Each knob in turn, the shorter way.
      let khz = Number(QUIET_MHZ) * 1000
      let clicks = 0
      for (const knob of knobs) {
        const ways = ([1, -1] as const).map((by) => {
          let now = khz
          for (let n = 0; n < 40; n++) {
            if (shownBy(now, knob) === shownBy(wanted, knob)) return { now, n }
            now = turned(now, knob, by)
          }
          throw new Error(`${knob} never shows it`)
        })
        const best = ways.sort((a, b) => a.n - b.n)[0]!
        khz = best.now
        clicks += best.n
      }
      expect(khz, String(wanted)).toBe(wanted)
      expect(clicks).toBeLessThan(20)
    }
  })
  it('stay in the two bands, on a step of 25 kHz, and come back with the opposite click', () => {
    for (const [min, max] of BANDS_KHZ) for (let khz = min!; khz <= max!; khz += 25) for (const knob of knobs) for (const by of [1, -1] as const) {
      const next = turned(khz, knob, by)
      if (next % 25 || !BANDS_KHZ.some(([a, b]) => next >= a! && next <= b!)) throw new Error(`${khz} ${knob} ${by}: ${next}`)
      if (knob !== 'tens' && turned(next, knob, by === 1 ? -1 : 1) !== khz) throw new Error(`${khz} ${knob} ${by}: no way back`)
    }
  })
  it('go from one band to the other', () => {
    expect(turned(225_000, 'tens', -1)).toBe(155_000)
    expect(turned(155_000, 'tens', 1)).toBe(225_000)
    expect(turned(399_975, 'tens', 1)).toBe(109_975)
    expect(knobs.map((x) => shownBy(134_025, x))).toEqual(['13', '4', '0', '25'])
  })
  it('name the station, and nobody elsewhere', () => {
    const s = load(TOWER)
    expect(stationAt(s, 134_000)).toBeUndefined()
    expect(stationAt(s, 131_000)).toBe('batumi')
    expect(stationAt(s, 282_200)).toBe('282.200')
    expect(stationAt(load(TOWER, { start: 'arrival', from: 'west', mission: true }), 282_200)).toBe(MAGIC)
    for (const khz of [134_000, 131_000, 282_200, 127_525]) expect(khzTuned(s, stationAt(s, khz))).toBe(khz)
    expect(tunedTo(s, '127.525')).toBe('127,525')
    expect(mhzShown(134_000)).toBe('134,000')
    expect(stationsOf(s)).toHaveLength(Object.keys(airfields).length)
  })
})

describe('a radio to set', () => {
  it('ends without a mistake everywhere, once it is set', () => {
    for (const id of mine) for (const start of startsOf(id)) for (const wingmen of (exercises[id]!.ils || exercises[id]!.tacan ? [0] : [0, 1, 3]) as Wingmen[]) {
      const s = load(id, { start, from: start === 'arrival' ? 'west' : undefined, wingmen })
      const first = startLive(s)
      expect(first.orders.tuned).toBe(QUIET_MHZ)
      const end = flyLiveOn(s, first)
      expect(end.phase, `${id} ${start} ${wingmen}`).toBe('finished')
      expect(end.faults, `${id} ${start} ${wingmen}`).toEqual([])
      // Apart from the radio, it is the same flight.
      const usual = flyLiveOn(load(id, { start, from: start === 'arrival' ? 'west' : undefined, wingmen, radio: undefined }), startLive(load(id, { start, from: start === 'arrival' ? 'west' : undefined, wingmen, radio: undefined })))
      expect(end.log.map((x) => x.text), `${id} ${start} ${wingmen}`).toEqual(usual.log.map((x) => x.text))
    }
  })
  it('tells why nobody answers, then lets the pilot set it again', () => {
    for (const id of mine) {
      const s = load(id, { start: startsOf(id)[0], from: startsOf(id)[0] === 'arrival' ? 'west' : undefined })
      const quiet = say(s, fly(s, startLive(s), (x) => x.openSinceT !== undefined))
      expect(quiet.log.at(-1)!.passed, id).toBe(false)
      expect(whys(quiet), id).toContain("Personne n'écoute la fréquence affichée")
      expect(whys(quiet), id).toContain(`${s.interpolate('{tower}')} MHz`)
      const other = s.airfield.id === 'batumi' ? 'kutaisi' : 'batumi'
      expect(whys(say(s, tune(s, fly(s, startLive(s), (x) => x.openSinceT !== undefined), other))), id).toContain("la fréquence d'un autre terrain")
      const right = tune(s, fly(s, quiet, (x) => !x.onAir))
      const called = say(s, right)
      expect(called.log.at(-1)!.passed, id).toBe(true)
      expect(mayTune(s, fly(s, called, (x) => !x.onAir)), id).toBe(false)
    }
  })
  it('explains a silence by the frequency', () => {
    const s = load(TOWER)
    const end = fly(s, startLive(s), (x) => x.faults.length > 0, 3000)
    expect(end.faults[0]).toMatchObject({ kind: 'late', radio: 'nobody' })
  })
  it('hears nobody before it is set', () => {
    for (const id of [TOWER, AUTO]) for (let i = 0; i < 6; i++) {
      let seed = i * 97 + 1
      const drawn = newFlight(id, () => ((seed = (seed * 16807) % 2147483647) / 2147483647), { start: 'arrival', from: 'any', traffic: 'some', movements: true, slips: true, wingmen: 0 })
      const { exercise, conditions, flight } = drawnFor(drawn)
      const s = loadScenario(exercise, conditions, { ...flight, radio: true })
      const session = fly(s, startLive(s), (x) => x.flight.t > 20 + 10 * i)
      expect(session.log.filter((x) => x.who === 'other' && !x.unheard), id).toEqual([])
      expect(['finished', 'stopped']).toContain(flyLiveOn(s, tune(s, { ...session, onAir: undefined })).phase)
    }
  })
  it('does not let the leader ask the wingmen before it is set', () => {
    const s = load(AUTO, { wingmen: 3 })
    const session = say(s, fly(s, startLive(s), (x) => x.openSinceT !== undefined))
    expect(session.orders.checkIn).toBeUndefined()
    expect(whys(session)).toContain('réponses de vos ailiers')
  })
  it('begins with Magic on the way back from a mission', () => {
    for (const id of [TOWER, 'auto-information-kutaisi']) for (const wingmen of [0, 3] as Wingmen[]) {
      const s = load(id, { start: 'arrival', from: 'west', mission: true, wingmen })
      const first = startLive(s)
      expect(first.orders.tuned).toBe(MAGIC)
      expect(flyLiveOn(s, first).faults, id).toEqual([])
      // The first click already leaves Magic.
      const left = tune(s, first, stationAt(s, turned(282_200, 'tens', -1)))
      expect(left.faults.map((x) => x.radio), id).toEqual(['left'])
      expect(tune(s, left, '262.200').faults).toHaveLength(1)
    }
  })
  it('changes nothing step by step, nor for the last wingman', () => {
    expect(startSession(load(TOWER)).orders).not.toHaveProperty('tuned')
    expect(load('auto-information-ailier', { wingmen: 1 }).radio).toBeUndefined()
    expect(startLive(load(TOWER, { radio: undefined })).orders).not.toHaveProperty('tuned')
  })
  it('is in the journal, which flies the same flight again', () => {
    const s = load(TOWER)
    let session = startLive(s)
    const entries: Entry[] = []
    for (const to of ['155.000', '154.000', undefined]) {
      session = tune(s, session, to)
      entries.push({ do: 'tune', ...(to && { to }), t: 0, at: 0 })
    }
    const journal = JSON.parse(JSON.stringify({ format: FORMAT, id: 'x', version: 'x', date: '', mode: 'live', exam: false, settings: {}, ...drawnFor(s), entries, last: lastOf(session) })) as Journal
    expect(scenarioOf(journal).radio).toBe(true)
    expect(replay(journal).same).toBe(true)
    const told = linesOf(tell(journal)).map((x) => JSON.stringify(x)).join(' ')
    expect(told).toContain('155,000')
    expect(told).toContain('134,000, Kutaisi')
  })
})

describe('the choice of a radio to set', () => {
  const pilot = { aircraft: 'a10c', callsign: 'Archer' }
  const file = newScenario({ flight: 'circuit', airfield: 'kutaisi', controlled: true, wingmen: 0 })
  const radioOf = (x: typeof file, steps = false) => drawScenario(x, 7, pilot, { steps }).scenario.radio
  it('is off in older scenarios, and in a free training', () => {
    expect(radioOf(file)).toBeUndefined()
    expect(freeTraining({ aircraft: 'a10c' })).not.toHaveProperty('radio')
    expect(radioOf({ ...file, radio: true })).toBe(true)
    expect(radioOf({ ...file, radio: false })).toBeUndefined()
    expect(radioOf({ ...file, radio: true }, true)).toBeUndefined()
  })
  it('changes nothing else in the flight', () => {
    for (let number = 1; number < 6; number++) {
      const from = { ...freeTraining({ aircraft: 'a10c', role: 'leader' }) }
      const plain = drawnFor(drawScenario(from, number, pilot, { steps: false }).scenario)
      const radio = drawnFor(drawScenario({ ...from, radio: true }, number, pilot, { steps: false }).scenario)
      expect({ ...radio.flight, radio: undefined }, String(number)).toEqual({ ...plain.flight, radio: undefined })
    }
  })
  it('is refused where it means nothing', () => {
    const wingman = newScenario({ flight: 'departure', airfield: 'kobuleti', wingmen: 1, role: 'wingman' })
    expect(namesThatCount(kindsLeft(wingman))).not.toContain('radio')
    expect(() => drawScenario({ ...wingman, radio: true }, 1, pilot, { steps: false })).toThrow(Refused)
    expect(readScenario({ ...file, radio: true }).radio).toBe(true)
  })
})
