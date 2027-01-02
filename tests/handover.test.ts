import { describe, expect, it } from 'vitest'
import { soundOf, soundOfLabels } from '../src/audio/lines'
import { exercises } from '../src/data'
import { change, flyLiveOn, isTimeToChange, lineNow, lineOver, mayChange, mayTune, nextMessage, nextWords, readyToTalk, silentS, speak, startLive, stationOn, tickLive, type LiveSession, type RadioName } from '../src/exercise/live'
import { exerciseIds, loadScenario, type Flight, type Scenario, type Wingmen } from '../src/exercise/scenario'
import { stepAt } from '../src/exercise/route'
import { drawnFor, FORMAT, lastOf, scenarioOf, type Entry, type Journal, type Move } from '../src/journal/format'
import { replay } from '../src/journal/replay'
import { linesOf, tell } from '../src/journal/tell'
import { drawScenario, kindsLeft, namesThatCount } from '../src/scenario/draw'
import { unlisted } from './listed'
import { freeTraining, newScenario, RANDOM, readScenario, Refused } from '../src/scenario/format'

const flightOf = (more: Partial<Flight> = {}): Flight => ({ start: 'parking', weatherKnown: true, others: [], handover: true, wingmen: 1, ...more })
const load = (id: string, more: Partial<Flight> = {}) => loadScenario(id, undefined, flightOf(more))
/** Every departure of a leader. */
const mine = exerciseIds.filter((id) => !exercises[id]!.follows && !exercises[id]!.only && !exercises[id]!.ils && !exercises[id]!.tacan)
const TOWER = 'tour-de-piste'
const AUTO = 'auto-information'
const stepOf = (s: Scenario, x: LiveSession) => stepAt(s, x.route, x.stepIndex).id
const whys = (x: LiveSession) => x.faults.flatMap((f) => f.message?.problems?.whys ?? []).join(' ')
const say = (s: Scenario, x: LiveSession, on: RadioName) => {
  const index = nextMessage(s, x)!
  return speak(s, x, index, { ...nextWords(s, x, undefined, lineNow(s, x, index)), on })
}
function fly(s: Scenario, x: LiveSession, until: (x: LiveSession) => boolean, most = 400): LiveSession {
  const end = x.flight.t + most
  while (!until(x) && x.phase === 'flying' && x.flight.t < end) x = x.onAir && x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
  return x
}
/** The app flies until the leader has to talk to the wingmen. */
const left = new Map<string, LiveSession>()
function atHandover(id: string, wingmen: Wingmen = 1): { s: Scenario; x: LiveSession } {
  const s = load(id, { wingmen })
  const key = `${id} ${wingmen}`
  if (!left.has(key)) {
    let found: LiveSession | undefined
    flyLiveOn(s, startLive(s), (x) => {
      if (!found && stepOf(s, x) === 'handover' && x.openSinceT !== undefined && !x.onAir && x.orders.handoverT === undefined) found = x
    })
    left.set(key, found!)
  }
  return { s, x: left.get(key)! }
}
const toMagic = (s: Scenario, x: LiveSession) => change(s, change(s, x, 'uhf', 1), 'vhf', 13)
const onRadio = (log: LiveSession['log']) => log.map((x) => `${x.callsign ?? (x.who === 'pilot' ? 'Leader' : x.magic ? 'Magic' : 'Tour')}${x.unheard ? ' (pas entendu)' : ''}: ${x.text}`)

