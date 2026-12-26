import { describe, expect, it } from 'vitest'
import { slipKinds, type SlipKind } from '../src/data/schema'
import { liveFilm, retryIndex, type Moment } from '../src/exercise/history'
import { cutShort,
  flyFor, flyLiveOn, isRefused, lineNow, lineOver, readyToTalk, reply, results, rightMessage, speak, startLive, tickLive, dueIntent, type LiveSession,
} from '../src/exercise/live'
import { hasPassed } from '../src/exercise/spacing'
import { inCircuit, loadScenario, newFlight, runwayDirections, type Flight, type Scenario, type Slips } from '../src/exercise/scenario'
import { composeReply, replyLabels, replyName, replyResults, replySentences, REPLY_S, rightReply, type Reply } from '../src/exercise/slips'
import { othersAt, turnNow } from '../src/exercise/traffic'
import { legNow } from '../src/exercise/turn'

const NM = 1852
const ID = 'auto-information'
const callsign = (name: string) => ({ short: `${name}`, spoken: name })
const lapping = (call: number, s: number): Flight['others'] => [{ callsign: callsign('Bengal'), before: { call, s } }]
const never = [{ runway: false, turn: false }]
type When = NonNullable<Slips['visitor']>['when']
const visit = (when: When): Slips => ({ calls: never, visitor: { callsign: callsign('Nitro'), when } })

function flight(runway: string, slips: Slips | undefined, others: Flight['others'] = [], more: Partial<Flight> = {}): Scenario {
  const { deg } = runwayDirections(loadScenario(ID).airfield).find((x) => x.name === runway)!
  const conditions = { wind: { fromDeg: Math.round(deg), kt: 8 }, temperatureC: 15, dewPointC: 8, qnhHpa: 1013 }
  return loadScenario(ID, conditions, { start: 'parking', weatherKnown: true, others, slips, ...more })
}

type Answer = (s: Scenario, x: LiveSession) => Reply | undefined
const right: Answer = (s, x) => rightReply(s, x.slip!, x.flight)
const silent: Answer = () => undefined

interface Plan {
  answer?: Answer
  /** Touch-and-goes before the last landing. */
  touches?: number
  visit?: (x: LiveSession) => void
  until?: (x: LiveSession) => boolean
}

/** Flies on: right messages, and this answer to the others. */
function fly(s: Scenario, { answer = right, touches = 0, visit: see, until }: Plan = {}, x = startLive(s)): LiveSession {
  const landings = () => x.log.filter((l) => l.who === 'pilot' && l.text.includes('pour un toucher') && l.text.includes('finale')).length
  while (x.phase === 'flying' && x.flight.t < 3000 && !until?.(x)) {
    see?.(x)
    if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x) : tickLive(s, x)
    else {
      const said = x.slip && !x.slip.tried ? answer(s, x) : undefined
      if (said) x = reply(s, x, said)
      else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), dueIntent(s, x) ?? (landings() < touches ? 'touch' : 'stop'), turnNow(s, lineNow(s, x), x.flight, x.detours)))
      else x = tickLive(s, x)
    }
  }
  return x
}

