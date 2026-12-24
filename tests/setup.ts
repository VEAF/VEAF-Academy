import { afterEach, beforeEach, expect, vi } from 'vitest'

// The app never stops a flight for a sentence with a hole: it says so in the console. Here, that is a failure.
const errors = vi.spyOn(console, 'error')
beforeEach(() => void errors.mockClear())
afterEach(() => expect(errors.mock.calls).toEqual([]))
