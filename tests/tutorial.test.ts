import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from '../src/App.vue'
import HelpView from '../src/components/HelpView.vue'
import { EDGE, placeBubble } from '../src/components/tutorialPlace'
import { exercises, lessons, tutorial } from '../src/data'
import { tutorialSchema, tutorialTargets } from '../src/data/schema'
import { cardOfStep } from '../src/exercise/lesson'
import { liveFilm } from '../src/exercise/history'
import { compose, lineNow, lineOver, nextMessage, rightMessages, shownSentences, speak, startLive, tickLive, type LiveSession } from '../src/exercise/live'
import { isDone, rightNow, seenInFlight, skipTo, tutorialScenario } from '../src/exercise/tutorial'
import { defaultKeys, keyName } from '../src/settings/keys'
import { ui } from '../src/ui'

const { steps, parts } = tutorial
const stepOf = (id: string) => steps.find((x) => x.id === id)!
const planes = exercises[lessons[tutorial.lesson]!.exercise]!.aircraft

describe('the data of the tutorial', () => {
  it('have the expected shape', () => {
    tutorialSchema.parse(tutorial)
    expect(new Set(steps.map((x) => x.id)).size).toBe(steps.length)
    expect([...new Set(steps.map((x) => x.part))]).toEqual(Object.keys(parts))
    expect(steps.filter((x) => x.last)).toEqual([steps.at(-1)])
  })
  it('point at what is in the interface, and nowhere else', () => {
    const files = readdirSync('src/components').filter((x) => x.endsWith('.vue') && !x.startsWith('Tutorial'))
    // `data-tutorial="chart"`, or a name chosen by the component: `:data-tutorial="draft ? 'send' : 'talk'"`.
    const marked = new Set(files.flatMap((x) => [...readFileSync(`src/components/${x}`, 'utf8').matchAll(/(:?)data-tutorial="([^"]+)"/g)].flatMap(([, bound, value]) => (bound ? [...value!.matchAll(/'([\w-]+)'/g)].map((y) => y[1]!) : [value!]))))
    const used = steps.flatMap((x) => [...(x.target ? [x.target] : []), ...(x.also ?? [])])
    expect(used.filter((x) => !marked.has(x))).toEqual([])
    expect(tutorialTargets.filter((x) => !used.includes(x))).toEqual([])
  })
  it('name the buttons as they are', () => {
    const all = steps.flatMap((x) => x.text).join(' ')
    for (const x of [ui.start, ui.plans.own, ui.aid.names.training, ui.talk.button, ui.talk.send, ui.listen, ui.pause.pause, ui.pause.resume, ui.resumeHere, ui.backToPresent, ui.lesson.seeCard, ui.faults.retry, ui.faults.goOn, ui.report.skipped]) expect(all).toContain(`«\u00a0${x}\u00a0»`)
  })
  it('ask for a click, and to hold only the speeds: a pilot of DCS holds the key of the radio', () => {
    expect(JSON.stringify(steps)).not.toMatch(/appuy/i)
    expect(steps.filter((x) => /maintenez/i.test(x.text.join())).map((x) => x.id)).toEqual(['fast'])
  })
  it('never leave « » : ? ! alone at the start or the end of a line', () => {
    expect(JSON.stringify([steps, ui.tutorial, ui.help]).match(/.{0,20}(?:« | [»:;?!]).{0,20}/g)).toBeNull()
  })
})

/** Its sentence is over, and the flight stands still again. */
const heard = (s: Parameters<typeof lineOver>[0], x: LiveSession) => lineOver(s, x)

describe.each(planes)('the flight of the tutorial, in %s', (aircraft) => {
  const s = tutorialScenario({ callsign: { name: 'Nickel' }, aircraft })

  it('gets to each step, and ends with one mistake that has a card', () => {
    expect(s).toMatchObject({ runway: '07', others: [], start: 'parking' })
    let x = startLive(s)
    let film = liveFilm.record([], x)
    const go = (next: LiveSession) => (film = liveFilm.record(film, (x = next)))
    const seen = () => seenInFlight(s, x)
    const waitsFor = (id: string) => {
      while (!isDone(stepOf(id), seen())) go(tickLive(s, x))
    }

    // Level 1: the sentence of the bubble is in the list, and passes.
    const first = rightNow(s, x)!
    const said = shownSentences(s, lineNow(s, x)).find((y) => y.text === first.text)!
    expect(said.problems).toBeUndefined()
    go(speak(s, x, nextMessage(s, x)!, said))
    expect(isDone(stepOf('send'), seen())).toBe(true)
    go(heard(s, x))

    // Level 2: so do the labels of the bubble, in its order.
    const composed = compose(s, lineNow(s, x, nextMessage(s, x)), rightNow(s, x)!.labels)
    expect(composed.problems).toBeUndefined()
    go(speak(s, x, nextMessage(s, x)!, composed))
    expect(isDone(stepOf('send-again'), seen())).toBe(true)
    go(heard(s, x))
    expect(x.faults).toEqual([])

    waitsFor('fast')
    const jump = skipTo(s, film, stepOf('keep').skipTo!)
    film = liveFilm.resumeFrom(jump.film, jump.index)
    x = film.at(-1)!.session
    expect(x.onAir).toBeUndefined()
    waitsFor('kept')

    // Any sentence is a mistake there, and every mistake has a card. A pilot who fails has something to read.
    const line = lineNow(s, x, nextMessage(s, x))
    for (const message of [...rightMessages(s, line), ...shownSentences(s, line)]) {
      const wrong = speak(s, x, nextMessage(s, x)!, message)
      expect(wrong.faults, message.text).toHaveLength(1)
      const { id, quiet, kind } = wrong.faults[0]!
      expect(quiet).toBeUndefined()
      expect(kind).toBe(message.problems ? 'wrong' : 'early')
      expect(cardOfStep(s, wrong.route, id!.step, id!.nth)?.card).toBeDefined()
    }
    go(speak(s, x, nextMessage(s, x)!, rightMessages(s, line)[0]!))
    go(heard(s, x))

    const end = skipTo(s, film, 'end')
    expect(end.film[end.index]!.session).toMatchObject({ phase: 'finished', faults: [{ kind: 'early' }] })
  })
})

describe('what a bubble waits for', () => {
  it('is all there, and never comes by itself for an explanation', () => {
    expect(isDone({}, { paused: true })).toBe(false)
    expect(isDone({ until: { said: 'taxi', paused: false } }, { said: ['contact', 'taxi'], paused: false })).toBe(true)
    expect(isDone({ until: { said: 'taxi' } }, { said: ['contact'] })).toBe(false)
    expect(isDone({ until: { said: 'taxi' } }, {})).toBe(false)
    expect(isDone({ until: { paused: false } }, {})).toBe(false)
  })
})

describe('the place of a bubble', () => {
  const bubble = { width: 352, height: 240 }
  const rooms = { computer: { width: 1280, height: 800 }, phone: { width: 375, height: 812 }, small: { width: 360, height: 640 } }
  const overlaps = (a: { left: number; top: number; width: number; height: number }, b: typeof a) =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

  it.each(Object.entries(rooms))('is on screen and never over what it shows, on a %s', (_, room) => {
    const width = Math.min(bubble.width, room.width - 2 * EDGE)
    for (const w of [80, 300, room.width - 20]) for (const h of [40, 200, 300]) for (const left of [10, room.width / 2, room.width - w - 10]) for (const top of [0, 60, room.height / 2, room.height - h]) {
      const target = { left, top, width: w, height: h }
      const at = placeBubble(target, { ...bubble, width }, room)
      const box = { left: at.left, top: at.top, width, height: Math.min(bubble.height, at.maxHeight) }
      // A window too low for both: the page scrolls before it comes to that.
      if (Math.max(top, room.height - top - h) >= 160) expect(overlaps(box, target), JSON.stringify({ target, box })).toBe(false)
      expect(box.left).toBeGreaterThanOrEqual(EDGE)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.left + box.width).toBeLessThanOrEqual(room.width - EDGE)
      expect(box.top + box.height).toBeLessThanOrEqual(room.height)
    }
  })
  it('is in the middle when it shows nothing', () => {
    expect(placeBubble(undefined, bubble, rooms.computer)).toMatchObject({ left: 464, top: 280 })
  })
})

describe('the pages', () => {
  const html = async (page: Parameters<typeof createSSRApp>[0]) => (await renderToString(createSSRApp(page))).replaceAll('&#39;', "'")
  it('offers the tutorial at the first visit, and has the help on the home page', async () => {
    const page = await html(App)
    for (const x of [ui.tutorial.offer, ui.tutorial.skip, ui.tutorial.title, ui.help.title]) expect(page).toContain(x)
  })
  it('fills every name in the help, and shows the keys of the pilot', async () => {
    const page = await html(HelpView)
    expect(page).not.toMatch(/\{\w+\}/)
    for (const x of Object.values(defaultKeys)) expect(page).toContain(`>${keyName(x)}</kbd>`)
    expect(page).toContain(ui.aid.hints.exam)
  })
})