describe('from the airfield to the AWACS', () => {
  it('goes on everywhere without a mistake, after the same departure', () => {
    for (const id of mine) for (const wingmen of [1, 3] as Wingmen[]) {
      const s = load(id, { wingmen })
      const end = flyLiveOn(s, startLive(s))
      expect(end.phase, `${id} ${wingmen}`).toBe('finished')
      expect(end.faults, `${id} ${wingmen}`).toEqual([])
      const plain = load(id, { wingmen, handover: undefined })
      const usual = flyLiveOn(plain, startLive(plain)).log.map((x) => x.text)
      const said = end.log.map((x) => x.text)
      expect(said.slice(0, usual.length), `${id} ${wingmen}`).toEqual(usual)
      const own = end.log.slice(usual.length)
      for (const x of own) expect(unlisted(x.parts ? soundOfLabels(s, x.parts) : soundOf(s, x)), x.text).toEqual([])
      const words = onRadio(own)
      const numbers = [2, 3, 4].slice(0, wingmen)
      expect(words, `${id} ${wingmen}`).toEqual([
        'Leader: On se prépare à passer avec Magic, Uniform 1, et Victor 13 pour la patrouille.',
        ...numbers.map((n) => `Archer ${n}: ${n === 2 ? 'Magic, Uniform 1, Archer, Victor 13, 2.' : `${n}.`}`),
        ...numbers.map((n) => `Archer ${n}: Archer ${n}.`),
        `Leader: Magic, Archer, ${wingmen === 1 ? 'deux' : 'quatre'} ${s.aircraft.radioName!.value.short} au départ de ${s.airfield.station}, FL100, pour un entraînement au nord.`,
        ...(s.exercise.controlled ? ['Magic: Archer, Magic, bonjour, reçu.'] : []),
      ])
    }
  })
  it('lets the leader finish their sentence before the first answer', () => {
    for (const { s, x } of [atHandover(AUTO), atHandover(TOWER, 3), afterMagic(AUTO), afterMagic(TOWER, 3)]) {
      const end = fly(s, say(s, x, s.mission ? 'vhf' : 'uhf'), (y) => y.log.at(-1)!.who === 'other', 60)
      const [told, answer] = end.log.slice(-2)
      expect(answer!.t - told!.t).toBeGreaterThanOrEqual(silentS(told!) - 0.1)
    }
  })
  it('leaves 5 to 10 seconds to set the radios', () => {
    for (const wingmen of [1, 3] as Wingmen[]) {
      const { s, x } = atHandover(AUTO, wingmen)
      const end = flyLiveOn(s, x)
      const last = end.log.findLast((y) => y.flight && y.who === 'other')!
      const there = end.log.find((y) => y.magic && y.who === 'other')!
      expect(there.t - last.t).toBeGreaterThanOrEqual(5)
      if (wingmen === 3) expect(there.t - last.t).toBeLessThanOrEqual(10)
    }
  })
  it('keeps the presets where they are until the flight has left the airfield', () => {
    for (const id of [TOWER, AUTO]) {
      const s = load(id)
      const first = startLive(s)
      expect(first.orders.presets).toEqual({ uhf: 13, vhf: 1 })
      expect(mayTune(s, first)).toBe(false)
      expect(mayChange(s, first)).toBe(false)
      expect(change(s, first, 'uhf', 1)).toBe(first)
      const { x } = atHandover(id)
      expect(mayChange(s, x)).toBe(true)
      expect(stationOn(s, change(s, x, 'uhf', 1), 'uhf')).toBe('magic')
      expect(stationOn(s, change(s, x, 'uhf', 7), 'uhf')).toBeUndefined()
    }
  })
})

describe('a mistake on the way to the AWACS', () => {
  it('on the radio of the airfield, the wingmen hear nothing', () => {
    const { s, x } = atHandover(AUTO)
    const said = say(s, x, 'vhf')
    expect(said.orders.handoverT).toBeUndefined()
    expect(whys(said)).toContain('Ce message est pour vos ailiers')
    expect(said.log.at(-1)).toMatchObject({ passed: false })
    // The right radio, after that.
    const again = say(s, fly(s, said, (y) => !y.onAir), 'uhf')
    expect(again.orders.handoverT).toBeDefined()
  })
  it('with the radios already changed, the wingmen are still on the other frequency', () => {
    const { s, x } = atHandover(AUTO)
    expect(whys(say(s, toMagic(s, x), 'vhf'))).toContain('Vos ailiers sont encore sur Uniform 13')
  })
  it('on a preset of nobody', () => {
    const { s, x } = atHandover(AUTO)
    expect(whys(say(s, change(s, x, 'uhf', 5), 'uhf'))).toContain("Personne n'écoute ce préréglage")
  })
  it('without Magic on the UHF, nobody is heard there, and Magic does not hear', () => {
    const { s, x } = atHandover(TOWER, 3)
    const told = say(s, x, 'uhf')
    const waiting = fly(s, told, (y) => y.log.filter((z) => z.magic).length === 3, 60)
    expect(waiting.log.filter((y) => y.magic && y.unheard)).toHaveLength(3)
    const called = say(s, fly(s, waiting, (y) => stepOf(s, y) === 'handover-call' && y.openSinceT !== undefined), 'uhf')
    expect(whys(called)).toMatch(/Magic ne vous a pas entendu|Personne/)
    const end = fly(s, called, (y) => y.phase !== 'flying')
    expect(end.phase).toBe('finished')
    const silent = fly(s, waiting, (y) => y.phase !== 'flying')
    expect(silent.faults.at(-1)).toMatchObject({ kind: 'late', radio: 'notMagic' })
  })
  it('without the flight on the VHF, the wingmen do not hear their leader', () => {
    const { s, x } = atHandover(TOWER)
    const ready = fly(s, say(s, x, 'uhf'), (y) => y.wing.every((w) => w.handover), 60)
    const call = fly(s, change(s, ready, 'uhf', 1), (y) => stepOf(s, y) === 'handover-call' && y.openSinceT !== undefined && !y.onAir, 60)
    const said = say(s, call, 'uhf')
    expect(said.faults).toHaveLength(1)
    expect(whys(said)).toContain("votre VHF n'est pas sur Victor 13")
    const end = fly(s, said, (y) => y.phase !== 'flying')
    expect(end.log.at(-1)!.text).toBe('Archer, Magic, bonjour, reçu.')
  })
  it('before the wingmen are all there', () => {
    const { s, x } = atHandover(TOWER, 3)
    const ready = toMagic(s, fly(s, say(s, x, 'uhf'), (y) => y.wing.every((w) => w.handover), 60))
    const said = say(s, ready, 'uhf')
    expect(said.faults.at(-1)).toMatchObject({ kind: 'early' })
    expect(said.faults.at(-1)!.waits).toMatch(/Il manque encore des réponses\s: 2, 3, 4\./)
  })
  it('without a word, the flight ends', () => {
    for (const id of [TOWER, AUTO]) {
      const { s, x } = atHandover(id)
      const end = fly(s, x, (y) => y.phase !== 'flying')
      expect(end.phase).toBe('finished')
      expect(end.faults.map((y) => y.kind)).toEqual(['late'])
    }
  })
})