/** A flight where this mistake is made. */
const cases: Record<SlipKind, () => Scenario> = {
  runway: () => flight('07', visit('takeoff')),
  final: () => flight('07', visit('holding')),
  wrongRunway: () => flight('07', { calls: [{ runway: true, turn: false }] }, lapping(1, 15)),
  turn: () => flight('07', { calls: [{ runway: false, turn: true }] }, lapping(0, 90)),
}
/** Up to the moment when the pilot can answer it. */
const upTo = (kind: SlipKind) => {
  const s = cases[kind]()
  const waits = (x: LiveSession) => x.slip?.kind === kind && x.slip.openT !== undefined && !x.onAir
  const x = fly(s, { until: waits, touches: 2 })
  expect(waits(x), kind).toBe(true)
  return { s, x }
}
const texts: Record<SlipKind, [heard: string, answer: RegExp, after: string]> = {
  runway: ['Kobuleti, Nitro, finale 07, pour un toucher.', /^Négatif Nitro, Archer sur la piste\.$/, 'Kobuleti, Nitro, je remets les gaz.'],
  final: ["Kobuleti, Nitro, point d'attente 07, je m'aligne.", /^Négatif Nitro, Archer en finale 07\.$/, "Kobuleti, Nitro, je maintiens au point d'attente."],
  wrongRunway: ['Kobuleti, Bengal, base 25.', /^Bengal, négatif, piste en service 07\.$/, 'Correction, Bengal, base 07.'],
  turn: ['Kobuleti, Bengal, vent arrière 07, pour un toucher.', /^Bengal, Archer en (vent arrière|base|finale) 07, numéro 2 derrière moi\.$/, 'Correction, Bengal, vent arrière 07, pour un toucher, numéro 2 derrière Archer.'],
}
describe('a message that the pilot cuts to go faster', () => {
  it('counts as heard, and stays in the log: one of another aircraft, then the ones that waited behind it', () => {
    const s = flight('07', undefined, lapping(1, 15))
    const x = fly(s, { until: (y) => y.onAir?.who === 'other' })
    const said = x.onAir!
    const seen: string[] = []
    const after = cutShort(s, x, (y) => seen.push(y.onAir!.text))
    expect(after.onAir).toBeUndefined()
    expect(after.log.filter((l) => l.text === said.text && l.t === said.t)).toHaveLength(1)
    // Those have their beep; the one that was cut has none.
    expect(seen).not.toContain(said.text)
    expect(after.log.map((l) => l.text).slice(x.log.length)).toEqual(seen)
    expect([after.faults, after.flight]).toEqual([x.faults, x.flight])
  })
  it.each(slipKinds)('is the mistake « %s »: the pilot still has all their time to answer', (kind) => {
    const s = cases[kind]()
    const x = fly(s, { touches: 2, until: (y) => y.slip?.kind === kind && y.slip.openT === undefined && y.onAir?.who === 'other' })
    expect(x.onAir?.text).toBe(texts[kind][0])
    const after = cutShort(s, x)
    expect(after.slip).toMatchObject({ kind, openT: x.flight.t })
    expect(reply(s, after, right(s, after)!).faults).toEqual(x.faults)
  })
})

/** What the pilot can choose now. */
const list = (s: Scenario, x: LiveSession) => replySentences(s, replyName(s, x.log))
const own = (x: LiveSession) => x.log.filter((l) => l.who === 'pilot' && l.passed).map((l) => l.text)

