import { afterEach, beforeEach, expect, vi } from 'vitest'

// The app never stops a flight for a sentence with a hole: it says so in the console. Here, that is a failure.
const errors = vi.spyOn(console, 'error')
beforeEach(() => void errors.mockClear())
afterEach(() => expect(errors.mock.calls).toEqual([]))

/**
 * Vitest cannot stop a loop that never waits. Many tests fly « until something happens »: if it never does, this says so.
 * The messages of the pilot count too: a test may say again and again what is refused, while the time stands still.
 * Only the tests are guarded. The app has its own ends.
 */
const NEVER = vi.hoisted(() => {
  const LONGEST_S = 6000
  const MOST_STILL = 10_000
  return <S, T extends { flight: { t: number }; phase: string }>(tick: (s: S, x: T, ...more: never[]) => T) => {
    let still = 0
    return (s: S, x: T, ...more: never[]): T => {
      const next = tick(s, x, ...more)
      still = next === x ? still + 1 : 0
      if (still > MOST_STILL) throw new Error(`Never ends: nothing moves any more, at ${x.flight.t} s (${x.phase})`)
      if (next.flight.t > LONGEST_S) throw new Error(`Never ends: still flying after ${LONGEST_S} s (${x.phase})`)
      return next
    }
  }
})
/** Vue asks these of a whole module that a component imports, and a module made here has to answer. */
const ASKED = vi.hoisted(() => ({ __v_isRef: undefined, __v_isReactive: undefined, __v_isReadonly: undefined, __v_isShallow: undefined, __v_raw: undefined, __v_skip: undefined }))
vi.mock('../src/exercise/live', async (original) => {
  const real = await original<typeof import('../src/exercise/live')>()
  return { ...real, tickLive: NEVER(real.tickLive), speak: NEVER(real.speak), reply: NEVER(real.reply), ...ASKED }
})
vi.mock('../src/exercise/session', async (original) => {
  const real = await original<typeof import('../src/exercise/session')>()
  return { ...real, tick: NEVER(real.tick), ...ASKED }
})