describe('the journal of a flight that goes to the AWACS', () => {
  it('flies it again, with the presets', () => {
    const s = load(AUTO)
    const entries: Entry[] = []
    let x = startLive(s)
    // The pilot says everything on time, as the app would.
    const add = (entry: Move) => entries.push({ ...entry, t: 0, at: 0 })
    while (x.phase === 'flying') {
      if (x.onAir && x.flight.t - x.onAir.t >= 4) {
        x = lineOver(s, x)
        add({ do: 'heard' })
      } else if (isTimeToChange(s, x)) {
        for (const [radio, preset] of [['uhf', 1], ['vhf', 13]] as const) {
          x = change(s, x, radio, preset)
          add({ do: 'change', radio, preset })
        }
      } else if (!x.onAir && x.openSinceT !== undefined && readyToTalk(s, x)) {
        const line = x.lineIndex
        const { flight, magic } = lineNow(s, x, line)
        const message = { ...nextWords(s, x), on: flight || magic ? ('uhf' as const) : ('vhf' as const) }
        x = speak(s, x, line, message)
        add({ do: 'say', line, message })
      } else {
        x = tickLive(s, x)
        add({ do: 'fly', n: 1 })
      }
    }
    expect(x.faults).toEqual([])
    const journal = JSON.parse(JSON.stringify({ format: FORMAT, id: 'x', version: 'x', date: '', mode: 'live', exam: false, settings: {}, ...drawnFor(s), entries, last: lastOf(x) })) as Journal
    expect(scenarioOf(journal).handover).toBe(true)
    expect(replay(journal).same).toBe(true)
    const told = linesOf(tell(journal)).join(' ')
    expect(told).toContain('Règle le préréglage UHF 1')
    expect(told).toContain('Règle le préréglage VHF 13')
  })
})

