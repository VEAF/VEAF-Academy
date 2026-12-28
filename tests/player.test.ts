import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpokenLine } from '../src/audio/lines'
import { usePlayer } from '../src/audio/player'
import { troubleOf } from '../src/audio/trouble'

const line: SpokenLine = { who: 'tower', text: 'Négatif.', spoken: 'Négatif.' }
const answers = (answer: () => Response) => vi.stubGlobal('fetch', vi.fn(async () => answer()))
const mp3 = () => new Response(null, { headers: { 'content-type': 'audio/mpeg' } })

beforeEach(() => {
  vi.stubGlobal('Audio', class { play = () => Promise.reject(new Error('NotSupportedError')); pause() {} })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a sentence that is not heard', () => {
  it('has no voice yet, when there is no file: this is not an error', async () => {
    answers(() => new Response(null, { status: 404 }))
    const player = usePlayer()
    expect(await player.play([line])).toBe(false)
    expect(player.failed.value).toBe('noVoice')
    expect(console.warn).not.toHaveBeenCalled()
  })
  it('is an error when the file is there, and when nothing answers', async () => {
    answers(mp3)
    const player = usePlayer()
    await player.play([line])
    expect(player.failed.value).toBe('broken')
    answers(() => { throw new TypeError('Failed to fetch') })
    expect(await troubleOf(['a.mp3'])).toBe('broken')
  })
  it('has no voice when a single piece is missing, or when the development server gives a page', async () => {
    const all = [mp3(), new Response(null, { status: 404 })]
    answers(() => all.shift()!)
    expect(await troubleOf(['a.mp3', 'b.mp3'])).toBe('noVoice')
    answers(() => new Response(null, { headers: { 'content-type': 'text/html' } }))
    expect(await troubleOf(['a.mp3'])).toBe('noVoice')
  })
  it('says nothing about a sentence stopped meanwhile', async () => {
    const player = usePlayer()
    answers(() => {
      player.stop()
      return new Response(null, { status: 404 })
    })
    await player.play([line])
    expect(player.failed.value).toBeUndefined()
  })
})
