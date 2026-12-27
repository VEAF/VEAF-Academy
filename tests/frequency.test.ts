import { describe, expect, it, vi } from 'vitest'
import { createSSRApp, type ComponentPublicInstance } from 'vue'
import { renderToString } from 'vue/server-renderer'
import LiveView from '../src/components/LiveView.vue'
import { exercises } from '../src/data'
import type { Draft } from '../src/exercise/draft'
import { lineNow, lineOver, pilotLine, rightMessage, speak, startLive, talksToFlight, tickLive, wholeRouteOf, type LiveSession, type Message } from '../src/exercise/live'
import { everyFlight, type Scenario } from '../src/exercise/scenario'
import { defaultKeys } from '../src/settings/keys'
import { ui } from '../src/ui'
import { flyCase } from './fly'

// The map measures its place on the page. There is none here.
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
vi.stubGlobal('window', { setTimeout: () => 0, matchMedia: () => ({ matches: false }) })
vi.stubGlobal('document', { querySelector: () => null })

/** What the script of the real-time screen holds. The page has no browser here: the test presses its buttons by their function. */
interface Screen {
  session: LiveSession
  draft?: Draft
  openTalk: () => void
  talkTo: (to: string) => void
  onKey: (event: Partial<KeyboardEvent>) => void
  keep: (message: Message) => void
  send: () => void
}
/** The screen as it is after `act`. */
async function screen(scenario: Scenario, act: (x: Screen) => void, exam = false): Promise<string> {
  let done = false
  const app = createSSRApp(LiveView, { scenario, exam, level: 'choose', showReference: false })
  app.mixin({
    created(this: ComponentPublicInstance) {
      const state = (this.$ as unknown as { setupState: Partial<Screen> }).setupState
      if (!state.openTalk) return
      done = true
      act(state as Screen)
    },
  })
  const page = await renderToString(app)
  expect(done).toBe(true)
  return page
}
const button = (page: string, label: string) => page.match(new RegExp(`<button[^>]*>\\s*${label}\\s*</button>`))?.[0]

// One flight of each kind: the same choice whatever the weather and the way in.
const cases = Object.keys(exercises).flatMap((id) => {
  const kinds = new Map(everyFlight(id).map((s) => [`${id}, ${s.start}, ${s.wingmen} wingmen, together: ${Boolean(s.together)}`, s]))
  return [...kinds]
})

describe.each(cases)('%s', (_, s) => {
  const flown = flyCase(s)
  const toFlight = flown.log.filter((x) => x.who === 'pilot' && x.flight)

  it('has the choice of the frequency with wingmen, whether a message goes to them or not', async () => {
    expect(talksToFlight(s)).toBe(s.wingmen > 0)
    if (!s.wingmen) expect(toFlight).toEqual([])
    for (const exam of [false, true]) {
      const page = await screen(s, (x) => x.openTalk(), exam)
      const choice = button(page, ui.talk.toFlight)
      expect(Boolean(choice)).toBe(s.wingmen > 0)
      if (choice) expect(choice).not.toMatch(/ disabled(=|>| )/)
      if (choice) expect(page).toContain(s.exercise.controlled ? ui.talk.onTower : ui.talk.onCommon)
    }
  })

  if (s.wingmen) it('explains the other frequency, for the first message of the flight', () => {
    let now = startLive(s)
    // At the parking, the first message is for the wingmen: the one after it is for the airfield.
    if (lineNow(s, now).flight) now = speak(s, now, now.lineIndex, rightMessage(s, lineNow(s, now)))
    while (now.openSinceT === undefined || now.onAir) now = now.onAir ? lineOver(s, now) : tickLive(s, now)
    const line = lineNow(s, now)
    const [fault] = speak(s, now, now.lineIndex, { ...rightMessage(s, line, now.intent), flight: true }).faults
    expect(fault!.message!.problems!.whys).toContain(s.texts.wingmen!.wrongFrequency.flight)
  })

  const waiting: { now: LiveSession; message: Message }[] = []
  if (toFlight.length) it('sends each of them from the screen, by the button and by the key', async () => {
    const sent = new Set<string>()
    flyCase(s, {}, (now) => {
      const index = now.lineIndex
      if (now.phase !== 'flying' || now.openSinceT === undefined || now.onAir) return
      const line = pilotLine(s, index, wholeRouteOf(s, now))
      if (!line?.flight || sent.has(`${index}`)) return
      sent.add(`${index}`)
      waiting.push({ now, message: rightMessage(s, line, now.intent) })
    })
    expect(waiting).toHaveLength(toFlight.length)
    for (const { now, message } of waiting) for (const byKey of [false, true]) {
      const page = await screen(s, (x) => {
        x.session = now
        x.openTalk()
        for (let i = 0; i < 3 && !x.draft?.toFlight; i++) {
          if (byKey) x.onKey({ key: defaultKeys.other, preventDefault: () => {} })
          else x.talkTo('toFlight')
        }
        x.keep({ ...message, flight: undefined })
        x.send()
        expect(x.session.faults).toEqual(now.faults)
        expect(x.session.log.at(-1)).toMatchObject({ who: 'pilot', text: message.text, flight: true, passed: true })
      })
      expect(page).not.toContain(s.texts.wingmen!.wrongFrequency.common)
    }
  })
})