describe('the choice of the AWACS after a departure', () => {
  const pilot = { aircraft: 'a10c', callsign: 'Archer' }
  const file = newScenario({ flight: 'departure', airfield: 'kutaisi', controlled: true, wingmen: 1, role: 'leader' })
  const drawn = (x: typeof file, steps = false) => drawScenario(x, 7, pilot, { steps }).scenario
  it('is off in older scenarios, and in a free training', () => {
    expect(drawn(file).handover).toBeUndefined()
    expect(freeTraining({ aircraft: 'a10c' })).not.toHaveProperty('handover')
    expect(drawn({ ...file, handover: true }).handover).toBe(true)
    expect(drawn({ ...file, handover: false }).handover).toBeUndefined()
    expect(drawn({ ...file, handover: true }, true).handover).toBeUndefined()
    expect(readScenario({ ...file, handover: true }).handover).toBe(true)
  })
  it('takes the place of the radio to set, and changes nothing else', () => {
    const both = drawn({ ...file, handover: true, radio: true })
    expect([both.handover, both.radio]).toEqual([true, undefined])
    const { handover, ...flight } = drawnFor(drawn({ ...file, handover: true })).flight
    expect(handover).toBe(true)
    expect(flight).toEqual(drawnFor(drawn(file)).flight)
  })
  it('is refused where it means nothing', () => {
    for (const other of [{ ...file, wingmen: 0 as const }, { ...file, role: 'wingman' as const }, newScenario({ flight: 'circuit', airfield: 'kutaisi' })]) {
      expect(namesThatCount(kindsLeft(other))).not.toContain('handover')
      expect(() => drawn({ ...other, handover: true })).toThrow(Refused)
    }
    expect(namesThatCount(kindsLeft(file))).toContain('handover')
  })
  it('takes an arrival back from a mission, and no other one', () => {
    const arrival = newScenario({ flight: 'arrival', airfield: 'kutaisi', wingmen: 1, role: 'leader' })
    expect(namesThatCount(kindsLeft(arrival))).toContain('handover')
    expect(() => drawn({ ...arrival, handover: true })).toThrow(Refused)
    expect(() => drawn({ ...arrival, mission: false, handover: true })).toThrow(Refused)
    const back = drawn({ ...arrival, mission: true, handover: true })
    expect([back.handover, back.mission !== undefined]).toEqual([true, true])
    const { handover, ...flight } = drawnFor(back).flight
    expect(handover).toBe(true)
    expect(flight).toEqual(drawnFor(drawn({ ...arrival, mission: true })).flight)
    // Left to chance: two radios only with a mission, and always with one when they are asked for.
    for (let n = 1; n < 12; n++) {
      const any = drawScenario({ ...arrival, mission: RANDOM, handover: RANDOM }, n, pilot, { steps: false }).scenario
      expect(any.handover && !any.mission).toBeFalsy()
      expect(drawScenario({ ...arrival, mission: RANDOM, handover: true }, n, pilot, { steps: false }).scenario.handover).toBe(true)
    }
  })
})

// --- Back from the AWACS -----------------------------------------------------------------------------

const comingBack = mine.filter((id) => exercises[id]!.mission)
const loadBack = (id: string, more: Partial<Flight> = {}) => load(id, { start: 'arrival', from: exercises[id]!.mission!.value.from[0], mission: true, ...more })
/** With Magic, all is said. The leader has to talk to the wingmen. */
function afterMagic(id: string, wingmen: Wingmen = 1): { s: Scenario; x: LiveSession } {
  const s = loadBack(id, { wingmen })
  let x = startLive(s)
  while (lineNow(s, x, nextMessage(s, x)!).magic) x = fly(s, say(s, fly(s, x, (y) => y.openSinceT !== undefined && !y.onAir), 'uhf'), (y) => !y.onAir && !y.owed.length && y.openSinceT !== undefined)
  return { s, x }
}
const toField = (s: Scenario, x: LiveSession) => change(s, change(s, x, 'vhf', 1), 'uhf', 13)
const changed = (x: LiveSession) => x.wing.every((w) => w.handover)
const allThere = (x: LiveSession) => x.wing.every((w) => w.handover === 'there') && !x.owed.length && !x.onAir && x.openSinceT !== undefined