describe.each(slipKinds)('the mistake « %s »', (kind) => {
  const { s, x } = upTo(kind)
  const [heard, answer, after] = texts[kind]
  const others = (y: LiveSession) => y.log.slice(x.log.length).filter((l) => l.who === 'other').map((l) => l.text)

  it('is heard, and nothing else shows it', () => {
    expect(x.log.at(-1)).toMatchObject({ who: 'other', text: heard })
    expect(x.faults).toEqual([])
  })
  it('is put right by the right answer, chosen or composed', () => {
    const said = right(s, x)!
    expect(said.text).toMatch(answer)
    const chosen = list(s, x).filter((m) => reply(s, x, m).slip?.answered)
    expect(chosen.map((m) => m.text)).toEqual([said.text])
    const parts = replyLabels(s, replyName(s, x.log)).filter((l) => said.text.toLowerCase().includes(l.toLowerCase()))
    const composed = composeReply(s, parts.toSorted((a, b) => said.text.toLowerCase().indexOf(a.toLowerCase()) - said.text.toLowerCase().indexOf(b.toLowerCase())), replyName(s, x.log))
    expect(composed.text).toBe(said.text)
    for (const message of [chosen[0]!, composed]) {
      const end = fly(s, { until: (y) => others(y).length > 0 }, reply(s, x, message))
      expect(others(end)).toEqual([after])
      expect(end.faults).toEqual([])
      expect(replyResults(end, end.faults).map((r) => r.outcome)).toEqual(['right'])
    }
  })
  it('stays when the answer is wrong, and the pilot may try again', () => {
    for (const message of list(s, x).filter((m) => m.text !== right(s, x)!.text)) {
      const wrong = reply(s, x, message)
      expect(wrong.faults, message.text).toMatchObject([{ kind: 'wrong', slip: { kind } }])
      expect(wrong.faults[0]!.message!.problems!.whys[0]).toBeTruthy()
      const again = reply(s, fly(s, { until: (y) => !y.onAir }, wrong), right(s, x)!)
      expect(again.slip?.answered).toBe(true)
      expect(again.faults).toHaveLength(1)
    }
  })
  it('is explained after a silence, once, and the other aircraft keeps clear', () => {
    const end = fly(s, { answer: silent, until: (y) => y.slips.length > 0 }, x)
    expect(end.flight.t - x.slip!.openT!).toBeGreaterThanOrEqual(REPLY_S - 0.01)
    expect(end.faults).toMatchObject([{ kind: 'silent', slip: { heard } }])
    const later = fly(s, { answer: silent, until: (y) => y.flight.t > end.flight.t + 90 || y.slips.length > 1 }, end)
    if (kind === 'runway' || kind === 'final') expect(others(later)).toContain(after)
    // The right words a little late: one mistake, not two.
    const late = reply(s, { ...end, onAir: undefined }, right(s, { ...end, slip: end.slips[0] })!)
    expect(late.faults).toMatchObject([{ kind: 'silent', saidLate: true }])
  })
  it('happens again after going back before it, in the same way', () => {
    let film: Moment<LiveSession>[] = []
    const see = (y: LiveSession) => (film = liveFilm.record(film, y))
    const first = fly(s, { answer: silent, visit: see, touches: 2, until: (y) => y.faults.length > 0 })
    see(first)
    expect(film.at(-1)!.error).toBe(true)
    const back = liveFilm.resumeFrom(film, retryIndex(film, first.faults[0]!.backToT)).at(-1)!.session
    expect(back.slip).toBeUndefined()
    const again = fly(s, { answer: silent, touches: 2, until: (y) => y.slips.length > back.slips.length }, back)
    const same = (y: LiveSession) => ({ log: y.log.slice(0, -1), slips: y.slips, flight: y.flight, others: othersAt(s, y.flight.t, y.detours) })
    expect(same({ ...again, log: [...again.log, again.log[0]!] })).toEqual(same({ ...first, log: [...first.log, first.log[0]!] }))
    // This time the pilot answers: the past keeps its mistake, and it is not made twice.
    const good = fly(s, { touches: 2, until: (y) => y.slips.length > back.slips.length }, back)
    expect(good.faults).toHaveLength(1)
    expect(replyResults(good, good.faults)[0]).toMatchObject({ outcome: 'faulty', faults: [{ kind: 'silent' }] })
  })
  it('changes nothing to the messages of the pilot', () => {
    for (const reaction of [right, silent]) {
      const end = fly(s, { answer: reaction, touches: 2 })
      expect(end.phase).toBe('finished')
      expect(end.faults.filter((f) => f.id)).toEqual([])
      // The place behind the other aircraft, and who waits, may change: it is not there any more, or not at the same time.
      const words = (y: LiveSession) => own(y).filter((t) => !t.includes('360')).map((t) => t.replace(/, numéro 2.*(?=\.$)/, ''))
      expect(words(end)).toEqual(words(fly({ ...s, slips: undefined }, { touches: 2 })))
      expect(results(s, end).every((r) => r.outcome === 'right' || r.outcome === 'unsaid')).toBe(true)
    }
  })
})

describe('an answer that nobody needs', () => {
  const s = flight('07', { calls: never }, lapping(1, 15))
  it('is a mistake, whatever it says, and the exercise goes on', () => {
    const x = fly(s, { until: (y) => y.flight.t > 30 && !y.onAir && y.openSinceT === undefined })
    for (const message of list(s, x)) {
      const said = reply(s, x, message)
      expect(said.faults).toMatchObject([{ kind: 'needless' }])
      expect([said.faults[0]!.id, said.faults[0]!.slip]).toEqual([undefined, undefined])
      expect([said.lineIndex, said.openSinceT]).toEqual([x.lineIndex, x.openSinceT])
    }
    const end = fly(s, {}, reply(s, x, list(s, x)[0]!))
    expect(end.faults).toHaveLength(1)
    expect(own(end)).toEqual(own(fly(s)))
    expect(replyResults(end, end.faults).filter((r) => r.outcome !== 'right')).toMatchObject([{ outcome: 'faulty' }])
  })
  it('does not go through while the other one is talking', () => {
    const x = fly(s, { until: (y) => y.onAir?.who === 'other' })
    expect(reply(s, x, list(s, x)[0]!)).toMatchObject({ onAir: { who: 'other' }, faults: [{ kind: 'over' }] })
  })
  it('does not exist when the others make no mistake', () => {
    const off = flight('07', undefined, lapping(1, 15))
    const x = fly(off, { until: (y) => y.flight.t > 30 && !y.onAir })
    expect(reply(off, x, replySentences(off)[0]!)).toBe(x)
    expect(loadScenario('tour-de-piste', undefined, { start: 'parking', weatherKnown: true, others: [], slips: { calls: never } }).slips).toBeUndefined()
  })
})

