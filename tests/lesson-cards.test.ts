import { expect, it } from 'vitest'
import { createSSRApp, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import LessonCardsView from '../src/components/LessonCardsView.vue'
import LessonChoice from '../src/components/LessonChoice.vue'
import LessonSpread from '../src/components/LessonSpread.vue'
import { cardsOfLesson } from '../src/components/lessonCards'
import { lessons } from '../src/data'
import { cardsOf, everyLesson, lessonFilm, lessonScenario } from '../src/exercise/lesson'
import { format, ui } from '../src/ui'

const page = (x: Component, props: Record<string, unknown>) => renderToString(createSSRApp(x, props)).then((html) => html.replaceAll('&#39;', "'").replaceAll('&quot;', '"'))

it('offers the cards of every lesson of the menu, beside its choice', async () => {
  const html = await page(LessonChoice, { modelValue: everyLesson[0]!.id, aircraft: 'a10c' })
  for (const { title } of everyLesson) expect(html).toContain(`aria-label="${format(ui.lesson.seeCardsOf, { title })}"`)
  expect(html.split(ui.lesson.seeCards).length - 1).toBe(2 * everyLesson.length)
  // In a label, it would choose the lesson as well.
  const labels = html.match(/<label[\s\S]*?<\/label>/g)!
  expect(labels).toHaveLength(everyLesson.length)
  for (const label of labels) expect(label).not.toContain('<button')
})

it('shows the cards of the end of the lesson, with the aircraft and the callsign of the pilot, and nothing about a flight', async () => {
  const lesson = lessons['break-tour']!
  const scenario = lessonScenario(lesson, { callsign: { name: 'Bengal' }, aircraft: 'f16c' })
  const { cards, circuit, marks } = cardsOfLesson(lesson, scenario)
  expect(cards).toEqual(cardsOf(lesson, scenario, lessonFilm(lesson, scenario)))
  const spread = { scenario, cards, circuit, marks }
  const html = await page(LessonSpread, { ...spread, here: true })
  for (const { pause } of cards) expect(html).toContain(scenario.interpolate(pause.gist))
  expect(html).toContain('Bengal')
  expect(html).not.toContain(ui.lesson.review)
  // At the end of the lesson, the flight is there to go back to.
  expect(await page(LessonSpread, spread)).toContain(ui.lesson.review)

  // The page itself, before the cards are made.
  const first = await page(LessonCardsView, { lesson, scenario })
  for (const text of [lesson.title, ui.lesson.makingCards, ui.lesson.start]) expect(first).toContain(text)
  expect(first).not.toContain(ui.lesson.over)
})