describe('back from the AWACS to the airfield', () => {
  it('goes on everywhere without a mistake, then like any arrival', () => {
    expect(comingBack.length).toBeGreaterThanOrEqual(8)
    for (const id of comingBack) for (const wingmen of [1, 3] as Wingmen[]) {
      const s = loadBack(id, { wingmen })
      const where = `${id} ${wingmen}`
      expect(startLive(s).orders, where).toMatchObject({ presets: { uhf: 1, vhf: 13 } })
      const end = flyLiveOn(s, startLive(s))
      expect(end.phase, where).toBe('finished')
      expect(end.faults, where).toEqual([])
      for (const x of end.log) expect(unlisted(x.parts ? soundOfLabels(s, x.parts) : soundOf(s, x)), x.text).toEqual([])
      const words = onRadio(end.log)
      const numbers = [2, 3, 4].slice(0, wingmen)
      const { station } = s.airfield
      const first = words.findIndex((x) => x.includes('se prépare'))
      expect(words.slice(0, first).every((x) => /Magic|contactez|décimale/.test(x)), where).toBe(true)
      expect(words.slice(first, first + 1 + 2 * wingmen), where).toEqual([
        `Leader: On se prépare à passer avec ${station}, Victor 1, et Uniform 13 pour la patrouille.`,
        ...numbers.map((n) => `Archer ${n}: ${n === 2 ? `${station}, Victor 1, Archer, Uniform 13, 2.` : `${n}.`}`),
        ...numbers.map((n) => `Archer ${n}: Archer ${n}.`),
      ])
      expect(words[first + 1 + 2 * wingmen], where).toMatch(new RegExp(`^Leader: ${station}, Archer,`))
      // Everything is over before an ordinary arrival begins.
      expect(end.log[first + 2 * wingmen]!.t, where).toBeLessThan(0)
      // Then the same words as with one radio.
      const plain = loadBack(id, { wingmen, handover: undefined })
      const usual = onRadio(flyLiveOn(plain, startLive(plain)).log)
      const from = usual.findIndex((x) => x.startsWith(`Leader: ${station}, Archer,`))
      // They call some seconds later, so a little nearer.
      const anywhere = (x: string) => x.replace(/à \d+ minutes?/, 'à N minutes')
      expect(words.slice(first + 1 + 2 * wingmen).map(anywhere), where).toEqual(usual.slice(from).map(anywhere))
    }
  })
  it('keeps the presets while the pilot is with Magic, then the VHF once the airfield has heard them', () => {
    for (const id of [TOWER, AUTO]) {
      const first = startLive(loadBack(id))
      expect(mayChange(loadBack(id), first)).toBe(false)
      const { s, x } = afterMagic(id)
      expect(mayChange(s, x)).toBe(true)
      const ready = fly(s, toField(s, fly(s, say(s, x, 'vhf'), changed)), allThere)
      const called = say(s, ready, 'vhf')
      expect(called.faults, id).toEqual([])
      expect(called.log.at(-1)!.passed, id).toBe(true)
      expect([mayChange(s, called, 'vhf'), mayChange(s, called, 'uhf')], id).toEqual([false, true])
    }
  })
})

describe('a mistake on the way back', () => {
  it('on the radio of Magic, the wingmen hear nothing', () => {
    const { s, x } = afterMagic(TOWER)
    const said = say(s, x, 'uhf')
    expect(said.orders.handoverT).toBeUndefined()
    expect(whys(said)).toContain('Ce message est pour vos ailiers')
  })
  it('with the radios already changed, the wingmen are still on the other frequency', () => {
    const { s, x } = afterMagic(TOWER)
    expect(whys(say(s, toField(s, x), 'uhf'))).toContain('Vos ailiers sont encore sur Victor 13')
  })
  it('without the airfield on the VHF, nobody is heard there', () => {
    for (const id of [TOWER, AUTO]) {
      const { s, x } = afterMagic(id, 3)
      const waiting = fly(s, say(s, x, 'vhf'), allThere, 100)
      expect(waiting.log.filter((y) => y.unheard && /^Archer [234]\.$/.test(y.text)), id).toHaveLength(3)
      const silent = fly(s, waiting, (y) => y.faults.length > 0, 600)
      expect(silent.faults.at(-1), id).toMatchObject({ kind: 'late', radio: 'notField' })
      // It may still be set, and the flight goes on.
      const called = say(s, change(s, waiting, 'vhf', 1), 'vhf')
      expect(called.log.at(-1)!.passed, id).toBe(true)
      expect(whys(called), id).toContain("votre UHF n'est pas sur Uniform 13")
      expect(change(s, called, 'uhf', 13).orders.presets, id).toEqual({ uhf: 13, vhf: 1 })
    }
  })
  it('before the wingmen are all there', () => {
    const { s, x } = afterMagic(TOWER, 3)
    const said = say(s, toField(s, fly(s, say(s, x, 'vhf'), changed)), 'vhf')
    expect(said.faults.at(-1)).toMatchObject({ kind: 'early' })
    expect(said.faults.at(-1)!.waits).toMatch(/Il manque encore des réponses\s: 2, 3, 4\..*fréquence de Kutaisi/)
  })
  it('without a word to the wingmen, the flight goes on', () => {
    for (const id of comingBack) {
      const { s, x } = afterMagic(id)
      const silent = fly(s, x, (y) => y.flight.t > 1)
      expect(silent.faults.map((y) => y.kind), id).toEqual(['late'])
      expect(silent.phase, id).toBe('flying')
      const end = flyLiveOn(s, silent)
      expect(end.phase, id).toBe('finished')
      expect(end.orders.presets, id).toEqual({ uhf: 13, vhf: 1 })
      expect(end.faults, id).toHaveLength(1)
    }
  })
  it('without a word at all, from the beginning', () => {
    for (const id of [TOWER, AUTO]) {
      const s = loadBack(id)
      const end = fly(s, startLive(s), (y) => y.phase !== 'flying', 3000)
      expect(end.phase, id).not.toBe('flying')
    }
  })
})
