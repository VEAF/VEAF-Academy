import { expect, it } from 'vitest'
import { backGuard } from '../src/components/useBack'

/** A browser with a page before the app. */
function open(goBack: (app: { away: boolean }) => void) {
  const entries: unknown[] = ['elsewhere', null]
  let at = 1
  const app = { away: false }
  const browser = {
    get state() {
      return entries[at]
    },
    pushState(state: unknown) {
      entries.splice(at + 1, Infinity, state)
      at++
    },
    back() {
      at--
      if (at > 0) onPop()
    },
  }
  const { guard, onPop } = backGuard(browser, () => app.away, () => goBack(app))
  return {
    app, browser, inTheApp: () => at > 0,
    go(away: boolean) {
      app.away = away
      guard()
    },
    forward() {
      at++
      onPop()
    },
  }
}

it('« back » comes home, and only then leaves the app', () => {
  const x = open((app) => (app.away = false))
  x.go(true)
  x.browser.back()
  expect([x.app.away, x.inTheApp()]).toEqual([false, true])
  x.browser.back()
  expect(x.inTheApp()).toBe(false)
})
it('« back » may be refused, as often as needed', () => {
  const x = open(() => undefined)
  x.go(true)
  for (let i = 0; i < 3; i++) x.browser.back()
  expect([x.app.away, x.inTheApp()]).toEqual([true, true])
})
it('one press is enough to leave, after coming home by a button and flying again', () => {
  const x = open((app) => (app.away = false))
  for (const away of [true, false, true, false]) x.go(away)
  x.browser.back()
  expect(x.inTheApp()).toBe(false)
})
it('« forward » changes nothing', () => {
  const x = open((app) => (app.away = false))
  x.go(true)
  x.browser.back()
  x.forward()
  expect([x.app.away, x.inTheApp()]).toEqual([false, true])
})