describe('the list of answers', () => {
  it('is the same with and without a mistake, and fits the nine keys', () => {
    const s = cases.wrongRunway()
    const all = replySentences(s, 'Bengal')
    expect(all.length).toBeLessThanOrEqual(9)
    expect(replyLabels(s)).toHaveLength(9)
    expect(new Set(all.map((m) => m.text)).size).toBe(all.length)
    // Somebody who may be there is named when nobody has talked.
    expect(replySentences(flight('07', { calls: never })).map((m) => m.text.replace(/Arctic/, 'Bengal'))).toEqual(all.map((m) => m.text))
  })
  it('names the last one that talked, whether they are wrong or not', () => {
    const { s, x } = upTo('runway')
    expect(replyName(s, startLive(s).log)).toBe('Arctic')
    expect(replyName(s, x.log)).toBe('Nitro')
    const named = reply(s, x, replySentences(s, 'Bengal')[0]!)
    expect(named.faults[0]!.message!.problems!.whys[0]).toContain("Ce n'est pas cet avion")
  })
  it('accepts « négatif » anywhere, and the rest in one order', () => {
    const { s, x } = upTo('runway')
    const ok = (parts: string[]) => reply(s, x, composeReply(s, parts, 'Nitro')).slip?.answered === true
    expect(composeReply(s, ['négatif', 'Nitro', 'Archer', 'sur la piste'], 'Nitro').text).toBe('Négatif Nitro, Archer sur la piste.')
    expect(ok(['négatif', 'Nitro', 'Archer', 'sur la piste'])).toBe(true)
    expect(ok(['Nitro', 'négatif', 'Archer', 'sur la piste'])).toBe(true)
    expect(ok(['négatif', 'Archer', 'sur la piste'])).toBe(false)
    expect(ok(['négatif', 'négatif', 'Archer', 'sur la piste'])).toBe(false)
    expect(ok(['Archer', 'sur la piste', 'négatif', 'Nitro'])).toBe(false)
    expect(ok(['négatif', 'Nitro', 'sur la piste'])).toBe(false)
    expect(ok(['négatif', 'Nitro', 'Archer', 'sur la piste', 'en finale 07'])).toBe(false)
    const advice = (parts: string[]) => reply(s, x, composeReply(s, parts, 'Nitro')).slip?.advice
    expect(advice(['Nitro', 'négatif', 'Archer', 'sur la piste'])).toBeUndefined()
    for (const parts of [['Nitro', 'Archer', 'sur la piste', 'négatif'], ['Nitro', 'Archer', 'négatif', 'sur la piste']]) {
      expect(ok(parts)).toBe(true)
      expect(advice(parts)).toContain('« négatif » en premier'.replaceAll(/« | »/g, (q) => q.replace(' ', '\u00a0')))
    }
  })
  it('says what is missing, what is too much, or what comes too early', () => {
    const whys = (kind: SlipKind, parts: string[]) => {
      const { s, x } = upTo(kind)
      return reply(s, x, composeReply(s, parts, replyName(s, x.log))).faults[0]!.message!.problems!.whys.map((w) => w.replaceAll('\u00a0', ' '))
    }
    expect(whys('wrongRunway', ['Bengal', 'négatif'])).toEqual(['Il manque : « piste en service 07 ».'])
    expect(whys('wrongRunway', ['Bengal', 'négatif', 'en base 07'])).toEqual(['Il manque : « piste en service 07 ».', "Ce n'est pas à dire ici : « en base 07 »."])
    expect(whys('final', ['négatif', 'Archer', 'Nitro', 'en finale 07'])).toEqual(["« Archer » vient trop tôt. Dites d'abord « Nitro »."])
    expect(whys('turn', ['Bengal', 'Archer', 'en finale 07', 'numéro 2 derrière moi'])).toEqual([expect.stringMatching(/^Vous n'êtes pas en finale/)])
  })
  it('asks for the place of the pilot, which may change meanwhile', () => {
    const { s, x } = upTo('turn')
    const leg = legNow(s, x.flight)
    const places = list(s, x).filter((m) => m.says?.kind === 'turn' && reply(s, x, m).slip?.answered)
    expect(places.map((m) => m.says!.leg)).toEqual([leg])
  })
})

describe('time', () => {
  it('stops being fast at the first words of the other one: all the time to answer is left', () => {
    for (const kind of slipKinds) {
      const s = cases[kind]()
      let x = startLive(s)
      while (!x.slip) {
        if (x.onAir) x = lineOver(s, tickLive(s, x))
        else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'touch', turnNow(s, lineNow(s, x), x.flight, x.detours)))
        // Ten seconds at once, like a button held at ×10.
        else flyFor(s, x, 10, (y) => (x = y))
      }
      expect(x.onAir).toMatchObject({ who: 'other', text: x.slip.heard, t: x.flight.t })
      expect(x.slip.openT).toBeUndefined()
      // Whatever the length of the sentence, the time begins at its end.
      let later = x
      for (let i = 0; i < 150; i++) later = tickLive(s, later)
      expect(lineOver(s, later)).toMatchObject({ slip: { openT: later.flight.t }, faults: [] })
    }
  })
  it('goes on when somebody talks while it is fast: no mistake begins then, and the drawn ones wait', () => {
    for (const kind of slipKinds) {
      const s = cases[kind]()
      let onAir = 0
      const fast = (from: LiveSession, until: (x: LiveSession) => boolean) => {
        let x = from
        while (x.phase === 'flying' && x.flight.t < 3000 && !until(x)) {
          if (x.onAir) x = lineOver(s, tickLive(s, x, true), true)
          else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), dueIntent(s, x) ?? 'touch', turnNow(s, lineNow(s, x), x.flight, x.detours)))
          else {
            x = { ...x }
            flyFor(s, x, 1, (y) => {
              x = y
              if (y.onAir?.who === 'other') onAir++
              expect(y.slip).toBeUndefined()
            }, true)
            // Nobody else is left on air: the time goes on.
            expect(x.onAir?.who).not.toBe('other')
          }
        }
        return x
      }
      const x = fast(startLive(s), (y) => y.flight.t > 1300)
      expect(x.slips).toEqual([])
      expect(x.faults).toEqual([])
      const heard = x.log.filter((l) => l.who === 'other' && l.t > 0)
      expect(onAir, kind).toBe(heard.length)
      if (kind === 'turn' || kind === 'wrongRunway') expect(x.putOff).toBe(kind)
      // Back to the usual speed, it comes.
      const later = fly(s, { touches: kind === 'runway' ? 0 : 9, until: (y) => y.slip !== undefined }, x)
      expect(later.slip?.kind, kind).toBe(kind)
      expect(later.putOff).toBeUndefined()
    }
  }, 30_000)
  it('lets who finds the pilot on the runway go around by itself, while it is fast', () => {
    const s = flight('07', { calls: never }, lapping(1, 146))
    let x = fly(s, { until: (y) => y.flight.t > 125 && !y.onAir && readyToTalk(s, y) })
    for (let i = 0; i < 280; i++) x = tickLive(s, x)
    x = fly(s, { until: (y) => y.stepIndex > 2 && !y.onAir && readyToTalk(s, y) }, x)
    for (let i = 0; i < 100; i++) x = tickLive(s, x)
    while (x.flight.t < 420) {
      if (x.onAir) x = x.flight.t - x.onAir.t >= 4 ? lineOver(s, x, true) : tickLive(s, x, true)
      else if (readyToTalk(s, x)) x = speak(s, x, x.lineIndex, rightMessage(s, lineNow(s, x), 'stop', turnNow(s, lineNow(s, x), x.flight, x.detours)))
      else flyFor(s, x, 1, (y) => (x = y), true)
    }
    expect(x.slips).toEqual([])
    expect(x.log.filter((l) => l.callsign === 'Bengal').map((l) => l.text)).toContain('Kobuleti, Bengal, je remets les gaz.')
  })
  it('of a message of the pilot waits for the end of the exchange', () => {
    const { s, x } = upTo('runway')
    // The pilot answers at the last second, then has the usual time for « aligné ».
    let y = x
    while (y.flight.t - x.slip!.openT! < REPLY_S - 1) y = tickLive(s, y)
    y = reply(s, y, right(s, y)!)
    y = fly(s, { until: (z) => z.log.at(-1)!.who === 'other' && z.log.length > y.log.length && !z.onAir }, y)
    for (let i = 0; i < 180; i++) y = tickLive(s, y)
    expect(y.faults).toEqual([])
    expect(fly(s, {}, y).faults).toEqual([])
  })
})

