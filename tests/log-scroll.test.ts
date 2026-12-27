import { expect, it } from 'vitest'
import { endFollower } from '../src/components/logScroll'

const at = (scrollTop: number, scrollHeight = 500, clientHeight = 100) => ({ scrollTop, scrollHeight, clientHeight })

it('the log leaves its last line only when the pilot scrolls up', () => {
  const log = endFollower()
  log.scrolled(at(400))
  log.scrolled(at(300))
  expect(log.follows()).toBe(false)
  log.scrolled(at(395))
  expect(log.follows()).toBe(true)
})
it('it still follows after a change of size, or an event that comes late', () => {
  const log = endFollower()
  log.scrolled(at(400))
  // A new line, or less room: the event was for the size of before.
  log.scrolled(at(400, 560))
  expect(log.follows()).toBe(true)
  log.scrolled(at(460, 560))
  log.scrolled(at(460, 560, 60))
  expect(log.follows()).toBe(true)
  log.scrolled(at(0, 0, 0))
  expect(log.follows()).toBe(true)
})
