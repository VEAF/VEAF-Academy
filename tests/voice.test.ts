import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { soundName, soundOf, soundOfLabels, type SpokenLine } from '../src/audio/lines'
import { askVoice, forgetPause, voiceAddress } from '../src/audio/voice'
import { exercises } from '../src/data'
import { everyFlight, newFlight } from '../src/exercise/scenario'
import { flyCase } from './fly'

const line: SpokenLine = { who: 'tower', text: 'Négatif.', spoken: 'Négatif.' }
const sound = () => new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'audio/mpeg' } })
function answers(answer: () => Response) {
  const asked = vi.fn(async () => answer())
  vi.stubGlobal('fetch', asked)
  return asked
}

beforeEach(forgetPause)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('what is asked of the voice', () => {
  const id = Object.keys(exercises).find((x) => exercises[x]!.callsign === 'chosen')!
  const [s] = everyFlight(id)

  it('is names, never words', () => {
    expect(voiceAddress(line, true)).toBe(`voice/radio/${soundName(line)}.mp3?v=2`)
    expect(voiceAddress(line, false)).toContain('voice/clean/')
  })
  it('keeps what is between the pieces', () => {
    const joints = (text: string) => {
      const x = soundOf(s!, { who: 'pilot', text })
      return 'parts' in x && [x.parts.map((p) => p.spoken), x.joints]
    }
    expect(joints('Bonjour Archer, je roule, QNH 1013, au parking. Archer.')).toEqual([
      ['Bonjour.', 'Artcheur.', 'Je roule.', 'cuhènache 1013.', 'Au parking.', 'Artcheur.'],
      ['_', '-', '-', '-', '~'],
    ])
    const labels = soundOfLabels(s!, ['bonjour', 'Archer', 'je roule'])
    expect('parts' in labels && labels.joints).toEqual(['-', '-'])
  })
  it('tells the place of a wingman, and sends the same words', () => {
    const as = (who: 'other' | 'tower', callsign?: string) => voiceAddress(soundOf(s!, { who, text: '2, airborne.', callsign }), false).split('?')
    const [said] = as('other')
    for (const n of [2, 3, 4]) expect(as('other', `Archer ${n}`)).toEqual([said, `v=2&as=${n}`])
    // Alone, or leading: the voice of the other pilots.
    for (const x of ['Archer', 'Archer leader', undefined]) expect(as('other', x)).toEqual([said, 'v=2'])
    expect(as('tower', 'Archer 2')[1]).toBe('v=2')
  })
  it('hears three wingmen in a flight of four, each with a place', () => {
    const four = newFlight('auto-information', () => 0.3, { start: 'parking', traffic: 'some', wingmen: 3, from: 'any' })
    const { log } = flyCase(four, {})
    const heard = log.filter((x) => x.callsign?.startsWith(`${four.callsign.short} `) && x.who === 'other')
    for (const x of heard) expect(soundOf(four, x).wing, x.text).toBe(Number(x.callsign!.split(' ')[1]))
    expect(new Set(heard.map((x) => soundOf(four, x).wing))).toEqual(new Set([2, 3, 4]))
  })
})

describe('the voice on demand', () => {
  it('gives the whole sentence', async () => {
    answers(sound)
    expect((await askVoice(line, true))?.byteLength).toBe(2)
  })
  it.each([404, 503])('refuses one sentence with %i, and is asked for the next one', async (status) => {
    const asked = answers(() => new Response(null, { status }))
    expect(await askVoice(line, true)).toBeUndefined()
    await askVoice(line, true)
    expect(asked).toHaveBeenCalledTimes(2)
  })
  it.each([
    ['is not installed', () => new Response(null, { status: 204 })],
    ['is replaced by a page', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
    ['does not answer', () => { throw new DOMException('', 'TimeoutError') }],
  ])('is left alone for a while when it %s', async (_, answer) => {
    vi.useFakeTimers()
    const asked = answers(answer)
    await askVoice(line, true)
    await askVoice(line, true)
    expect(asked).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(31_000)
    await askVoice(line, true)
    expect(asked).toHaveBeenCalledTimes(2)
  })
})