describe('the other aircraft', () => {
  /** How close it comes, with less than 400 ft between them, out of the taxiways. */
  function closest(s: Scenario, answer: Answer, touches: number, from?: LiveSession): number {
    let least = Infinity
    let second = -1
    const end = fly(s, {
      answer, touches,
      visit: ({ flight: f, detours }) => {
        if (Math.floor(f.t) === second) return
        second = Math.floor(f.t)
        const mine = f.onGround && Math.abs(inCircuit(s, f).out) >= s.airfield.runway.value.widthM / 2
        const all = othersAt(s, f.t, detours).filter((o) => !o.flight.onGround || Math.abs(inCircuit(s, o.flight).out) < 40)
          // It lines up once the pilot has passed, and takes off once they have left the runway.
          .filter((o) => !(o.flight.onGround && (o.flight.speedKt < 40 || !f.onGround) && hasPassed(s, f) && inCircuit(s, f).along > inCircuit(s, o.flight).along))
          // The same for the pilot.
          .filter((o) => !(f.onGround && f.speedKt < 40 && hasPassed(s, o.flight) && inCircuit(s, o.flight).along > inCircuit(s, f).along))
        // One of them is stopped, or taxis, away from the runway.
        if (!mine) for (const o of all) if (Math.abs(f.altitudeFt - o.flight.altitudeFt) < 400) least = Math.min(least, Math.hypot(f.x - o.flight.x, f.y - o.flight.y))
      },
    }, from)
    expect(end.phase).toBe('finished')
    expect(end.faults.filter((x) => x.id)).toEqual([])
    return least
  }
  it.each(['07', '25'])('never comes close, warned or not, runway %s', (runway) => {
    for (const when of ['takeoff', 'landing', 'holding'] as const) for (const answer of [right, silent]) for (const touches of [0, 2]) {
      for (const others of when === 'holding' ? [[], lapping(0, 15), lapping(1, 75), lapping(2, 40)] : [[]]) {
        const s = flight(runway, { ...visit(when), calls: [{ runway: false, turn: true }, { runway: true, turn: false }] }, others)
        expect(closest(s, answer, touches), `${when} ${answer === right} ${touches} ${others[0]?.before.call}`).toBeGreaterThan(NM)
      }
    }
  }, 60_000)
  it('goes when the runway is free again, after waiting at the holding point', () => {
    const s = cases.final()
    const end = fly(s, { touches: 1 })
    const calls = end.log.filter((l) => l.callsign === 'Nitro').map((l) => l.text)
    const up = "Kobuleti, Nitro, point d'attente 07, je m'aligne."
    expect(calls).toEqual(['Kobuleti, Nitro, je roule pour la 07.', up, "Kobuleti, Nitro, je maintiens au point d'attente.", up, 'Kobuleti, Nitro, aligné 07, je décolle.'])
    expect(othersAt(s, end.flight.t, end.detours)).toEqual([])
  })

  it('goes in a chain of landings too: nobody is on the base leg nor on the final then, and it is gone before the next one', () => {
    for (const runway of ['07', '25']) for (const others of [[], lapping(0, 15), lapping(1, 60), lapping(2, 105)]) {
      const s = flight(runway, visit('holding'), others)
      let left: number | undefined
      let airborne: number | undefined
      const end = fly(s, { touches: 3, visit: ({ flight: f, detours }) => {
        const all = othersAt(s, f.t, detours)
        const it = all.find((o) => o.callsign === 'Nitro')
        if ((it?.detour !== 'lineUp' && it?.detour !== 'depart') || airborne) return
        const legs = [f, ...all.filter((o) => o !== it).map((o) => o.flight)].filter((x) => !hasPassed(s, x)).map((x) => legNow(s, x))
        if (left === undefined) expect(legs.filter((x) => x === 'base' || x === 'final'), `${runway} ${others[0]?.before.call}`).toEqual([])
        left ??= f.t
        expect(legs, `${runway} ${others[0]?.before.call} ${f.t}`).not.toContain('final')
        if (!it.flight.onGround) airborne = f.t
      } })
      expect(airborne, `${runway} ${others[0]?.before.call}`).toBeDefined()
      expect(end.faults).toEqual([])
    }
  }, 30_000)

  /** The one who flies laps gets to the final while the pilot is on the runway, though nothing was drawn. */
  const natural = () => {
    const s = flight('07', { calls: never }, lapping(1, 146))
    // The pilot lines up before the other one turns to its base leg, then takes their time: they are still rolling.
    let x = fly(s, { until: (y) => y.flight.t > 125 && !y.onAir && readyToTalk(s, y) })
    for (let i = 0; i < 280; i++) x = tickLive(s, x)
    x = fly(s, { until: (y) => y.slip?.openT !== undefined && !y.onAir }, x)
    expect(x.slip).toMatchObject({ kind: 'runway', callsign: 'Bengal' })
    expect(x.slip!.lenient).toBe(true)
    return { s, x }
  }
  it('is told too when nothing was drawn, then flies another lap', () => {
    const { s, x } = natural()
    const after = (answer: Answer) => fly(s, { answer, until: (y) => y.slips.length > 0 && y.flight.t > x.flight.t + 120 }, x)
    for (const answer of [right, silent]) {
      const y = after(answer)
      // Nobody is blamed for saying nothing: the runway is free before the other one gets there.
      expect(y.faults).toEqual([])
      expect(y.log.filter((l) => l.callsign === 'Bengal').some((l) => l.text.includes('je remets les gaz'))).toBe(answer === right)
      if (answer === right) expect(othersAt(s, y.flight.t, y.detours).every((o) => o.detour === 'goAround' && o.laps)).toBe(true)
      expect(closest(s, answer, 0, x)).toBeGreaterThan(NM)
    }
  })
  it('goes around along the runway, and is behind the pilot in the circuit', () => {
    const s = cases.runway()
    const up = fly(s, { until: (y) => y.detours.some((d) => d.path === 'goAround') })
    const out: number[] = []
    const end = fly(s, { touches: 2, visit: ({ flight: f, detours }) => {
      const it = othersAt(s, f.t, detours).find((o) => o.callsign === 'Nitro')
      if (it && inCircuit(s, it.flight).along < s.runwayLengthM && f.t < up.flight.t + 60) out.push(Math.abs(inCircuit(s, it.flight).out))
    } }, up)
    expect(Math.max(...out)).toBeLessThan(50)
    const calls = end.log.filter((l) => l.callsign === 'Nitro').map((l) => l.text)
    const again = calls.slice(calls.indexOf('Kobuleti, Nitro, je remets les gaz.') + 1)
    // It may have to wait. Its place follows, and it leaves after a touch.
    expect(again.find((t) => !t.includes('360'))).toMatch(/^Kobuleti, Nitro, vent arrière 07, pour un toucher(, numéro 2 derrière Archer)?\.$/)
    expect(again).toContain('Kobuleti, Nitro, finale 07, pour un toucher.')
  })
  it('has a place in the circuit after going around: the pilot who comes back gives theirs behind it', () => {
    const { s, x } = natural()
    const y = fly(s, { touches: 3 }, reply(s, x, right(s, x)!))
    expect(y.faults.filter((f) => f.id)).toEqual([])
    expect(y.log.filter((l) => l.callsign === 'Bengal' && l.t > x.flight.t + 60).some((l) => l.text.includes('numéro 2'))).toBe(true)
  })
})

