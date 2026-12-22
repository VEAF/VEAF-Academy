import { describe, expect, it } from 'vitest'
import { CLICKS, PART } from '../src/audio/lines'
import { piecesOf, place } from '../src/audio/parts'

describe('a composed sentence', () => {
  it('has the clicks of the microphone at both ends, and only with the radio effect', () => {
    expect(piecesOf(['a', 'b'], false).map((x) => x.file)).toEqual(['a', 'b'])
    expect(piecesOf(['a', 'b'], true).map((x) => x.file)).toEqual([CLICKS.press, 'a', 'b', CLICKS.release])
  })

  it('keeps the voices apart by the same gap, and always has a sound playing', () => {
    const pieces = piecesOf(['a', 'b', 'c'], true)
    const durations = [0.25, 1.4, 0.9, 2.4, 0.36]
    const placed = place(pieces, durations)
    const voices = placed.map(({ start }, i) => ({ from: start + pieces[i]!.lead, to: start + durations[i]! - pieces[i]!.tail }))
    voices.slice(1).forEach((voice, i) => expect(voice.from - voices[i]!.to).toBeCloseTo(PART.gap))
    placed.slice(1).forEach(({ start, fadeIn }, i) => {
      const before = placed[i]!
      // One fades in exactly while the other fades out, and both are really playing meanwhile.
      expect(fadeIn).toEqual(before.fadeOut)
      expect(start).toBeLessThanOrEqual(fadeIn!.at)
      expect(before.start + durations[i]!).toBeGreaterThanOrEqual(fadeIn!.at + fadeIn!.for)
    })
    expect(placed[0]!.fadeIn).toBeUndefined()
    expect(placed.at(-1)!.fadeOut).toBeUndefined()
  })
})
