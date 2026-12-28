import { afterEach, describe, expect, it, vi } from 'vitest'
import { opensScratchpad } from '../src/settings/keys'

const press = { key: 'X', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false }

describe('the Scratchpad', () => {
  afterEach(() => void (vi.unstubAllGlobals(), vi.resetModules()))
  const load = async () => (await import('../src/components/useScratchpad')).useScratchpad()

  it('opens with the keys it has in DCS, and no other ones', () => {
    expect(opensScratchpad(press)).toBe(true)
    expect(opensScratchpad({ ...press, key: 'x' })).toBe(true) // With the caps lock.
    expect(opensScratchpad({ ...press, shiftKey: false })).toBe(false) // To cut a text.
    expect(opensScratchpad({ ...press, altKey: true })).toBe(false)
    expect(opensScratchpad({ ...press, key: 'C' })).toBe(false)
  })
  it('keeps the notes from one visit to the next', async () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
    const { text: notes } = await load()
    expect(notes.value).toBe('')
    notes.value = 'Piste 25\nQNH 1016'
    vi.resetModules()
    expect((await load()).text.value).toBe('Piste 25\nQNH 1016')
  })
  it('works when the browser blocks the storage', async () => {
    const blocked = () => { throw new Error('blocked') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    const { text: notes } = await load()
    notes.value = 'Piste 07'
    expect((await load()).text.value).toBe('Piste 07')
  })
})