describe('the radio log', () => {
  it('opens with where everybody is: the last call of each one before the beginning, and nothing without the weather', () => {
    // Three seconds after its call on the final, then nothing before « airborne ».
    const s = flight('25', { calls: never }, lapping(0, 182))
    const x = startLive(s)
    expect(x.log).toMatchObject([{ who: 'other', callsign: 'Bengal', text: expect.stringContaining(', finale 25'), passed: false }])
    expect(x.log[0]!.t).toBeCloseTo(-3, 0)
    expect(x.slip).toBeUndefined()
    expect(x.onAir).toBeUndefined()
    expect(replyName(s, x.log)).toBe('Bengal')
    const end = fly(s)
    // Said once, never drawn as a mistake, and not in the results.
    expect(end.log.filter((l) => l.who === 'other' && l.t <= 0)).toEqual(x.log)
    expect([end.faults, replyResults(end, end.faults)]).toEqual([[], []])
    // Going back to the first moment gives it too.
    const film = liveFilm.record(liveFilm.record([], x), tickLive(s, x))
    expect(liveFilm.resumeFrom(film, 0).at(-1)!.session.log).toEqual(x.log)
    const two = flight('25', undefined, [...lapping(0, 182), { callsign: callsign('Nitro'), before: { call: 0, s: 20 } }])
    expect(startLive(two).log.map((l) => l.callsign)).toEqual(['Nitro', 'Bengal'])
    expect(startLive(flight('25', undefined, lapping(0, 182), { start: 'arrival', from: 'south', weatherKnown: false })).log).toEqual([])
    expect(startLive(flight('25', undefined)).log).toEqual([])
  })
  const refused = (x: LiveSession) => x.log.filter((l) => isRefused(x, l)).map((l) => l.text)
  it('marks what was wrong or useless, not a right answer nor a late one', () => {
    const { s, x } = upTo('runway')
    expect(refused(reply(s, x, right(s, x)!))).toEqual([])
    const wrong = list(s, x).at(-1)!
    expect(refused(reply(s, x, wrong))).toEqual([wrong.text])
    expect(refused(fly(s, { touches: 1 }, startLive(s)))).toEqual([])
    // Said over the other one: never heard, so not in the log.
    const early = fly(s, { until: (y) => y.slip !== undefined && y.onAir?.who === 'other' })
    expect(reply(s, early, wrong).log).toEqual(early.log)
    // Needless, with nobody wrong.
    const quiet = fly(s, { until: (y) => !y.slip && !y.onAir && y.flight.t > 5 })
    expect(refused(reply(s, quiet, wrong))).toEqual([wrong.text])
  })
})

