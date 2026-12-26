import { expect, it } from 'vitest'
import { backGuard } from '../src/components/useBack'

/** A browser with a page before the app. */
function open(goBack: (app: { away: boolean }) => void, entries: unknown[] = ['elsewhere', null]) {
  let at = entries.length - 1
  /** The address holds a link. */
  let link = false
  const app = { away: false }
  const browser = {
    get state() {
      return entries[at]
    },
    pushState(state: unknown) {
      entries.splice(at + 1, Infinity, state)
      at++
    },
    replaceState(state: unknown) {
      entries[at] = state
    },
    back() {
      at--
      if (inTheApp()) onPop()
    },
  }
  const inTheApp = () => entries[at] === null || entries[at] === 'away'
  const readLink = () => {
    if (!link) return false
    link = false
    return (app.away = true)
  }
  const { guard, onPop, onLink } = backGuard(browser, () => app.away, () => goBack(app), readLink)
  return {
    app, browser, entries, inTheApp,
    /** The pilot opens a link of the app in the tab where it runs. The browser says it twice. */
    openLink() {
      entries.splice(at + 1, Infinity, null)
      at++
      link = true
      onPop()
      onLink()
      guard()
    },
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
it('a link opened in the app is not « back »: its page opens, and « back » then comes home', () => {
  let asked = 0
  const x = open((app) => {
    asked++
    app.away = false
  })
  x.openLink()
  expect([x.app.away, asked, x.entries]).toEqual([true, 0, ['elsewhere', null, 'away']])
  x.browser.back()
  expect([x.app.away, asked, x.inTheApp()]).toEqual([false, 1, true])
  x.browser.back()
  expect(x.inTheApp()).toBe(false)
})
it('a link opened during a flight does not touch it, and « back » still asks', () => {
  let asked = 0
  const x = open(() => void asked++)
  x.go(true)
  x.openLink()
  expect([x.app.away, asked]).toEqual([true, 0])
  // The first press only takes back the entry of the link.
  x.browser.back()
  x.browser.back()
  expect([x.app.away, asked, x.inTheApp()]).toEqual([true, 1, true])
})
// Out by the page of the account, then in again on a new page of the app.
const DISCORD = ['elsewhere', null, 'away', 'discord', null]
it('back from Discord, the app stays open, and « back » goes to Discord only from the home page', () => {
  const well = open((app) => (app.away = false), [...DISCORD])
  well.go(false)
  expect([well.inTheApp(), well.entries]).toEqual([true, DISCORD])
  // Refused: the page of the account says so.
  const refused = open((app) => (app.away = false), [...DISCORD])
  refused.go(true)
  refused.browser.back()
  expect([refused.app.away, refused.inTheApp()]).toEqual([false, true])
  refused.browser.back()
  expect(refused.inTheApp()).toBe(false)
})