describe('what is drawn', () => {
  const draw = (seed: number, slips: boolean, traffic: 'any' | 'some' | 'none' = 'any') => {
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    return newFlight(ID, random, { start: seed % 2 ? 'parking' : 'arrival', from: 'any', traffic, slips })
  }
  it('is the same flight with the same numbers, and the setting changes nothing else', () => {
    for (let seed = 1; seed < 30; seed++) {
      expect(draw(seed, true).slips).toEqual(draw(seed, true).slips)
      const { slips, ...others } = draw(seed, true)
      expect(slips).toBeDefined()
      const off = draw(seed, false)
      expect([others.wind, others.weatherKnown, others.others.map((x) => x.callsign)]).toEqual([off.wind, off.weatherKnown, off.others.map((x) => x.callsign)])
      expect(draw(seed, false).slips).toBeUndefined()
      expect(draw(seed, true, 'none').slips?.visitor).toBeUndefined()
    }
  })
  it('never gives the visitor the flight of somebody else, nor a take-off to an arrival', () => {
    const visitors = Array.from({ length: 200 }, (_, i) => draw(i + 1, true)).filter((s) => s.slips!.visitor)
    expect(visitors.length).toBeGreaterThan(40)
    for (const s of visitors) {
      const { callsign: { short }, when } = s.slips!.visitor!
      expect([s.callsign.short, ...s.others.map((x) => x.callsign.short)].map((x) => x.split(' ')[0])).not.toContain(short.split(' ')[0])
      if (s.start === 'arrival') expect(when).not.toBe('takeoff')
      // Two others in the circuit would leave the pilot no room.
      if (s.others.length) expect(when).toBe('holding')
    }
  })
  it.each([1, 9, 17])('can always be flown to the end without a mistake, from draw %i', (first) => {
    for (let seed = first; seed < first + 8; seed++) {
      const s = draw(seed * 7919, true)
      expect(flyLiveOn(s, startLive(s)).faults, String(seed)).toEqual([])
    }
  })
})
